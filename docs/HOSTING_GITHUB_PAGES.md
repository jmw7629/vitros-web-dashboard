# Hosting without Vercel or Convex Cloud

The dashboard runs on free, limit-free infrastructure:

| Piece | Where it runs | Cost |
|---|---|---|
| Web app (static Vite build, installable PWA) | GitHub Pages from this public repo, **or** nginx on your own server | Free |
| App logic, logins, live updates | **Self-hosted Convex** (open source, Docker) on your server | Free, no plan limits |
| Inventory / REM database | Self-hosted Supabase (PostgreSQL, Docker) on your server | Free, no plan limits |

Vercel is retired: `vercel.json` and its Convex env-sync build hook are gone. Convex
Cloud keeps working until the self-hosted backend is up; see
[`SELF_HOSTING_HANDOVER.md`](SELF_HOSTING_HANDOVER.md) for the server install and data
export, then switch the two settings in "Moving to self-hosted Convex" below.

## Web app on GitHub Pages

GitHub Pages already serves this repository's `gh-pages` branch.
`.github/workflows/pages.yml` builds the dashboard on every push to `main` (or on
demand from the Actions tab), refuses to publish if the bundle contains anything
secret-shaped (OpenAI keys, Supabase secret or service-role keys), and replaces the
branch contents with an ordinary commit. It writes:

- `404.html` (a copy of `index.html`) so deep links such as `/rem/kanban` open the app,
- `CNAME` with `rem.prfktagent.com`, which sets the custom domain,
- `.nojekyll`.

### One-time DNS (Cloudflare, where `prfktagent.com` lives)

Add a record: type `CNAME`, name `rem`, target `jmw7629.github.io`, proxy status
**DNS only** (grey cloud). Then in GitHub → Settings → Pages tick **Enforce HTTPS**
once the certificate is issued (usually minutes).

### Limits of GitHub Pages

- No custom response headers. The security headers (CSP frame-ancestors, HSTS,
  Permissions-Policy, X-Frame-Options) are defined in
  `deploy/self-host/nginx-vitros.conf` and enforced by
  `scripts/browser-response-headers-security-check.mjs`; they apply when the app is
  served by that nginx. On GitHub Pages they can be added by turning on the Cloudflare
  proxy (orange cloud) after the certificate is issued and adding them in a
  Cloudflare Transform Rule.
- Files get a 10-minute browser cache; hashed assets never go stale.
- Soft usage limits: 100 GB bandwidth/month, 10 builds/hour.

## Convex functions

Vercel used to run `npx convex deploy` on production builds. That now lives in
`.github/workflows/convex-deploy.yml`, which runs on pushes to `main` that touch
`convex/` (or on demand) and picks the backend from repository secrets
(Settings → Secrets and variables → Actions):

- Self-hosted Convex: `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`
- Convex Cloud (until migrated): `CONVEX_DEPLOY_KEY`

With neither set, the workflow skips the deploy and says so. Runtime secrets
(`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, auth keys, `OPENCODE_ZEN_API_KEY`) are set
once, directly in the Convex deployment with `npx convex env set`; no workflow copies
them.

## Moving to self-hosted Convex

1. Install Convex and Supabase on the server (`SELF_HOSTING_HANDOVER.md`, sections 3–6).
2. Repository variable `VITE_CONVEX_URL` = the self-hosted Convex API URL
   (for example `https://vitros-api.<domain>`).
3. Repository secrets `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`;
   delete `CONVEX_DEPLOY_KEY`.
4. Run **Deploy Convex functions**, then **Deploy dashboard to GitHub Pages**.

## Installing on phones

- **iPhone/iPad (Safari):** open `https://rem.prfktagent.com`, tap Share, then
  **Add to Home Screen**.
- **Android (Chrome):** open the site and tap **Install** in the banner (or the
  browser menu's **Install app**).
