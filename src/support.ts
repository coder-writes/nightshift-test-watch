import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const stateRoot = join(root, ".nightshift");
export const model = process.env.NIGHTSHIFT_MODEL || "gemini-3.5-flash-lite";

function executable(configured: string | undefined, fallback: string) {
  return configured?.includes("/") && !isAbsolute(configured) ? resolve(root, configured) : configured || fallback;
}

const venv = join(root, ".venv", "bin", "python");
export const python = executable(process.env.NIGHTSHIFT_PYTHON, existsSync(venv) ? venv : "python3");
export const tirion = executable(process.env.TIRION_BIN, "tirion");
export const scanner = executable(process.env.SONAR_SCANNER, "sonar-scanner");

const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(PATH|LANG|LC_[A-Z_]+|TZ|TERM|SYSTEMROOT|HTTPS?_PROXY|ALL_PROXY|NO_PROXY|https?_proxy|all_proxy|no_proxy|SSL_CERT_FILE|SSL_CERT_DIR|REQUESTS_CA_BUNDLE|CURL_CA_BUNDLE|NODE_EXTRA_CA_CERTS|JAVA_HOME)$/.test(key)
));
const exec = promisify(execFile);

export async function command(file: string, args: string[], options: {
  cwd?: string; timeout?: number; env?: NodeJS.ProcessEnv; label?: string;
} = {}) {
  const { cwd = root, timeout = 30_000, env = {}, label = file } = options;
  try {
    const result = await exec(file, args, {
      cwd, timeout, env: { ...baseEnv, ...env }, maxBuffer: 2_000_000, killSignal: "SIGKILL"
    });
    return result.stdout.trim();
  } catch (error) {
    const reason = error as { code?: string | number; killed?: boolean };
    const status = reason.killed ? "timeout" : reason.code ?? "process error";
    throw new Error(`${label} failed (${status})`);
  }
}

export const git = (args: string[], cwd = root) =>
  command("git", args, { cwd, env: { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }, label: `git ${args[0]}` });

export function safeMessage(error: unknown): string {
  const input = error instanceof Error ? error.message : "Unknown error";
  return [process.env.GEMINI_API_KEY, process.env.SONAR_TOKEN].filter((value): value is string => Boolean(value))
    .reduce((message, secret) => message.replaceAll(secret, "[redacted]"), input)
    .replace(/[\r\n]/g, " ").slice(0, 300);
}

export async function atomic(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(`${file}.tmp`, content, { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

export async function json<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export const save = (file: string, value: unknown) => atomic(file, JSON.stringify(value, null, 2) + "\n");

export function logger(dir: string) {
  return async (event: string, details: Record<string, unknown> = {}) => {
    const line = JSON.stringify({ time: new Date().toISOString(), event, ...details });
    await appendFile(join(dir, "shift.jsonl"), line + "\n", { mode: 0o600 });
    console.log(line);
  };
}

export type Log = ReturnType<typeof logger>;
