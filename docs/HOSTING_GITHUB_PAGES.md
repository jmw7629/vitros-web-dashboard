# Hosting the dashboard on GitHub Pages (free)

The web dashboard is a static Vite build, served free from this public repository by
GitHub Pages at **https://rem.prfktagent.com**. Phones install it from the browser
(**Add to Home Screen**); no app store, TestFlight or APK is required.

`.github/workflows/pages.yml` builds and publishes on every push to `main` (and on
demand from the Actions tab). It uses only browser-public settings and never deploys
Convex functions; those are deployed separately with `npx convex deploy`.

## One-time setup

1. **GitHub → Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. **Cloudflare DNS for `prfktagent.com` → Add record:**
   - Type `CNAME`, Name `rem`, Target `jmw7629.github.io`
   - Proxy status **DNS only** (grey cloud), so GitHub can issue the HTTPS certificate
3. **GitHub → Settings → Pages → Custom domain:** `rem.prfktagent.com` → Save. When the
   DNS check passes, tick **Enforce HTTPS**.
4. Run the workflow (**Actions → Deploy dashboard to GitHub Pages → Run workflow**) or
   push to `main`.

Optional repository variables (Settings → Secrets and variables → Actions → Variables):
`VITE_CONVEX_URL` (defaults to the production deployment), `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY`. All are browser-public. Never add service-role keys, deploy
keys or AI keys as `VITE_*` values.

## How it works

- `404.html` is a copy of `index.html`, so React Router deep links (`/rem/kanban`,
  `/scan-kiosk`) open the app. GitHub returns those with status 404, which browsers
  render normally.
- `CNAME` and `.nojekyll` are written into the build output by the workflow.
- `public/sw.js` caches only the app shell (hashed `/assets`, the page HTML, icons,
  manifest). Same-origin GET requests only; Convex and Supabase traffic is never cached.
  `scripts/pwa-shell-check.mjs` enforces that policy in CI.

## Limits to know

- GitHub Pages cannot set custom response headers, so the security headers in
  `vercel.json` (frame-ancestors, HSTS preload, Permissions-Policy) are not sent. HTTPS
  is still enforced. If those headers become a requirement, front the site with the
  Cloudflare proxy (orange cloud) after the certificate is issued and add the headers
  with a Cloudflare Transform Rule, or host the same `dist/` on Cloudflare Pages.
- GitHub Pages sets a 10-minute browser cache on files; a new deploy reaches users
  within minutes. Hashed assets never go stale.
- Usage limits (soft): 100 GB bandwidth per month and 10 builds per hour.

## Installing on phones

- **iPhone/iPad (Safari):** open `https://rem.prfktagent.com`, tap Share, then
  **Add to Home Screen**.
- **Android (Chrome):** open the site and tap **Install** in the banner (or the
  browser menu's **Install app**).
