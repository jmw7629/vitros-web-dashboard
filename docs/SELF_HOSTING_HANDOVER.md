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

## How to read the steps below

Every command block says **where** it runs: **Mac** (Terminal on your Mac),
**VM** (an SSH session on the QuidelOrtho Linux server) or **SQL Server host**.
Run the blocks in order, top to bottom, and run every line, including the `cd` and
`mkdir` lines: each block starts by moving into the folder it needs.

Values in `<angle brackets>` are yours to fill in. Every one is set once, in a
`export NAME=...` line at the top of the block that needs it, so the commands below
it can be pasted unchanged. Passwords and keys are never typed into files in the
repository.

---

## 3. Export today's data (Mac, **before** cancelling anything)

### 3a. Install the export tools (Mac, once)
```bash
cd ~
brew install libpq node@22
brew link --force libpq
pg_dump --version          # must print 15 or newer
node --version             # must print v22 or newer
```

### 3b. Make an export folder and get the code (Mac)
```bash
mkdir -p ~/vitros-export
cd ~/vitros-export
git clone https://github.com/jmw7629/vitros-web-dashboard.git
cd ~/vitros-export/vitros-web-dashboard
npm ci
```

### 3c. Export the database (Mac)
In the Supabase dashboard: VITROS project → **Connect** → *Session pooler* → copy the
connection string, and have the database password ready.
```bash
cd ~/vitros-export
export SUPABASE_DB_URL='<paste the Session pooler connection string, with the password filled in>'
pg_dump "$SUPABASE_DB_URL" --schema=public --no-owner -Fc -f ~/vitros-export/vitros_public.dump
pg_restore --list ~/vitros-export/vitros_public.dump | grep -c "TABLE DATA"   # prints the number of tables exported
unset SUPABASE_DB_URL
```
`--no-owner` lets the company server own the tables. Permissions (grants) are kept on
purpose: they carry the least-privilege rules from the repo's security migrations.
The base tables (stock, rem_analyzers, audit_log, ...) exist only in this dump, so it
is required.

### 3d. Export Convex (users, settings, email-intake reports, uploaded files) (Mac)
```bash
cd ~/vitros-export/vitros-web-dashboard
npx convex login
npx convex export --prod --include-file-storage --path ~/vitros-export/convex_backup.zip
ls -lh ~/vitros-export/convex_backup.zip
```

