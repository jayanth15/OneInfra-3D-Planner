#!/usr/bin/env python3
"""Push local OneInfra projects into a running OneInfra deployment.

Usage:
  ONEINFRA_DEPLOY_URL=https://... ONEINFRA_ADMIN_EMAIL=... ONEINFRA_ADMIN_PASSWORD=... \
    python scripts/push_to_deployment.py --db backend/data/oneinfra.db

Uses only the public HTTP API and a normal admin session. Existing projects
with the same slug are updated in place; new projects are created. No local
paths or SQLite files are uploaded.
"""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import os
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", default="backend/data/oneinfra.db")
    parser.add_argument("--url", default=os.getenv("ONEINFRA_DEPLOY_URL", "").rstrip("/"))
    parser.add_argument("--slug", action="append", help="Only push this slug (repeatable)")
    parser.add_argument("--draft", action="store_true", help="Keep everything as drafts on the destination")
    args = parser.parse_args()
    if not args.url:
        parser.error("Set ONEINFRA_DEPLOY_URL or pass --url")

    jar = http.cookiejar.CookieJar()
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    def call(method: str, path: str, body: object | None = None) -> tuple[int, object]:
        req = urllib.request.Request(
            args.url + path,
            data=json.dumps(body).encode() if body is not None else None,
            method=method,
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        try:
            with client.open(req, timeout=60) as response:
                raw = response.read()
                return response.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode(errors="replace")[:400]

    status, result = call("POST", "/api/auth/login", {
        "email": os.getenv("ONEINFRA_ADMIN_EMAIL", ""),
        "password": os.getenv("ONEINFRA_ADMIN_PASSWORD", ""),
    })
    if status != 200 or not isinstance(result, dict) or not result.get("authenticated"):
        print(f"Deployment sign-in failed ({status}).", file=sys.stderr)
        return 1

    database = Path(args.db)
    if not database.exists():
        print(f"SQLite database not found: {database}", file=sys.stderr)
        return 1
    connection = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    rows = connection.execute(
        "SELECT slug,title,subtitle,description,location,status,bhk_label,plan_data "
        "FROM projects ORDER BY id"
    ).fetchall()
    connection.close()
    selected = 0
    for row in rows:
        slug = row["slug"]
        if args.slug and slug not in args.slug:
            continue
        payload = {
            "title": row["title"],
            "slug": slug,
            "subtitle": row["subtitle"] or "",
            "description": row["description"] or "",
            "location": row["location"] or "",
            "status": "draft" if args.draft else row["status"],
            "bhk_label": row["bhk_label"] or "3 BHK",
            "plan_data": json.loads(row["plan_data"]),
        }
        quoted = urllib.parse.quote(slug, safe="")
        exists, _ = call("GET", f"/api/projects/{quoted}")
        if exists == 200:
            status, result = call("PUT", f"/api/projects/{quoted}", payload)
            action = "updated"
        elif exists == 404:
            status, result = call("POST", "/api/projects", payload)
            action = "created"
        else:
            print(f"{slug}: could not check destination ({exists})", file=sys.stderr)
            return 1
        if status not in (200, 201):
            print(f"{slug}: push failed ({status}) {result}", file=sys.stderr)
            return 1
        saved = result if isinstance(result, dict) else {}
        errors = (saved.get("validation") or {}).get("error_count", "?")
        print(f"{slug}: {action} ({saved.get('status', '?')}, {errors} validation errors)")
        selected += 1
    if not selected:
        print("No matching projects found.")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
