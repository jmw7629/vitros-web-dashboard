# IT request: host the REM Command Center (VITROS inventory & REM dashboard)

Ready to forward to QuidelOrtho IT. Everything requested is free/open source; no
software licences or cloud subscriptions are needed.

## What it is

An internal web app for VITROS inventory, REM production tracking (Kanban, build plan,
staffing), receiving/DHR scanning and SAP staging. Staff use it in a browser and can
add it to their phone's home screen. It does not post to SAP directly.

## What we need

1. **One Linux VM**
   - Ubuntu Server 24.04 LTS, 4 vCPU, 8 GB RAM, 100 GB disk.
   - Docker Engine and the Docker Compose plugin (free; *not* Docker Desktop).
   - Outbound HTTPS during install only, to pull container images
     (`ghcr.io`, `public.ecr.aws`, `docker.io`) and Node packages (`registry.npmjs.org`).
2. **Three internal DNS names with TLS certificates**, all pointing at the VM:
   - `vitros.<company domain>` (the web app)
   - `vitros-api.<company domain>` (app backend, WebSockets)
   - `vitros-site.<company domain>` (backend HTTP callbacks)
3. **Firewall**
   - 443 open to the plant network and VPN (phones use the VPN off-site).
   - 6791 (backend admin console) and 8000 (database console) restricted to admins.
   - 5432 (PostgreSQL) open only to the SQL Server host if the reporting link in
     item 6 is wanted; otherwise closed.
4. **Nightly backup** of the VM (database and uploaded scans live on it).
5. **Code ownership**: a QuidelOrtho GitHub organization or Azure DevOps project to
   receive the repository, with the original developer as a *Write* collaborator
   (changes reach production only through a reviewed pull request).
6. **Microsoft SQL Server reporting link (optional)**: install the free PostgreSQL
   ODBC driver (psqlODBC) on the SQL Server host and create a linked server to the
   VM. The app exposes a read-only `reporting` schema for this; the login cannot
   write or see anything else. Setup: `docs/SELF_HOSTING_HANDOVER.md` §12.
7. **Optional**: a service mailbox (or Power Automate flow) that forwards scanned
   ISI/DHR form attachments to `https://vitros-site.<company domain>/email/inbound`.
   Needs IT/Quality approval; the app works without it.

## Data and security

- All data stays on the VM: PostgreSQL for inventory, REM and the audit log;
  file storage for uploaded scans. No data leaves the company network.
- Every material change is recorded with who, when and before/after values.
- Secrets (database keys, sign-in keys) live only in the server environment, never
  in the code or the browser.
- Phones need no store app: the site installs from the browser.

## Who does what

- IT: provisions items 1–4, holds the server credentials, runs backups.
- Developer: installs the app on the VM with IT (about half a day, following
  `docs/SELF_HOSTING_HANDOVER.md`), migrates the current data, then hands over.
- Updates afterwards: reviewed pull request → IT (or a named deploy account) runs
  the update routine in §11 of the handover guide.