### 3e. Copy the sign-in secrets (Mac)
Convex Cloud dashboard → production deployment → **Settings → Environment
Variables**. Save each value into your password manager (never into a file in the
repo): `JWT_PRIVATE_KEY`, `JWKS`, `AUTH_PRIVATE_KEY`, `VITROS_SUPERUSER_PASSWORD_HASH`,
and if used `OPENCODE_ZEN_API_KEY`, `RESEND_*`. Copying these unchanged is what keeps
every existing login working. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` get
**new** values in §4.

### 3f. Copy the exports to the VM (Mac)
```bash
cd ~/vitros-export
export VM='<your user>@<vm hostname>'
ssh "$VM" 'sudo mkdir -p /srv/vitros-export && sudo chown "$USER" /srv/vitros-export'
scp ~/vitros-export/vitros_public.dump ~/vitros-export/convex_backup.zip "$VM":/srv/vitros-export/
ssh "$VM" 'ls -lh /srv/vitros-export'
```

---

## 4. Install the database (self-hosted Supabase) and restore the data (VM)

### 4a. Prepare folders and get the code (VM)
```bash
sudo mkdir -p /srv
sudo chown "$USER" /srv
cd /srv
git clone https://github.com/<QuidelOrtho-org>/vitros-web-dashboard.git   # before the transfer: https://github.com/jmw7629/vitros-web-dashboard.git
git clone --depth 1 https://github.com/supabase/supabase.git /srv/supabase-src
cp -r /srv/supabase-src/docker /srv/vitros-db
cd /srv/vitros-db
cp .env.example .env
```

### 4b. Set the database secrets (VM)
```bash
cd /srv/vitros-db
nano .env
```
In `nano`, replace **every** default secret: `POSTGRES_PASSWORD`, `JWT_SECRET`,
`ANON_KEY`, `SERVICE_ROLE_KEY`, `DASHBOARD_USERNAME`, `DASHBOARD_PASSWORD`,
`SECRET_KEY_BASE`, `VAULT_ENC_KEY` (the comments in the file link to the key
generator for `ANON_KEY`/`SERVICE_ROLE_KEY`). Save with Ctrl+O, Enter, exit with Ctrl+X.
Note `POOLER_TENANT_ID` from the same file; §12 uses it.

### 4c. Start the database (VM)
```bash
cd /srv/vitros-db
docker compose pull
docker compose up -d
docker compose ps          # every service should show "running" or "healthy"
```

### 4d. Restore the exported data (VM)
```bash
cd /srv/vitros-db
docker compose exec -T db pg_restore -U postgres -d postgres --no-owner --clean --if-exists < /srv/vitros-export/vitros_public.dump
docker compose exec -T db psql -U postgres -d postgres -c "select count(*) as stock_rows from public.stock;"
docker compose exec -T db psql -U postgres -d postgres -c "select count(*) as rem_rows from public.rem_analyzers;"
```
Compare both counts with the live app before continuing. `pg_restore` may print
warnings about objects that already exist in a fresh Supabase; errors that stop the
restore must be fixed before continuing.

### 4e. Apply the two migrations the live database does not have yet (VM)
`20261217121500_rem_serial_correction.sql` and
`20261221003000_kit_components_replace.sql` were never applied to the old database.
Both only `create or replace` a function, so running them is safe either way.
```bash
cd /srv/vitros-web-dashboard
for f in supabase/migrations/20261217121500_rem_serial_correction.sql supabase/migrations/20261221003000_kit_components_replace.sql; do
  echo "Applying $f"
  docker compose -f /srv/vitros-db/docker-compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$f"
done
docker compose -f /srv/vitros-db/docker-compose.yml exec -T db psql -U postgres -d postgres -c "select proname from pg_proc where proname in ('correct_rem_serial','replace_kit_components');"
```
The last command must list both function names. For later fixes, apply only the new
migration files a merged change adds, the same way (see §11).

### 4f. Create the Convex database and its login (VM)
```bash
cd /srv/vitros-db
export CONVEX_DB_PASSWORD="$(openssl rand -hex 24)"
echo "Save this Convex database password in the vault: $CONVEX_DB_PASSWORD"
docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "create user convex_user with password '$CONVEX_DB_PASSWORD';"
docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "create database convex_self_hosted owner convex_user;"
```
Keep this terminal open: §5 uses `$CONVEX_DB_PASSWORD`.

New values for later: `SUPABASE_URL=https://<supabase hostname>` (port 8000 behind
nginx, or `http://<vm hostname>:8000` on the internal network) and the
`SERVICE_ROLE_KEY` / `ANON_KEY` you set in `.env`.

---

## 5. Install self-hosted Convex (VM)

Convex stores its data in the `convex_self_hosted` database from §4f. It joins the
Supabase Docker network (`vitros-db_default`) and reaches PostgreSQL by the name `db`.
```bash
cd /srv/vitros-web-dashboard/deploy/self-host
cp convex.env.example convex.env
export INSTANCE_SECRET="$(openssl rand -hex 32)"
sed -i "s|^INSTANCE_SECRET=.*|INSTANCE_SECRET=$INSTANCE_SECRET|" convex.env
sed -i "s|^POSTGRES_URL=.*|POSTGRES_URL=postgresql://convex_user:$CONVEX_DB_PASSWORD@db:5432|" convex.env
sed -i "s|^DO_NOT_REQUIRE_SSL=.*|DO_NOT_REQUIRE_SSL=1|" convex.env
nano convex.env            # set CONVEX_CLOUD_ORIGIN and CONVEX_SITE_ORIGIN to the two HTTPS names from IT
chmod 600 convex.env
docker compose -f docker-compose.convex.yml --env-file convex.env up -d
docker compose -f docker-compose.convex.yml ps
docker compose -f docker-compose.convex.yml exec backend ./generate_admin_key.sh
```
Store the printed **admin key** and `INSTANCE_SECRET` in the company password vault.
The admin key lets someone deploy code: whoever holds it can ship changes (see §10).
`convex.env` holds secrets: it stays on the VM and is ignored by git.

