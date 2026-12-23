import { execFileSync, execSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const openApiUrl = "http://127.0.0.1:5180/openapi/v1.json";
const backendArgs = [
  "run",
  "--project",
  "../backend/src/RentalManagement.Api/RentalManagement.Api.csproj",
  "--urls",
  "http://127.0.0.1:5180",
];
const startupTimeoutMs = 90_000;
const pollIntervalMs = 500;
const requestTimeoutMs = 1_500;

let backendProcess;
let backendOutput = "";

const delay = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms));

async function isOpenApiReachable() {
  try {
    const response = await fetch(openApiUrl, { signal: AbortSignal.timeout(requestTimeoutMs) });
    return response.ok;
  } catch {
    return false;
  }
}

function stopBackend() {
  if (!backendProcess || backendProcess.exitCode !== null || backendProcess.signalCode !== null)
    return;

  try {
    if (process.platform === "win32") {
      execSync(`taskkill /PID ${backendProcess.pid} /T /F`, { stdio: "ignore" });
    } else {
      process.kill(-backendProcess.pid, "SIGTERM");
    }
  } catch {
    backendProcess = undefined;
    return;
  }

  backendProcess = undefined;
}

function startBackend() {
  console.log("Backend is not running; starting it for the API drift check.");
  backendProcess = spawn("dotnet", backendArgs, {
    cwd: process.cwd(),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  for (const stream of [backendProcess.stdout, backendProcess.stderr]) {
    stream?.on("data", (chunk) => {
      backendOutput = `${backendOutput}${chunk.toString()}`.slice(-4_000);
    });
  }
  backendProcess.on("error", (error) => {
    backendOutput += `\n${error.message}`;
  });
}

async function ensureOpenApiReachable() {
  if (await isOpenApiReachable()) return;

  startBackend();
  const deadline = Date.now() + startupTimeoutMs;

  while (Date.now() < deadline) {
    if (await isOpenApiReachable()) return;

    if (backendProcess.exitCode !== null || backendProcess.signalCode !== null) {
      throw new Error(`Backend exited before ${openApiUrl} became available.\n${backendOutput}`);
    }

    await delay(pollIntervalMs);
  }

  throw new Error(
    `Timed out after ${startupTimeoutMs / 1_000}s waiting for ${openApiUrl}.\n${backendOutput}`,
  );
}

async function main() {
  const openApiInput = process.env.OPENAPI_INPUT?.trim();
  const inputSource = openApiInput ? resolve(openApiInput) : openApiUrl;
  if (openApiInput) {
    if (!existsSync(inputSource)) {
      throw new Error(`OpenAPI input file does not exist: ${inputSource}`);
    }
  } else {
    await ensureOpenApiReachable();
  }

  const tempDir = mkdtempSync(join(tmpdir(), "hey-api-check-"));
  const openapiTsBin = resolve("node_modules/@hey-api/openapi-ts/bin/run.js");
  try {
    execFileSync(
      process.execPath,
      [openapiTsBin, "--input", inputSource, "--output", tempDir, "--silent"],
      {
        cwd: process.cwd(),
        stdio: "inherit",
      },
    );

    const generatedPath = join(tempDir, "types.gen.ts");
    const checkedInPath = resolve("src/types/api.generated.ts");

    if (!existsSync(generatedPath)) {
      throw new Error(`Generation did not produce ${generatedPath}.`);
    }

    const normalize = (value) => value.toString().replaceAll("\r\n", "\n");
    const generated = normalize(readFileSync(generatedPath));
    const checkedIn = normalize(readFileSync(checkedInPath));

    if (generated !== checkedIn) {
      console.error(
        `API drift detected: generated types differ from ${checkedInPath}. Run "pnpm run generate:api" and commit the result.`,
      );
      process.exitCode = 1;
      return;
    }

    console.log("API types are in sync with the backend OpenAPI document.");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stopBackend();
    process.exit(signal === "SIGINT" ? 130 : 143);
  });
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(() => {
    stopBackend();
  });
