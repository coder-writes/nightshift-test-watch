import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { cases } from "./cases.ts";
import type { Job } from "./jobs.ts";
import { atomic, git, json, logger, model, safeMessage, save, stateRoot } from "./support.ts";
import { runJob } from "./workflow.ts";
import type { Result } from "./workflow.ts";

const HOUR = 60 * 60_000;
const SHIFT_LENGTH = 6 * HOUR;
const JOB_INTERVAL = 80 * 60_000;
const HEARTBEAT = 30_000;
const MAX_HEARTBEAT_GAP = 3 * HEARTBEAT;

type Shift = {
  base: string;
  createdAt: string;
  mode: "once" | "unattended";
  model: string;
};

async function report(dir: string, id: string, status: string, results: Result[]) {
  const lines = [
    `# Night Shift morning report · ${id}`,
    "",
    `**Shift status** — ${status}`,
    "",
    "| Case | Python verification | Coverage (lines + branches) | SonarQube branch gate | Review commit |",
    "| --- | --- | --- | --- | --- |"
  ];
  if (!results.length) lines.push("| — | Awaiting first result | — | — | — |");
  for (const item of results) {
    const change = item.accepted;
    const percent = change && `${change.before.percent.toFixed(2)}% → ${change.after.percent.toFixed(2)}%`;
    const cells = [
      item.plan?.caseId ?? "Unassigned",
      change?.pytest.replaceAll("|", "\\|") ?? "No verified test",
      percent ?? "—",
      item.gate?.status ?? "NOT_RUN",
      change ? `${change.branch} at \`${change.commit.slice(0, 12)}\`` : "—"
    ];
    lines.push(`| ${cells.join(" | ")} |`);
  }
  lines.push("", "## Test plans and evidence", "");
  for (const item of results) {
    lines.push(`- **${item.job}** · ${item.completedAt}`);
    const selected = cases.find(candidate => candidate.id === item.plan?.caseId);
    if (selected) lines.push(`  - ${selected.scenario} ${item.plan?.why ?? ""}`);
    if (item.accepted) {
      const { before, after, file } = item.accepted;
      lines.push(`  - \`${file}\` · lines ${before.coveredLines}/${before.lines} → ${after.coveredLines}/${after.lines} · branches ${before.coveredBranches}/${before.branches} → ${after.coveredBranches}/${after.branches}.`);
    }
    if (item.gate) lines.push(`  - SonarQube: ${item.gate.detail}`);
    if (item.error) lines.push(`  - Workflow failure: ${item.error}`);
  }
  const unresolved = cases.filter(candidate => !results.some(item => item.plan?.caseId === candidate.id && item.accepted));
  lines.push("", "## Unresolved work", "");
  if (!unresolved.length) lines.push("- All queued cases have a verified test.");
  for (const item of unresolved) {
    const attempted = results.some(result => result.plan?.caseId === item.id);
    lines.push(`- ${item.name} (${attempted ? "needs a successful retry" : "queued"}).`);
  }
  for (const item of results.filter(item => item.gate && item.gate.status !== "OK")) {
    lines.push(`- ${item.job}: SonarQube status ${item.gate?.status}. ${item.gate?.detail}`);
  }
  lines.push("", "Runtime evidence is in the adjacent `shift.jsonl` and job directories.", "");
  await atomic(join(dir, "morning-report.md"), lines.join("\n"));
}

async function main() {
  const [id, modeArg = "--once", ...extra] = process.argv.slice(2);
  if (!id || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !["--once", "--unattended"].includes(modeArg) || extra.length) {
    throw new Error("Usage: npm run shift -- <shift-id> [--once | --unattended]");
  }
  if (!process.env.GEMINI_API_KEY) throw new Error("Set GEMINI_API_KEY before running the shift");
  const mode = modeArg === "--unattended" ? "unattended" : "once";
  const dir = join(stateRoot, id);
  const log = logger(dir);
  await mkdir(dir, { recursive: true });
  const shiftFile = join(dir, "shift.json");
  let shift = await json<Shift>(shiftFile);
  if (!shift) {
    shift = { base: await git(["rev-parse", "main^{commit}"]), createdAt: new Date().toISOString(), mode, model };
    await save(shiftFile, shift);
  }
  if (shift.mode !== mode || shift.model !== model) throw new Error("Resume with the same mode and model or choose a new shift ID");

  const results: Result[] = [];
  const limit = mode === "once" ? 1 : cases.length;
  let windowStart = performance.now();
  let lastHeartbeat = Date.now();
  let heartbeatCount = 0;
  const completeFile = join(dir, "completed.json");
  if (await json(completeFile)) {
    console.log(`Shift ${id} already completed. Report: ${join(dir, "morning-report.md")}`);
    return;
  }
  await log("shift.started", { id, mode, pid: process.pid, model, base: shift.base });
  const heartbeat = async () => {
    const now = Date.now();
    const gap = now - lastHeartbeat;
    if (gap > MAX_HEARTBEAT_GAP || gap < 0) {
      windowStart = performance.now();
      heartbeatCount = 0;
      await log("shift.window_reset", { gapMs: gap });
    }
    lastHeartbeat = now;
    heartbeatCount++;
    await log("shift.heartbeat", { elapsedSeconds: Math.floor((performance.now() - windowStart) / 1000) });
  };
  let heartbeatWrite = Promise.resolve();
  const timer = mode === "unattended" ? setInterval(() => {
    heartbeatWrite = heartbeatWrite.then(heartbeat).catch(error => {
      console.error(safeMessage(error));
      process.exit(1);
    });
  }, HEARTBEAT) : undefined;

  try {
    for (let index = 0; index < limit; index++) {
      const jobId = `${id}-${index + 1}`;
      const jobDir = join(dir, jobId);
      await mkdir(jobDir, { recursive: true });
      const manifest = join(jobDir, "job.json");
      let job = await json<Job>(manifest);
      if (!job) {
        const remaining = cases.filter(candidate => !results.some(item => item.plan?.caseId === candidate.id));
        if (!remaining.length) break;
        // A restart preserves previous jobs and starts a fresh six-hour evidence window.
        while (mode === "unattended" && performance.now() - windowStart < index * JOB_INTERVAL) {
          await sleep(5_000);
        }
        job = {
          id: jobId,
          base: results.findLast(item => item.accepted)?.accepted?.commit ?? shift.base,
          remaining: remaining.map(candidate => candidate.id)
        };
        await save(manifest, job);
      }
      results.push(await runJob(job, jobDir, log));
      await report(dir, id, mode === "unattended" ? "Six-hour window in progress" : "Single-job verification", results);
    }
    while (mode === "unattended" && (performance.now() - windowStart < SHIFT_LENGTH || heartbeatCount < 719)) {
      await sleep(2_000);
    }
    if (timer) clearInterval(timer);
    await heartbeatWrite;
    const status = mode === "unattended" ? "Six consecutive unattended hours recorded" : "Single-job verification finished";
    await report(dir, id, status, results);
    const failed = results.filter(item => item.error || !item.accepted).length;
    await log("shift.finished", {
      status, seconds: Math.floor((performance.now() - windowStart) / 1000), heartbeats: heartbeatCount,
      verified: results.length - failed, failed
    });
    await save(completeFile, { status, failed });
    if (failed) process.exitCode = 1;
  } finally {
    if (timer) clearInterval(timer);
  }
}

try {
  await main();
} catch (error) {
  console.error(safeMessage(error));
  process.exitCode = 1;
}
