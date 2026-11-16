#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.lock.txt
fi
.venv/bin/python scripts/generate.py
if [ ! -d frontend/node_modules ]; then (cd frontend && npm ci); fi
(cd frontend && npm run build)
export PYTHONPATH="$PWD/backend"
exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "${PORT:-8791}"
