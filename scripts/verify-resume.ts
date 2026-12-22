import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { git, json, root, stateRoot } from "../src/support.ts";
import type { Result } from "../src/workflow.ts";

const id = `recovery-${Date.now()}`;
const job = `${id}-1`;
const dir = join(stateRoot, id);
const logPath = join(dir, "shift.jsonl");

function launch(pause: boolean) {
  const child = spawn("bash", [join(root, "scripts", "shift"), id, "--once"], {
    env: { ...process.env, NIGHTSHIFT_PAUSE_BEFORE_EDIT: pause ? job : "" },
    stdio: "inherit"
  });
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
    child.once("error", reject);
  });
  return { child, exit };
}

const first = launch(true);
try {
  for (let attempts = 0; attempts < 200; attempts++) {
    const log = await readFile(logPath, "utf8").catch(() => "");
    if (log.includes('"event":"recovery.waiting"')) break;
    assert.equal(first.child.exitCode, null, "Workflow left before reaching the interruption point");
    assert.ok(attempts < 199, "Workflow never reached the interruption point");
    await sleep(500);
  }
  const checkpoint = await json<{ completedNodeIds: string[]; nextNodeIds: string[] }>(
    join(dir, job, "checkpoint.json")
  );
  assert.ok(checkpoint);
  assert.ok(checkpoint.completedNodeIds.includes("plan"));
  assert.ok(checkpoint.nextNodeIds.includes("edit"));
  assert.ok(first.child.kill("SIGKILL"));
  assert.equal((await first.exit).signal, "SIGKILL");
  console.log(`Killed PID ${first.child.pid} during edit. Omega had durably completed plan.`);

  const resumed = launch(false);
  assert.equal((await resumed.exit).code, 0, `Resumed run failed. See ${logPath}`);
  const events = (await readFile(logPath, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  assert.equal(events.filter(entry => entry.event === "planner.finished").length, 1);
  assert.equal(events.filter(entry => entry.event === "omega.resume").length, 1);
  assert.equal(events.filter(entry => entry.event === "tirion.finished").length, 1);
  assert.ok(events.filter(entry => entry.event === "tirion.started").length <= 2);
  const result = await json<Result>(join(dir, job, "result.json"));
  assert.ok(result?.accepted, "Resumed run did not produce a verified commit");
  const manifest = await json<{ base: string }>(join(dir, job, "job.json"));
  assert.ok(manifest);
  assert.equal(await git(["rev-list", "--count", `${manifest.base}..${result.accepted.branch}`]), "1");
  console.log(`Recovery verified. Evidence: ${logPath}`);
} finally {
  if (first.child.exitCode === null && first.child.signalCode === null) first.child.kill("SIGKILL");
}
