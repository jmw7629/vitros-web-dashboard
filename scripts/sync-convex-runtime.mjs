#!/usr/bin/env node
import { spawnSync } from "node:child_process";

const { env } = process;

if (env.VERCEL_ENV !== "production") {
  console.log("CONVEX_RUNTIME_ENV_SYNC=SKIPPED_NON_PRODUCTION");
  process.exit(0);
}

const requiredNames = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
];
// Authentication secrets are managed directly in Convex. A stale build-time
// copy must never overwrite a password/PIN rotation in the auth runtime.
// Only the explicitly named Zen credential can be synchronized for AI.
// OpenAI- and Go-named variables are never repurposed. Missing Zen values
// preserve any credential already configured directly in the Convex runtime.

if (!env.CONVEX_DEPLOY_KEY) {
  console.error("CONVEX_RUNTIME_ENV_SYNC=FAIL missing CONVEX_DEPLOY_KEY");
  process.exit(1);
}

const values = new Map();
for (const name of requiredNames) {
  const value = env[name];
  if (!value) {
    console.error(`CONVEX_RUNTIME_ENV_SYNC=FAIL missing ${name}`);
    process.exit(1);
  }
  values.set(name, value);
}
if (env.OPENCODE_ZEN_API_KEY?.trim()) values.set("OPENCODE_ZEN_API_KEY", env.OPENCODE_ZEN_API_KEY.trim());
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
for (const [name, value] of values) {
  const result = spawnSync(npx, ["convex", "env", "set", "--prod", name], {
    input: value,
    encoding: "utf8",
    env,
    shell: false,
    stdio: ["pipe", "ignore", "pipe"],
  });

  if (result.error || result.status !== 0) {
    const status = result.status ?? "spawn-error";
    console.error(`CONVEX_RUNTIME_ENV_SYNC=FAIL variable=${name} status=${status}`);
    // The value travels over stdin, so the CLI's stderr never contains it. Surface the
    // reason (for example an invalid or rotated CONVEX_DEPLOY_KEY) so failed builds are diagnosable.
    const reason = String(result.stderr ?? result.error?.message ?? "")
      .replaceAll(value, "[redacted]")
      .trim()
      .split("\n")
      .slice(-8)
      .join("\n");
    if (reason) console.error(`CONVEX_RUNTIME_ENV_SYNC_REASON:\n${reason}`);
    process.exit(1);
  }
}

console.log(`CONVEX_RUNTIME_ENV_SYNC=PASS variables=${values.size}`);
