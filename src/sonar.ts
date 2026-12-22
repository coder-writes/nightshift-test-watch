import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { command, safeMessage, scanner } from "./support.ts";

export type Gate = { status: string; detail: string };

export async function qualityGate(worktree: string, branch: string): Promise<Gate> {
  const token = process.env.SONAR_TOKEN;
  const project = process.env.SONAR_PROJECT_KEY;
  const organization = process.env.SONAR_ORGANIZATION;
  if (!token || !project) return { status: "NOT_CONFIGURED", detail: "SONAR_TOKEN and SONAR_PROJECT_KEY are required." };
  try {
    const host = new URL(process.env.SONAR_HOST_URL || "https://sonarcloud.io");
    const metadata = join(worktree, ".scannerwork", "report-task.txt");
    let taskId = await taskFrom(metadata);
    if (!taskId) {
      const args = [`-Dsonar.projectKey=${project}`, `-Dsonar.branch.name=${branch}`];
      if (organization) args.push(`-Dsonar.organization=${organization}`);
      await command(scanner, args, {
        cwd: worktree, timeout: 180_000, label: "Sonar scanner",
        env: { SONAR_HOST_URL: host.toString(), SONAR_TOKEN: token }
      });
      taskId = await taskFrom(metadata);
    }
    if (!taskId) throw new Error("Scanner produced no compute-engine task ID");
    async function get(path: string, param: string, value: string) {
      const url = new URL(path, host.href.replace(/\/?$/, "/"));
      url.searchParams.set(param, value);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) throw new Error(`Sonar API returned HTTP ${response.status}`);
      return response.json();
    }
    for (let attempt = 0; attempt < 24; attempt++) {
      const { task } = await get("api/ce/task", "id", taskId);
      if (task?.status === "SUCCESS" && typeof task.analysisId === "string") {
        const { projectStatus } = await get("api/qualitygates/project_status", "analysisId", task.analysisId);
        if (!["OK", "ERROR", "WARN", "NONE"].includes(projectStatus?.status)) {
          throw new Error("Sonar returned an unknown gate status");
        }
        return {
          status: projectStatus.status,
          detail: `Branch ${branch}, analysis ${task.analysisId}.`
        };
      }
      if (!["PENDING", "IN_PROGRESS"].includes(task?.status)) {
        throw new Error(`Sonar compute task ${taskId} ended with ${String(task?.status)}`);
      }
      await sleep(5_000);
    }
    throw new Error(`Sonar compute task ${taskId} did not finish before the polling deadline`);
  } catch (error) {
    return { status: "CHECK_FAILED", detail: safeMessage(error) };
  }
}

async function taskFrom(file: string) {
  try {
    return /^ceTaskId=([\w-]+)\s*$/m.exec(await readFile(file, "utf8"))?.[1];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
