import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const CODEX_MODEL = process.env.MAYI_CODEX_MODEL ?? "gpt-5.6-sol";
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

interface CodexStructuredOptions {
  prompt: string;
  schemaPath: string;
  images?: Array<{ data: Buffer; filename: string }>;
  timeoutMs?: number;
  liveWebSearch?: boolean;
}

export class CodexCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CodexCliError";
  }
}

function safeCodexError(stderr: string, exitCode: number | null): string {
  if (/not found|enoent/i.test(stderr)) return "Codex CLI is not installed or not available on PATH.";
  if (/not logged in|authentication|unauthorized|status.?401/i.test(stderr)) return "Codex CLI is not authenticated with ChatGPT.";
  if (/not supported.*ChatGPT account/i.test(stderr)) return `${CODEX_MODEL} is not available to this ChatGPT account.`;
  if (/rate.?limit|usage limit|credit/i.test(stderr)) return "Codex CLI usage is temporarily unavailable.";
  return `Codex CLI exited with code ${exitCode ?? "unknown"}.`;
}

export async function runCodexStructured<T>({
  prompt,
  schemaPath,
  images = [],
  timeoutMs = 120_000,
  liveWebSearch = false,
}: CodexStructuredOptions): Promise<T> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "mayiagent-codex-"));
  const imagePaths: string[] = [];

  try {
    for (const [index, image] of images.entries()) {
      const filename = `${index}-${basename(image.filename).replace(/[^a-zA-Z0-9._-]/g, "-")}`;
      const path = join(temporaryDirectory, filename);
      await writeFile(path, image.data);
      imagePaths.push(path);
    }

    const args = [
      ...(liveWebSearch ? ["--search"] : []),
      "exec",
      "--ephemeral",
      "--ignore-user-config",
      "--ignore-rules",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--model",
      CODEX_MODEL,
      "-c",
      'model_reasoning_effort="low"',
      "-c",
      'shell_environment_policy.inherit="none"',
      "--output-schema",
      schemaPath,
      "--color",
      "never",
      ...imagePaths.flatMap((path) => ["--image", path]),
      "-",
    ];

    const environment = { ...process.env };
    delete environment.OPENAI_API_KEY;
    delete environment.CODEX_API_KEY;

    const result = await new Promise<{ stdout: string; stderr: string; exitCode: number | null }>((resolve, reject) => {
      const child = spawn("codex", args, {
        cwd: temporaryDirectory,
        env: environment,
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      let settled = false;

      const timeout = setTimeout(() => {
        settled = true;
        child.kill("SIGTERM");
        reject(new CodexCliError(`Codex CLI exceeded its ${Math.round(timeoutMs / 1_000)} second limit.`));
      }, timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => {
        if (stdout.length < MAX_OUTPUT_BYTES) stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        if (stderr.length < MAX_OUTPUT_BYTES) stderr += chunk.toString("utf8");
      });
      child.once("error", (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(new CodexCliError(error.message.includes("ENOENT") ? "Codex CLI is not installed or not available on PATH." : error.message));
      });
      child.once("close", (exitCode) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve({ stdout, stderr, exitCode });
      });
      child.stdin.end(prompt);
    });

    if (result.exitCode !== 0) throw new CodexCliError(safeCodexError(result.stderr, result.exitCode));

    try {
      return JSON.parse(result.stdout.trim()) as T;
    } catch {
      throw new CodexCliError("Codex CLI returned an invalid structured response.");
    }
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}

export { CODEX_MODEL };
