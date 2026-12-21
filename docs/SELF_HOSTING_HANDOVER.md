# VITROS / REM Command Center — Self-Hosting & Handover to QuidelOrtho

Goal: run the whole system on a company server at **no licence cost**, owned by
QuidelOrtho, while the original developer keeps the ability to ship fixes.

Every component below is open source and free to self-host. Nothing here needs
a Vercel, Convex Cloud, Supabase Cloud, Resend or Apple subscription.

---

## 1. What runs where

| Piece | Today (paid cloud) | On the company server (free) |
|---|---|---|
| Web app (React build) | GitHub Pages (interim; Vercel is retired) | Static files served by nginx |
| App logic, logins, file storage | Convex Cloud | **Self-hosted Convex** (Docker) |
| Inventory / REM database | Supabase Cloud (PostgreSQL) | **Self-hosted Supabase** (Docker, PostgreSQL) |
| Phone apps | TestFlight / APK | Installable web app (PWA) — see §8 |

**Decision — PostgreSQL on a Linux VM, plus a read-only link to SQL Server:**
QuidelOrtho has both Microsoft SQL Server and Linux VMs. The app keeps its own
**PostgreSQL** database on the VM, because the inventory ledger, stage rules and audit
functions are written in PostgreSQL and SQL Server cannot run them as-is. Company
reporting in SQL Server, Power BI or Excel reads the app's data through the read-only
`reporting` schema (§12), so no data is copied by hand and SQL Server never writes to
the ledger. Ask IT for a **Linux VM (Ubuntu 24.04, 4 CPU, 8 GB RAM, 100 GB disk)**.

Do **not** use Docker Desktop on Windows: it requires a paid licence at companies over
250 employees. Docker Engine on Linux is free.

---

## 2. What to ask IT for (one ticket)

A ready-to-forward version is in [`QUIDELORTHO_IT_REQUEST.md`](QUIDELORTHO_IT_REQUEST.md).

1. Linux VM as above, with Docker Engine + Docker Compose plugin installed.
2. Three internal DNS names + TLS certificates pointing at the VM, e.g.
   `vitros.<company domain>`, `vitros-api.<company domain>`, `vitros-site.<company domain>`.
3. Ports 443 open from the plant network (and VPN, for phones). Port 6791 (admin
   dashboard) and 8000 (database studio) restricted to admins.
4. Nightly VM backup (covers the database and uploaded scans).
5. A QuidelOrtho GitHub organization (or Azure DevOps project) to own the code.
6. Optional: a service mailbox if the ISI/DHR/prod email intake is wanted (see §9).

---

## 3. Export today's data (do this from your Mac **before** cancelling anything)

### 3a. PostgreSQL (inventory, REM, audit log)
Supabase dashboard → Project → **Connect** → copy the *Session pooler* connection
string. Then on the Mac:

```bash
brew install libpq && brew link --force libpq
# schema + data for the app's schema; roles are recreated by self-hosted Supabase
pg_dump "postgresql://postgres.<ref>:<password>@<host>:5432/postgres" \
  --schema=public --no-owner --no-privileges -Fc -f vitros_public.dump
```
The repo's `supabase/migrations` only contain later changes — the base tables
(stock, rem_analyzers, audit_log …) live only in this dump, so it is required.

### 3b. Convex (users, settings, email-intake reports, uploaded files)
```bash
cd vitros-web-dashboard
npx convex export --prod --include-file-storage --path convex_backup.zip
```

### 3c. Secrets to copy (write them down privately — never into the repo)
From the Convex Cloud dashboard → Settings → Environment Variables:
`JWT_PRIVATE_KEY`, `JWKS`, `AUTH_PRIVATE_KEY`, `VITROS_SUPERUSER_PASSWORD_HASH`,
`OPENCODE_ZEN_API_KEY` (optional AI), `RESEND_*` (optional email).
`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` will be **new** values from §4.

---

## 4. Install the database (self-hosted Supabase) on the VM

```bash
sudo mkdir -p /srv && cd /srv
git clone --depth 1 https://github.com/supabase/supabase
cp -r supabase/docker vitros-db && cd vitros-db
cp .env.example .env
```
Edit `.env` and replace **every** default secret (`POSTGRES_PASSWORD`, `JWT_SECRET`,
`ANON_KEY`, `SERVICE_ROLE_KEY`, `DASHBOARD_PASSWORD`, …) — the file's comments
link to the key generator. Then:

