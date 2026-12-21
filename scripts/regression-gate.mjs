#!/usr/bin/env node
// Deployment secret-boundary gate.
//
// The web app is a static build (GitHub Pages or self-hosted nginx). Convex functions
// deploy from their own workflow. This gate keeps those two paths separate and makes
// sure no deployment path can place secrets in the browser bundle or in build logs.
// It replaces the former Vercel build/env-sync gate (Vercel is retired).
import { existsSync, readFileSync } from "node:fs";

const failures = [];
const requireInvariant = (ok, message) => {
  if (!ok) failures.push(message);
};
const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
// Workflow comments document the boundary; only executable YAML is checked.
const readYaml = (path) => read(path).replace(/^\s*#.*$/gm, "").replace(/\s+#\s.*$/gm, "");

// Vercel is retired: its build hook used to deploy Convex and copy secrets.
for (const retired of ["vercel.json", "scripts/sync-convex-runtime.mjs", "scripts/vercel-convex-coupling-check.mjs"]) {
  requireInvariant(!existsSync(retired), `${retired} is retired and must not return`);
}

// Static site publishing: browser-public values only, never Convex, never secrets.
const pages = readYaml(".github/workflows/pages.yml");
requireInvariant(pages.length > 0, "pages.yml is missing");
requireInvariant(!/\$\{\{[^}]*\bsecrets\./.test(pages), "pages.yml must not read repository secrets");
requireInvariant(!/convex\s+deploy|convex\s+env/.test(pages), "pages.yml must never deploy or configure Convex");
const pageEnvNames = [...pages.matchAll(/^\s+([A-Z][A-Z0-9_]+):\s*\$\{\{/gm)].map((m) => m[1]);
for (const name of pageEnvNames) {
  requireInvariant(name.startsWith("VITE_"), `pages.yml build env ${name} is not a browser-public VITE_ value`);
}
for (const forbidden of ["SERVICE_ROLE", "DEPLOY_KEY", "ADMIN_KEY", "OPENAI", "ZEN_API_KEY", "PRIVATE_KEY", "JWKS"]) {
  requireInvariant(!pages.includes(forbidden), `pages.yml must not reference ${forbidden}`);
}
requireInvariant(
  pages.includes("Refuse to publish secret-shaped strings") && pages.includes('"role":"service_role"'),
  "pages.yml must refuse to publish bundles containing secret-shaped strings",
);
requireInvariant(!/push\s+(-f|--force)/.test(pages), "pages.yml must publish without rewriting gh-pages history");

// Convex deployment: secrets only as CLI environment, never echoed, never copied.
const convexDeploy = readYaml(".github/workflows/convex-deploy.yml");
requireInvariant(convexDeploy.length > 0, "convex-deploy.yml is missing");
requireInvariant(!/\bVITE_/.test(convexDeploy), "convex-deploy.yml must not create browser variables");
requireInvariant(!/convex\s+env\s+set/.test(convexDeploy), "convex-deploy.yml must not copy runtime secrets into Convex");
requireInvariant(!/echo[^\n]*\$\{?(CONVEX_|secrets)/.test(convexDeploy), "convex-deploy.yml must not echo secrets");
const secretRefs = [...convexDeploy.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]);
for (const name of secretRefs) {
  requireInvariant(
    ["CONVEX_SELF_HOSTED_URL", "CONVEX_SELF_HOSTED_ADMIN_KEY", "CONVEX_DEPLOY_KEY"].includes(name),
    `convex-deploy.yml reads unexpected secret ${name}`,
  );
}

// Browser-side configuration never names server secrets.
const viteConfig = read("vite.config.ts");
for (const forbidden of ["VITE_SUPABASE_SERVICE_ROLE_KEY", "VITE_OPENAI_API_KEY", "VITE_CONVEX_DEPLOY_KEY", "SERVICE_ROLE_KEY"]) {
  requireInvariant(!viteConfig.includes(forbidden), `vite.config.ts must not reference ${forbidden}`);
}
const envExample = read(".env.example");
requireInvariant(!/^VITE_[A-Z_]*(SERVICE_ROLE|DEPLOY_KEY|ADMIN_KEY|OPENAI|SECRET)/m.test(envExample), ".env.example must not define secret VITE_ variables");

if (failures.length > 0) {
  for (const failure of failures) console.error(`DEPLOYMENT_SECRET_BOUNDARY=FAIL ${failure}`);
  process.exit(1);
}

console.log("DEPLOYMENT_SECRET_BOUNDARY=PASS");
console.log("STATIC_SITE_SECRETS=NONE");
console.log("CONVEX_DEPLOY_SEPARATE=YES");
console.log("SECRET_VALUES_LOGGED=NO");
