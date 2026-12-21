#!/usr/bin/env python3
"""Hardened entrypoint for the independent VITROS verifier.

The base verifier already requires exact-head GitHub Actions CI. This wrapper adds
an equally exact gate on the Completion Regression workflow (production build plus
the browser acceptance suite) before OpenCode is allowed to produce a PASS verdict.
It replaces the former Vercel-preview gate: the web app is now a static build served
from GitHub Pages or a self-hosted server, so there is no third-party preview to
query. It intentionally uses only GitHub metadata; no deployment token or
production credential is exposed to the verifier model.
"""
from __future__ import annotations

import json
from typing import Any

import verifier_runner as vr

_ORIGINAL_CI_EVIDENCE = vr.exact_ci_evidence
REGRESSION_WORKFLOW = "Completion Regression"


def _latest_regression_run(payload: dict[str, Any], target_sha: str) -> dict[str, Any] | None:
    runs = [
        item
        for item in (payload.get("workflow_runs") or [])
        if str(item.get("head_sha") or "").lower() == target_sha
        and str(item.get("name") or "").strip() == REGRESSION_WORKFLOW
    ]
    if not runs:
        return None
    return max(runs, key=lambda item: int(item.get("run_number") or 0))


def exact_ci_and_regression_evidence(repo: str, target_sha: str) -> str:
    ci_evidence = _ORIGINAL_CI_EVIDENCE(repo, target_sha)
    proc = vr.run(
        [
            "gh",
            "api",
            "--method",
            "GET",
            f"repos/{repo}/actions/runs?head_sha={target_sha}&per_page=50",
        ]
    )
    try:
        payload = json.loads(proc.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise vr.BridgeError("Exact-head GitHub workflow-run evidence is unreadable.") from exc

    run = _latest_regression_run(payload, target_sha)
    if not run:
        raise vr.BridgeError(f"Exact-head {REGRESSION_WORKFLOW} run is missing for {target_sha}.")

    status = str(run.get("status") or "unknown").strip().lower()
    conclusion = str(run.get("conclusion") or "pending").strip().lower()
    if status != "completed" or conclusion != "success":
        raise vr.BridgeError(
            f"Exact-head {REGRESSION_WORKFLOW} is not green for {target_sha}: {status}/{conclusion}."
        )

    html_url = str(run.get("html_url") or "").strip()
    if not html_url.startswith(f"https://github.com/{repo}/actions/runs/"):
        raise vr.BridgeError(
            f"Exact-head {REGRESSION_WORKFLOW} success for {target_sha} has no trusted GitHub evidence URL."
        )

    return f"{ci_evidence}; {REGRESSION_WORKFLOW}"


def main() -> int:
    # execute_task resolves exact_ci_evidence dynamically from verifier_runner, so
    # patch only this metadata gate and leave the verifier isolation machinery intact.
    vr.exact_ci_evidence = exact_ci_and_regression_evidence
    return vr.main()


if __name__ == "__main__":
    raise SystemExit(main())