```bash
docker compose pull && docker compose up -d
```

Restore your data (copy `vitros_public.dump` to the VM first):
```bash
docker compose exec -T db pg_restore -U postgres -d postgres --no-owner --clean --if-exists < vitros_public.dump
```
Then apply any repo migrations newer than the dump, in filename order (each is
safe to re-run only if not yet applied — check the `supabase_migrations` history or
apply only files dated after your export):
```bash
cd /srv/vitros-web-dashboard
for f in supabase/migrations/*.sql; do echo "$f"; done   # review the list first
docker compose -f /srv/vitros-db/docker-compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/migrations/<file>.sql
```
New values for later: `SUPABASE_URL=http://<vm>:8000` (or its HTTPS name) and the
`SERVICE_ROLE_KEY` / `ANON_KEY` you set in `.env`.

Create the Convex storage database and user on the same Postgres:
```bash
docker compose exec db psql -U postgres -c "create user convex_user with password '<strong>';" \
  -c "create database convex_self_hosted owner convex_user;"
```

---

## 5. Install self-hosted Convex

```bash
cd /srv && git clone https://github.com/<QuidelOrtho-org>/vitros-web-dashboard
cd vitros-web-dashboard/deploy/self-host
cp convex.env.example convex.env   # fill in; INSTANCE_SECRET = `openssl rand -hex 32`
docker compose -f docker-compose.convex.yml --env-file convex.env up -d
docker compose -f docker-compose.convex.yml exec backend ./generate_admin_key.sh
```
Keep the printed **admin key** in the company password vault. It is what lets
someone deploy code — whoever holds it can ship changes (see §10).

Point Postgres at the Supabase DB container: either publish its port 5432 to the VM
(Supabase `.env` → pooler) or put both compose projects on one Docker network.

---

## 6. Deploy the app code to your own Convex

On any machine with Node 20+ and the repo (the VM, or your Mac over VPN):
```bash
npm ci
export CONVEX_SELF_HOSTED_URL=https://vitros-api.<company domain>
export CONVEX_SELF_HOSTED_ADMIN_KEY='<admin key>'
npx convex deploy
npx convex import --replace-all convex_backup.zip       # users/settings/files from §3b
npx convex env set SUPABASE_URL https://<supabase host>
npx convex env set SUPABASE_SERVICE_ROLE_KEY '<service role key>'
npx convex env set JWT_PRIVATE_KEY "$(cat jwt_private_key.txt)"   # from §3c, same for JWKS, AUTH_PRIVATE_KEY, VITROS_SUPERUSER_PASSWORD_HASH
npx convex env set SITE_URL https://vitros.<company domain>
```
Copying the same JWT keys and password hash means every existing login keeps working.

---

## 7. Build and serve the web app

```bash
VITE_CONVEX_URL=https://vitros-api.<company domain> \
VITE_SUPABASE_URL=https://<supabase host> \
VITE_SUPABASE_ANON_KEY='<anon key>' \
npm run build
sudo mkdir -p /srv/vitros && sudo cp -r dist /srv/vitros/
sudo apt install -y nginx
sudo cp deploy/self-host/nginx-vitros.conf /etc/nginx/sites-enabled/vitros.conf   # edit names/cert paths
sudo nginx -t && sudo systemctl reload nginx
```
Open `https://vitros.<company domain>`, sign in, and check: Stock Summary totals,
REM Kanban, a test receive/issue on a test part, Audit log entry created.

The nginx config carries the browser security headers; CI checks them
(`scripts/browser-response-headers-security-check.mjs`), so keep every `add_header`
line when you edit hostnames or certificate paths.

Once this is live, retire the interim public site: delete the `gh-pages` branch or
turn off GitHub Pages, remove `.github/workflows/pages.yml`, and remove the
`rem.prfktagent.com` DNS record.

---

## 8. Phones: free and transferable

- **Recommended (free):** the web app is installable. iPhone: Safari → Share →
  *Add to Home Screen*. Android: Chrome → ⋮ → *Install app*. It opens full-screen
  like an app, needs no store account, and moves with the server automatically.
- **Native iOS app** (`ios/RemCommandCenter`): App Store/TestFlight distribution
  requires an Apple Developer account at **$99/year** — not free. If QuidelOrtho
  wants it, they enrol their own company account and you transfer the app
  (App Store Connect → App → *Transfer App*). Before rebuilding, change the URL the
  app loads to `https://vitros.<company domain>`.
