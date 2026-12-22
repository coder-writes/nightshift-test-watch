import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  AgentWorkflowRunner, createOmega, defineWorkflow, inputStep, outputStep, runAgent, tool, toolStep
} from "@future-agi/omega-core";
import type { AgentWorkflowCheckpoint } from "@future-agi/omega-core";
import { cases } from "./cases.ts";
import type { Plan } from "./cases.ts";
import { draftTest, inspectBaseline, verifyTest, worktreeFor } from "./jobs.ts";
import type { Accepted, Job } from "./jobs.ts";
import { qualityGate } from "./sonar.ts";
import type { Gate } from "./sonar.ts";
import { json, model, safeMessage, save } from "./support.ts";
import type { Log } from "./support.ts";

export type Result = {
  job: string;
  plan?: Plan;
  accepted?: Accepted;
  gate?: Gate;
  error?: string;
  completedAt: string;
};

const baseAgent = {
  model: `google:${model}`,
  providerDefaults: false
} as const;

async function planTest(job: Job, dir: string): Promise<Plan> {
  const queue = cases.filter(item => job.remaining.includes(item.id));
  const outcome = await runAgent({
    ...baseAgent,
    name: "Coverage planner",
    instructions: "Select one queued edge case. Prefer an uncovered branch with a clear, deterministic assertion. " +
      'Return only JSON with "caseId" and a brief plain-text "why". Use an exact caseId from the queue.',
    tools: []
  }, JSON.stringify({ queue, baseline: await inspectBaseline(job, dir) }), { run: { signal: AbortSignal.timeout(60_000) } });
  if (typeof outcome.content !== "string") throw new Error("Planner returned no text");
  const raw = outcome.content.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  const plan = JSON.parse(raw) as Plan;
  if (!queue.some(item => item.id === plan.caseId) || typeof plan.why !== "string" || !plan.why.trim()) {
    throw new Error("Planner selected a case outside the queue or omitted its rationale");
  }
  return { caseId: plan.caseId, why: plan.why.replace(/[\r\n|<>]/g, " ").slice(0, 220) };
}

async function delegate(job: Job, dir: string, plan: Plan, log: Log) {
  let draft: Promise<void> | undefined;
  const callTirion = tool({
    name: "draft_with_tirion",
    description: "Draft the assigned pytest test with Tirion in the job's isolated worktree.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: async () => {
      draft ??= draftTest(job, dir, plan, log);
      await draft;
      return { drafted: true };
    }
  });
  await runAgent({
    ...baseAgent,
    name: "Test executor",
    instructions: "Call draft_with_tirion exactly once with no arguments for the assigned test. " +
      "Then report whether Tirion returned a draft. The workflow performs verification.",
    tools: [callTirion]
  }, JSON.stringify(plan), {
    run: { signal: AbortSignal.timeout(160_000), maxToolCalls: 1 }
  });
  if (!draft) throw new Error("Executor did not delegate the test to Tirion");
  await draft;
}

export async function runJob(job: Job, dir: string, log: Log): Promise<Result> {
  const resultFile = join(dir, "result.json");
  const existing = await json<Result>(resultFile);
  if (existing) return existing;

  let plan = await json<Plan>(join(dir, "plan.json"));
  let accepted = await json<Accepted>(join(dir, "accepted.json"));
  let gate = await json<Gate>(join(dir, "gate.json"));
  let failure = "";
  const planning = tool({
    name: "plan_job", description: "Plan a case using the coverage planner.",
    inputSchema: {},
    execute: async () => {
      plan ??= await planTest(job, dir);
      await save(join(dir, "plan.json"), plan);
      await log("planner.finished", { job: job.id, ...plan });
      return plan;
    }
  });
  const editing = tool({
    name: "edit_job", description: "Delegate the selected test to the executor.",
    inputSchema: { caseId: "string", why: "string" },
    execute: async (handoff: Plan) => {
      await log("executor.started", { job: job.id, case: handoff.caseId });
      if (process.env.NIGHTSHIFT_PAUSE_BEFORE_EDIT === job.id) {
        await log("recovery.waiting", { job: job.id });
        await sleep(120_000);
      }
      await delegate(job, dir, handoff, log);
      return { drafted: true };
    }
  });
  const verifying = tool({
    name: "verify_job", description: "Run pytest, measure coverage and create the review commit.",
    inputSchema: { caseId: "string", why: "string" },
    execute: async (handoff: Plan) => {
      accepted ??= await verifyTest(job, dir, handoff);
      await save(join(dir, "accepted.json"), accepted);
      await log("pytest.finished", {
        job: job.id, summary: accepted.pytest, before: accepted.before.percent, after: accepted.after.percent,
        branch: accepted.branch, commit: accepted.commit
      });
      return { branch: accepted.branch };
    }
  });
  const checking = tool({
    name: "check_gate", description: "Read the gate for the current branch analysis.",
    inputSchema: { branch: "string" },
    execute: async ({ branch }: { branch: string }) => {
      gate ??= await qualityGate(worktreeFor(dir), branch);
      await save(join(dir, "gate.json"), gate);
      await log("sonar.finished", { job: job.id, ...gate });
      return gate;
    }
  });

  const handoff = { caseId: "{{nodes.plan.content.caseId}}", why: "{{nodes.plan.content.why}}" };
  const workflow = defineWorkflow({
    name: "Night Shift coverage",
    steps: [
      inputStep(),
      toolStep("plan", planning, { arguments: {} }),
      toolStep("edit", editing, { arguments: handoff }),
      toolStep("verify", verifying, { arguments: handoff }),
      toolStep("sonar", checking, { arguments: { branch: "{{nodes.verify.content.branch}}" } }),
      outputStep("done", { inputFrom: "nodes.sonar.content" })
    ]
  }).workflow;
  const checkpointFile = join(dir, "checkpoint.json");
  const app = createOmega({ tools: [planning, editing, verifying, checking] });
  const runner = new AgentWorkflowRunner({
    runtime: app.runtime,
    journal: false, // Each effect has its own durable result or review commit.
    onEvent: async event => {
      if (event.kind === "workflow.checkpointed" && event.checkpoint && event.checkpoint.phase !== "failed") {
        await save(checkpointFile, event.checkpoint);
        await log("omega.checkpoint", {
          job: job.id, done: event.checkpoint.completedNodeIds, next: event.checkpoint.nextNodeIds
        });
      }
      if (event.kind === "workflow.step.failed") {
        failure = `${event.nodeId ?? "workflow"}: ${safeMessage(new Error(event.error || "step failed"))}`;
        await log("omega.failed", { job: job.id, error: failure });
      }
    }
  });
  const checkpoint = await json<AgentWorkflowCheckpoint>(checkpointFile);
  const input = { input: job };
  if (checkpoint && checkpoint.phase !== "finished") {
    await log("omega.resume", { job: job.id, done: checkpoint.completedNodeIds, next: checkpoint.nextNodeIds });
  }
  const run = checkpoint?.phase === "finished"
    ? undefined
    : checkpoint ? await runner.resume(workflow, input, { checkpoint }) : await runner.run(workflow, input);
  if (run && run.status !== "succeeded") failure ||= `Omega workflow ${run.status}`;

  const result: Result = {
    job: job.id, plan, accepted, gate, error: failure || undefined, completedAt: new Date().toISOString()
  };
  await save(resultFile, result);
  return result;
}
