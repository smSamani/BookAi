import { createServer } from "./app.js";
import { redactRuntimeError } from "./config/runtime.js";
import { createRuntime } from "./createRuntime.js";

// Load server/.env (gitignored) if present. Node 20.6+ supports loadEnvFile.
try {
  process.loadEnvFile(new URL("./.env", import.meta.url));
} catch {
  // No .env file: rely on the ambient environment.
}

async function closeWithTimeout(server, runtime, signal) {
  console.log(`BookAi backend shutting down (${signal}).`);
  const timeout = setTimeout(() => {
    console.error("BookAi backend shutdown timed out.");
    server.closeAllConnections?.();
    process.exit(1);
  }, 10_000);
  timeout.unref();
  try {
    await new Promise((resolve) => server.close(() => resolve()));
    await runtime.close();
    console.log("BookAi backend shutdown complete.");
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  const runtime = await createRuntime({ env: process.env });
  const server = createServer({ runtime });
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    closeWithTimeout(server, runtime, signal).catch((error) => {
      console.error(`BookAi backend shutdown failed: ${redactRuntimeError(error)}`);
      process.exitCode = 1;
    });
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  server.listen(runtime.config.port, runtime.config.host, () => {
    console.log(`BookAi repair backend listening on http://${runtime.config.host}:${runtime.config.port} persistence=${runtime.driver}`);
    const gemini = runtime.config.secretMetadata.providers.gemini;
    console.log(`Gemini voice secret: ${gemini.source}`);
  });
}

main().catch((error) => {
  console.error(`BookAi backend startup failed: ${redactRuntimeError(error)}`);
  process.exitCode = 1;
});