- **Android APK:** free to side-load or push through the company MDM (Intune);
  the Play Store is a one-time $25 if ever needed. Update the loaded URL the same way.

---

## 9. Optional features after the move

- **AI form reading (ISI/DHR):** needs an AI API key (`OPENCODE_ZEN_API_KEY`), which
  is paid per use. Without it, reports can be keyed in manually.
- **Email intake:** needs a mailbox that can POST to
  `https://vitros-site.<company domain>/email/inbound`. Ask IT whether Exchange/
  Power Automate can forward attachments to that URL; otherwise leave it off.
- **SAP posting** stays staged/asynchronous as today.

---

## 10. Handover: QuidelOrtho owns it, you can still fix it

1. **Code:** GitHub → repo → Settings → *Transfer ownership* → the QuidelOrtho org.
   Ask the org admin to add you as a collaborator with **Write** (not Admin).
   Your fixes then go: branch → pull request → a QuidelOrtho reviewer merges.
2. **Server & data:** the VM, database and backups are IT's. You hold no passwords
   to them after handover unless IT grants a named account.
3. **Deploy rights:** the Convex admin key lives in the company vault. Either IT runs
   §6–§7 after each merge, or they give you a named copy they can rotate
   (`generate_admin_key.sh` again invalidates nothing; to revoke, change
   `INSTANCE_SECRET` and restart, then re-issue keys).
4. **Cancel the old services** only after a week of parallel running: the GitHub
   Pages site, Convex Cloud, Supabase Cloud, Resend, Netlify, and revoke your App Store Connect
   API keys.
5. **Records:** the inventory ledger and audit_log move with the database dump, so
   the full history (actor, time, before/after) is preserved.

---

## 11. Updating later (the routine you'll use for fixes)

```bash
git pull                       # merged change from the QuidelOrtho repo
npm ci
npx convex deploy              # backend (with the two CONVEX_SELF_HOSTED_* vars set)
# if the change has a new supabase/migrations/*.sql file, apply it as in §4
npm run build && sudo cp -r dist /srv/vitros/   # web app
```
Phones using the installed web app pick up the new version on next open.

**Automatic deploys from GitHub:** GitHub's cloud runners cannot reach a server inside
the company network, so `.github/workflows/convex-deploy.yml` cannot deploy to the VM
from GitHub-hosted runners. Either run the routine above after each merge, or ask IT to
register a GitHub self-hosted runner on the VM (free) and set the repository secrets
`CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY` with
`runs-on: self-hosted` in that workflow.

---

## 12. Microsoft SQL Server reporting link (read-only)

The app's data stays in PostgreSQL; SQL Server reads it live.

1. **On the VM (once):** create the reporting schema and login, then set its password
   interactively (it is never stored in a file):
   ```bash
   psql "$POSTGRES_ADMIN_URL" -f deploy/self-host/sql-server-reporting.sql
   psql "$POSTGRES_ADMIN_URL" -c '\password vitros_reporting'
   ```
   This creates one view per reporting table in schema `reporting` (stock, audit_log,
   REM tables, cycle counts, kits) and a login that can only read those views:
   no base tables, no writes, read-only sessions, 60-second query limit. Re-running
   it refreshes the views after a schema change. Check row counts against the app;
   if a table uses `FORCE ROW LEVEL SECURITY`, its view returns only what the owner
   may see.
2. **Allow the SQL Server host** to reach PostgreSQL on 5432 (firewall and a
   `pg_hba.conf` line for that host only, with `scram-sha-256`).
3. **On the SQL Server host:** install the free *psqlODBC* driver, create a system DSN
   (`VITROS`, server = VM, database = postgres, user = `vitros_reporting`), then:
   ```sql
   EXEC sp_addlinkedserver @server = N'VITROS', @srvproduct = N'PostgreSQL',
        @provider = N'MSDASQL', @datasrc = N'VITROS';
   EXEC sp_addlinkedsrvlogin @rmtsrvname = N'VITROS', @useself = 'FALSE',
        @rmtuser = N'vitros_reporting', @rmtpassword = N'<from the vault>';
   SELECT * FROM OPENQUERY(VITROS, 'select * from reporting.rem_analyzers');
   ```
   Power BI and Excel can use the same DSN or the built-in PostgreSQL connector.
