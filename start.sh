#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "🚀 Starting VSF MLflow..."
echo "   Backend API : http://localhost:8000"
echo "   Frontend UI : http://localhost:5173"

(
  cd "$ROOT_DIR/backend"
  exec .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
) &
BACK_PID=$!

(
  cd "$ROOT_DIR/frontend"
  exec npm run dev -- --host 0.0.0.0 --port 5173
) &
FRONT_PID=$!

trap 'kill $BACK_PID $FRONT_PID 2>/dev/null || true' EXIT INT TERM
wait
