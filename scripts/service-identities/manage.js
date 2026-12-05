import { stdout } from "node:process";
import { createRuntime } from "../../server/createRuntime.js";
import { isProductionLikeEnvironment } from "../../server/config/runtime.js";

if (typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile("server/.env"); } catch { /* optional local file */ }
}

const ALLOWED_ARGUMENTS = new Set([
  "name", "description", "scope", "scopes", "identity-id", "credential-id", "expires-at", "reason", "actor-id",
]);

function argumentsMap(argv) {
  const result = { scope: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith("--")) throw new Error("Unsupported positional argument.");
    const key = value.slice(2);
    if (!ALLOWED_ARGUMENTS.has(key)) throw new Error(`Unsupported argument: --${key}`);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) throw new Error(`A value is required for --${key}.`);
    index += 1;
    if (key === "scope") result.scope.push(next);
    else if (key === "scopes") result.scope.push(...next.split(",").map((scope) => scope.trim()).filter(Boolean));
    else result[key] = next;
  }
  return result;
}

function actorId(args) {
  return args["actor-id"] || process.env.SERVICE_IDENTITY_ACTOR_ID || null;
}

function requireProvisioningGuards(args) {
  if (String(process.env.PERSISTENCE_DRIVER || "").toLowerCase() !== "postgres") {
    throw new Error("Service identity management requires PERSISTENCE_DRIVER=postgres.");
  }
  if (isProductionLikeEnvironment(process.env) && process.env.SERVICE_IDENTITY_CONFIRM !== "I_UNDERSTAND") {
    throw new Error("Production-like service identity management requires SERVICE_IDENTITY_CONFIRM=I_UNDERSTAND.");
  }
  if (isProductionLikeEnvironment(process.env) && !actorId(args)) {
    throw new Error("Production-like service identity management requires --actor-id or SERVICE_IDENTITY_ACTOR_ID.");
  }
}

function requireValue(args, key) {
  if (!args[key]) throw new Error(`Usage requires --${key}.`);
  return args[key];
}

async function main() {
  const [command, ...argv] = process.argv.slice(2);
  if (!command || !["create", "credential-create", "credential-rotate", "credential-revoke", "cleanup"].includes(command)) {
    throw new Error("Usage: create | credential-create | credential-rotate | credential-revoke | cleanup");
  }
  const args = argumentsMap(argv);
  requireProvisioningGuards(args);
  const runtime = await createRuntime({ env: process.env });
  try {
    if (command === "create") {
      const identity = await runtime.services.serviceAuth.createIdentity({
        name: requireValue(args, "name"),
        ...(args.description !== undefined ? { description: args.description } : {}),
        scopeIds: args.scope,
      }, { actorId: actorId(args) });
      stdout.write(`Created service identity ${identity.name} (${identity.id}).\n`);
      return;
    }

    if (command === "credential-create") {
      const issued = await runtime.services.serviceAuth.createCredential({
        serviceIdentityId: requireValue(args, "identity-id"),
        ...(args["expires-at"] !== undefined ? { expiresAt: args["expires-at"] } : {}),
      }, { actorId: actorId(args) });
      stdout.write(`Created service credential ${issued.credential.id}. The token is shown once:\n${issued.token}\n`);
      return;
    }

    if (command === "credential-rotate") {
      const issued = await runtime.services.serviceAuth.rotateCredential(
        requireValue(args, "credential-id"),
        args["expires-at"] !== undefined ? { expiresAt: args["expires-at"] } : {},
        { actorId: actorId(args) },
      );
      stdout.write(`Rotated service credential ${issued.credential.id}. The new token is shown once:\n${issued.token}\n`);
      return;
    }

    if (command === "credential-revoke") {
      const credential = await runtime.services.serviceAuth.revokeCredential(
        requireValue(args, "credential-id"),
        args.reason !== undefined ? { reason: args.reason } : {},
        { actorId: actorId(args) },
      );
      if (!credential) throw new Error("Service credential not found.");
      stdout.write(`Revoked service credential ${credential.id}.\n`);
      return;
    }

    const removed = await runtime.services.serviceAuth.cleanupExpired();
    stdout.write(`Marked ${removed} expired service credential(s).\n`);
  } finally {
    await runtime.close();
  }
}

main().catch((error) => {
  console.error(`Service identity management failed: ${error.message}`);
  process.exitCode = 1;
});
