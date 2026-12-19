#!/usr/bin/env bash
# 导入教材目录种子（幂等）；加 --samples 同时导入 20 道样例题
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_NAME="${DB_NAME:-chinese-question-bank}"
cd "$ROOT/app"
npx wrangler d1 execute "$DB_NAME" --remote --file "$ROOT/seed/catalog.sql"
if [ "${1:-}" = "--samples" ]; then
  npx wrangler d1 execute "$DB_NAME" --remote --file "$ROOT/seed/sample-questions.sql"
fi