---

## 6. Deploy the app code and restore Convex data (VM)

### 6a. Install Node and the app's packages (VM, once)
```bash
cd ~
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node --version             # must print v22 or newer
cd /srv/vitros-web-dashboard
npm ci
```

### 6b. Point the Convex CLI at the company server (VM)
```bash
cd /srv/vitros-web-dashboard
export CONVEX_SELF_HOSTED_URL='https://vitros-api.<company domain>'
export CONVEX_SELF_HOSTED_ADMIN_KEY='<admin key from §5>'
npx convex deploy --yes
npx convex import --replace-all /srv/vitros-export/convex_backup.zip
```

### 6c. Set the server secrets (VM)
The first line defines a small helper: it asks for the value without showing it,
passes it to Convex, and keeps it out of your shell history. Each following line
prompts once; paste the value and press Enter.
```bash
cd /srv/vitros-web-dashboard
setsecret() { read -rsp "Paste value for $1 and press Enter: " v; echo; printf '%s' "$v" | npx convex env set "$1"; unset v; }
setsecret SUPABASE_URL                     # https://<supabase hostname>
setsecret SUPABASE_SERVICE_ROLE_KEY        # SERVICE_ROLE_KEY from /srv/vitros-db/.env
setsecret JWT_PRIVATE_KEY                  # value saved in §3e
setsecret JWKS                             # value saved in §3e
setsecret AUTH_PRIVATE_KEY                 # value saved in §3e
setsecret VITROS_SUPERUSER_PASSWORD_HASH   # value saved in §3e
setsecret SITE_URL                         # https://vitros.<company domain>
npx convex env list                        # check all seven names are listed
```

---

## 7. Build and serve the web app (VM)

### 7a. Build (VM)
```bash
cd /srv/vitros-web-dashboard
export VITE_CONVEX_URL='https://vitros-api.<company domain>'
export VITE_SUPABASE_URL='https://<supabase hostname>'
export VITE_SUPABASE_ANON_KEY='<ANON_KEY from /srv/vitros-db/.env>'
npm run build
node scripts/pwa-shell-check.mjs dist
sudo mkdir -p /srv/vitros
sudo rm -rf /srv/vitros/dist
sudo cp -r /srv/vitros-web-dashboard/dist /srv/vitros/dist
```
Only browser-public values go into the build: the Convex URL, the Supabase URL and the
anon key. Never the service role key.

### 7b. Install and configure nginx (VM)
```bash
cd /srv/vitros-web-dashboard
sudo apt-get install -y nginx
sudo cp deploy/self-host/nginx-vitros.conf /etc/nginx/sites-available/vitros.conf
sudo nano /etc/nginx/sites-available/vitros.conf   # replace the three example.internal names and the certificate paths from IT
sudo ln -sf /etc/nginx/sites-available/vitros.conf /etc/nginx/sites-enabled/vitros.conf
sudo nginx -t
sudo systemctl reload nginx
```
Keep every `add_header` line when you edit: they are the browser security headers, and
CI checks them (`scripts/browser-response-headers-security-check.mjs`).

### 7c. Check it works (browser)
Open `https://vitros.<company domain>`, sign in, and check: Stock Summary totals,
REM Kanban, a test receive/issue on a test part, and the matching Audit log entry.

### 7d. Retire the interim public site (Mac, after 7c passes)
```bash
cd ~/vitros-export/vitros-web-dashboard
git pull
git rm .github/workflows/pages.yml
git commit -m "Retire the interim GitHub Pages site; the dashboard is served by QuidelOrtho"
git push
```
Then: GitHub → repo → Settings → Pages → **Unpublish site**, and in Cloudflare delete
the `rem` DNS record for `prfktagent.com`.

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

## 11. Updating later (the routine you'll use for fixes) (VM)

