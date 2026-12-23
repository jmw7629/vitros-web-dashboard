# server/ — The Whiteboard on a Windows box, self-healing

One line in PowerShell as the dashboard user (no admin, no Node, no Docker):

    irm https://raw.githubusercontent.com/jmw7629/vitros-web-dashboard/server-install/server/Install-VitrosDashboard.ps1 | iex

What it does, with auto-fixes: preflight (TLS, system proxy with Windows creds, github + Convex reachability) → downloads the current
`gh-pages` build + these scripts → secret-scan → atomic swap into `%LOCALAPPDATA%\VITROS` → picks a free port (4173 → 4174 → …) →
logon Scheduled Task (falls back to a Startup-folder shortcut if tasks are blocked) → desktop shortcut → self-test (index, SPA deep
link, manifest) → opens the dashboard → opens a pre-filled GitHub issue (label `server-install`) with the step-by-step report.

Re-run the same line to update or repair. `Uninstall-VitrosDashboard.ps1` in `%LOCALAPPDATA%\VITROS` removes everything.
The report contains OS/PowerShell versions, step results and error text only — no hostnames, users, keys or paths outside the install.
