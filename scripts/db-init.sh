#!/usr/bin/env bash
# 对远程 D1 按序执行 migrations（幂等性由各迁移自身保证，重复执行前请先备份）
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_NAME="${DB_NAME:-chinese-question-bank}"
cd "$ROOT/app"
for f in "$ROOT"/migrations/*.sql; do
  echo "==> $f"
  npx wrangler d1 execute "$DB_NAME" --remote --file "$f"
done
