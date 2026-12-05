import { stdin, stdout } from "node:process";
import { createRuntime } from "../../server/createRuntime.js";
import { isProductionLikeEnvironment } from "../../server/config/runtime.js";

if (typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile("server/.env"); } catch { /* optional local file */ }
}

function argumentsMap(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith("--")) throw new Error(`Unsupported argument: ${value}`);
    const key = value.slice(2);
    if (!["email", "display-name", "role"].includes(key)) throw new Error(`Unsupported argument: ${value}`);
    result[key] = argv[index += 1];
  }
  return result;
}

async function readSecret(label) {
  if (process.env.STAFF_BOOTSTRAP_PASSWORD) {
    const value = process.env.STAFF_BOOTSTRAP_PASSWORD;
    delete process.env.STAFF_BOOTSTRAP_PASSWORD;
    return value;
  }
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Set STAFF_BOOTSTRAP_PASSWORD for a non-interactive one-time bootstrap.");
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      stdout.write("\n");
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      const input = chunk.toString("utf8");
      if (input === "\u0003") return finish(new Error("Bootstrap cancelled."));
      if (input === "\r" || input === "\n") return finish();
      if (input === "\u007f") value = value.slice(0, -1);
      else value += input;
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const args = argumentsMap(process.argv.slice(2));
  if (!args.email || !args["display-name"] || !args.role) throw new Error("Usage: npm run staff:create -- --email person@example.test --display-name 'Name' --role admin");
  if (isProductionLikeEnvironment(process.env) && process.env.STAFF_BOOTSTRAP_CONFIRM !== "I_UNDERSTAND") {
    throw new Error("Production-like bootstrap requires STAFF_BOOTSTRAP_CONFIRM=I_UNDERSTAND.");
  }
  if (String(process.env.PERSISTENCE_DRIVER || "").toLowerCase() !== "postgres") throw new Error("Staff bootstrap requires PERSISTENCE_DRIVER=postgres.");
  const password = await readSecret("Password (hidden): ");
  const confirmation = await readSecret("Repeat password (hidden): ");
  if (password !== confirmation) throw new Error("Passwords do not match.");
  const runtime = await createRuntime({ env: process.env });
  try {
    const user = await runtime.services.staffAuth.createUser({
      email: args.email,
      displayName: args["display-name"],
      password,
      roleIds: String(args.role).split(",").map((role) => role.trim()).filter(Boolean),
    });
    console.log(`Created staff user ${user.email} (${user.id}).`);
  } finally {
    await runtime.close();
  }
}

main().catch((error) => {
  console.error(`Staff bootstrap failed: ${error.message}`);
  process.exitCode = 1;
});