After a change is merged into the QuidelOrtho repository:
```bash
cd /srv/vitros-web-dashboard
git pull
npm ci
git diff --name-only HEAD@{1} HEAD -- supabase/migrations     # lists new migration files, if any
```
For each new migration file printed by the last line (oldest first):
```bash
cd /srv/vitros-web-dashboard
export MIGRATION='supabase/migrations/<file name printed above>.sql'
docker compose -f /srv/vitros-db/docker-compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$MIGRATION"
```
Then deploy the backend and the web app:
```bash
cd /srv/vitros-web-dashboard
export CONVEX_SELF_HOSTED_URL='https://vitros-api.<company domain>'
export CONVEX_SELF_HOSTED_ADMIN_KEY='<admin key from the vault>'
npx convex deploy --yes
export VITE_CONVEX_URL='https://vitros-api.<company domain>'
export VITE_SUPABASE_URL='https://<supabase hostname>'
export VITE_SUPABASE_ANON_KEY='<ANON_KEY from /srv/vitros-db/.env>'
npm run build
sudo rm -rf /srv/vitros/dist
sudo cp -r /srv/vitros-web-dashboard/dist /srv/vitros/dist
```
Phones using the installed web app pick up the new version the next time they open it.

**Automatic deploys from GitHub:** GitHub's cloud runners cannot reach a server inside
the company network, so `.github/workflows/convex-deploy.yml` cannot deploy to the VM
from GitHub-hosted runners. Either run this routine after each merge, or ask IT to
register a GitHub self-hosted runner on the VM (free), set the repository secrets
`CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`, and change that workflow to
`runs-on: self-hosted`.

---

## 12. Microsoft SQL Server reporting link (read-only)

The app's data stays in PostgreSQL; SQL Server reads it live through the read-only
`reporting` schema.

### 12a. Create the reporting schema and login (VM, once)
```bash
cd /srv/vitros-web-dashboard
docker compose -f /srv/vitros-db/docker-compose.yml exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < deploy/self-host/sql-server-reporting.sql
docker compose -f /srv/vitros-db/docker-compose.yml exec db psql -U postgres -d postgres -c '\password vitros_reporting'
```
The second command asks for the new password twice; store it in the vault. The script
creates one view per reporting table in schema `reporting` (stock, audit_log, REM
tables, cycle counts, kits) and a login that can only read those views: no base
tables, no writes, read-only sessions, 60-second query limit. Re-run the first command
after a schema change to refresh the views. Compare row counts with the app; a table
that uses `FORCE ROW LEVEL SECURITY` would return only what the owner may see.

### 12b. Open the network path (IT)
Allow the SQL Server host, and only that host, to reach the VM on TCP 5432. Supabase's
connection pooler listens there.

### 12c. Create the linked server (SQL Server host)
1. Install the free **psqlODBC** driver (x64) from the PostgreSQL ODBC download page.
2. Run **ODBC Data Sources (64-bit)** → **System DSN** → **Add** → *PostgreSQL Unicode(x64)*:
   - Data Source: `VITROS`
   - Server: `<vm hostname>`, Port: `5432`, Database: `postgres`
   - User Name: `vitros_reporting.<POOLER_TENANT_ID from /srv/vitros-db/.env>`
   - SSL Mode: `require` if IT enabled TLS on the pooler, otherwise `disable` (internal network only)
   - **Test**, then **Save**.
3. In SQL Server Management Studio, connected to the SQL Server instance, run:
   ```sql
   EXEC sp_addlinkedserver @server = N'VITROS', @srvproduct = N'PostgreSQL',
        @provider = N'MSDASQL', @datasrc = N'VITROS';
   EXEC sp_addlinkedsrvlogin @rmtsrvname = N'VITROS', @useself = 'FALSE',
        @rmtuser = N'vitros_reporting.<POOLER_TENANT_ID>', @rmtpassword = N'<password from 12a>';
   SELECT TOP 10 * FROM OPENQUERY(VITROS, 'select * from reporting.rem_analyzers');
   ```
Power BI and Excel can use the same `VITROS` DSN, or their built-in PostgreSQL connector
with the same server, user and password.
