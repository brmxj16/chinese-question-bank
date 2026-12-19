#!/usr/bin/env bash
# 语文题库一键部署脚本
#
# 做什么：建 D1 + R2（已存在则复用）→ 回填 app/wrangler.jsonc 的 database_id
#         → 按序执行 migrations/（已执行的跳过）→ 导入 seed/catalog.sql（幂等）
#         → 提示设置 LOGIN_PASSWORD（Secret）→ 构建并部署 Worker。
#
# 幂等与谨慎：
#   - 同名 D1/R2 已存在时直接复用，不重复创建、不删除任何资源。
#   - wrangler.jsonc 里 database_id 已回填（非占位符）时不覆盖；与查到的 id 不一致时停下报错。
#   - 迁移前查 schema_migrations，已记录的版本跳过；查不到表时才从头执行。
#   - LOGIN_PASSWORD：脚本不接收、不回显、不保存密码值。已设置过就跳过；
#     未设置时在部署后用 `wrangler secret put` 交互输入（输入不回显）。
#     绝不覆盖/删除已有 secret。
#   - 每一步远程写入前都有确认（--yes 可跳过确认，适合自己已核对过的重跑）。
#
# 用法：
#   bash scripts/setup.sh [--yes] [--skip-deploy] [--skip-secret]
# 环境变量（可选，改名时用）：
#   DB_NAME=chinese-question-bank        D1 数据库名
#   BUCKET_NAME=chinese-question-bank    R2 存储桶名
# 前置：Node.js 18+、已 `npx wrangler login` 登录自己的 Cloudflare 账号、
#       R2 已在 Cloudflare 控制台开通（可能需绑卡，免费额度内通常足够）。

set -euo pipefail

DB_NAME="${DB_NAME:-chinese-question-bank}"
BUCKET_NAME="${BUCKET_NAME:-chinese-question-bank}"
ASSUME_YES=0
SKIP_DEPLOY=0
SKIP_SECRET=0
for arg in "$@"; do
  case "$arg" in
    --yes|-y) ASSUME_YES=1 ;;
    --skip-deploy) SKIP_DEPLOY=1 ;;
    --skip-secret) SKIP_SECRET=1 ;;
    -h|--help) sed -n '2,30p' "$0"; exit 0 ;;
    *) echo "未知参数：$arg（--yes / --skip-deploy / --skip-secret）" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/app"
WRANGLER_JSONC="$APP_DIR/wrangler.jsonc"
CF_CONFIG="$APP_DIR/cloudflare.config.ts"

say()  { printf '\n==> %s\n' "$*"; }
warn() { printf '⚠️  %s\n' "$*" >&2; }
die()  { printf '❌ %s\n' "$*" >&2; exit 1; }

confirm() {
  # confirm "问题" —— --yes 或非交互终端时不阻塞；非交互且未 --yes 时拒绝远程写入
  if [ "$ASSUME_YES" = 1 ]; then return 0; fi
  if [ ! -t 0 ]; then
    die "非交互环境且未加 --yes，为安全起见停止。核对无误后加 --yes 重跑（脚本幂等，可续跑）。"
  fi
  local ans
  read -r -p "$1 [y/N] " ans
  case "$ans" in y|Y|yes|YES) return 0 ;; *) die "已取消。脚本幂等，之后可随时重跑续上。" ;; esac
}

# ---------- 0. 前置检查 ----------
[ -d "$APP_DIR" ] || die "找不到 app/ 目录，请在仓库根目录运行本脚本。"
[ -f "$WRANGLER_JSONC" ] || die "找不到 app/wrangler.jsonc。"
command -v node >/dev/null 2>&1 || die "需要 Node.js 18+，请先安装：https://nodejs.org"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || die "Node.js 版本过低（当前 $(node -v)），需要 18+。"

cd "$APP_DIR"
if [ ! -d node_modules ]; then
  say "安装依赖（app/ 内 npm install）"
  npm install
fi
WRANGLER=(npx --no-install wrangler)
"${WRANGLER[@]}" --version >/dev/null 2>&1 || die "wrangler 不可用，请先在 app/ 执行 npm install。"

say "检查 Cloudflare 登录状态"
if ! "${WRANGLER[@]}" whoami >/dev/null 2>&1; then
  die "尚未登录 Cloudflare。请先运行：cd app && npx wrangler login（用自己的账号），再重跑本脚本。"
fi
"${WRANGLER[@]}" whoami 2>/dev/null | grep -E 'email|Account' || true

cat <<EOF

将要操作（均在你自己的 Cloudflare 账号内，可重跑、幂等）：
  D1 数据库：$DB_NAME（已存在则复用）
  R2 存储桶：$BUCKET_NAME（已存在则复用）
  配置回填：app/wrangler.jsonc 的 __D1_DATABASE_ID__ 占位符
  数据库迁移：migrations/*.sql（已执行的跳过）+ seed/catalog.sql（幂等）
  登录密码：LOGIN_PASSWORD 必须设为 Secret 类型（见下方警告，脚本不碰已有 secret）
  部署 Worker：$([ "$SKIP_DEPLOY" = 1 ] && echo "跳过（--skip-deploy）" || echo "构建并 wrangler deploy")
EOF
confirm "确认继续？"

# ---------- 1. D1：查或建 ----------
say "D1 数据库：$DB_NAME"
DB_ID="$("${WRANGLER[@]}" d1 list --json 2>/dev/null | node -e '
  let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
    try{const a=JSON.parse(s);const hit=(Array.isArray(a)?a:[]).find(x=>x.name===process.argv[1]);
    if(hit)process.stdout.write(hit.uuid||hit.id||"");}catch(e){}
  });' "$DB_NAME")"
if [ -n "$DB_ID" ]; then
  echo "已存在，复用（database_id 已查到，不重复创建）。"
else
  confirm "未找到同名 D1，创建 $DB_NAME？"
  CREATE_OUT="$("${WRANGLER[@]}" d1 create "$DB_NAME")"
  echo "$CREATE_OUT"
  DB_ID="$(printf '%s' "$CREATE_OUT" | grep -oE '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}' | head -n1 || true)"
  [ -n "$DB_ID" ] || die "D1 已创建但没解析到 database_id，请到控制台核对后手动回填 wrangler.jsonc 再重跑。"
fi

# ---------- 2. R2：查或建 ----------
say "R2 存储桶：$BUCKET_NAME"
if "${WRANGLER[@]}" r2 bucket list 2>/dev/null | grep -qw "$BUCKET_NAME"; then
  echo "已存在，复用。"
else
  confirm "未找到同名 R2 桶，创建 $BUCKET_NAME？"
  if ! "${WRANGLER[@]}" r2 bucket create "$BUCKET_NAME"; then
    cat >&2 <<'EOF'
❌ R2 桶创建失败。最常见原因：账号尚未开通 R2。
   请到 Cloudflare 控制台 → R2 → 开通（可能需要绑定支付方式，免费额度内通常不收费），
   开通后重跑本脚本即可（已完成的步骤会自动跳过）。
EOF
    exit 1
  fi
fi

# ---------- 3. 回填 wrangler.jsonc ----------
say "回填 app/wrangler.jsonc"
if grep -q '__D1_DATABASE_ID__' "$WRANGLER_JSONC"; then
  # 只替换占位符，不动其他配置；database_id 是你自己的资源标识，不要提交回公开仓库
  node -e '
    const fs=require("fs");const p=process.argv[1];
    for (const f of [p, process.argv[3]]) { if (f && fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f,"utf8").split("__D1_DATABASE_ID__").join(process.argv[2])); }
  ' "$WRANGLER_JSONC" "$DB_ID" "$CF_CONFIG"
  echo "已回填 database_id。"
elif grep -q "$DB_ID" "$WRANGLER_JSONC"; then
  echo "database_id 已回填且一致，跳过。"
else
  die "wrangler.jsonc 里已有另一个 database_id，与 $DB_NAME 查到的不一致。为防误连别人的库已停止：请核对配置（改名部署请用 DB_NAME/BUCKET_NAME 环境变量）后重跑。"
fi
# bucket 名核对（只提醒不自动改，避免误改多环境配置）
grep -q "\"$BUCKET_NAME\"" "$WRANGLER_JSONC" || \
  warn "wrangler.jsonc 里没找到 bucket 名 $BUCKET_NAME，请核对 r2_buckets 配置后再部署。"

# ---------- 4. 迁移 + 种子 ----------
say "执行数据库迁移（远程 D1：$DB_NAME）"
APPLIED="$("${WRANGLER[@]}" d1 execute "$DB_NAME" --remote --json \
  --command "SELECT version FROM schema_migrations ORDER BY version" 2>/dev/null \
  | node -e '
    let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{
      try{const a=JSON.parse(s);const rows=(a&&a[0]&&a[0].results)||[];
      process.stdout.write(rows.map(r=>r.version).join(" "));}catch(e){}
    });' || true)"
[ -n "$APPLIED" ] && echo "已执行的迁移版本：$APPLIED（将跳过）"

shopt -s nullglob
MIGRATIONS=("$ROOT"/migrations/*.sql)
[ "${#MIGRATIONS[@]}" -gt 0 ] || die "migrations/ 下没有 .sql 文件，仓库不完整。"
for f in "${MIGRATIONS[@]}"; do
  base="$(basename "$f")"
  ver="$(printf '%s' "$base" | grep -oE '^[0-9]+' | sed 's/^0*//' || true)"
  if [ -n "$ver" ] && printf ' %s ' "$APPLIED" | grep -qw "$ver"; then
    echo "跳过已执行迁移：$base"
    continue
  fi
  confirm "执行迁移 $base 到远程 D1 $DB_NAME？"
  "${WRANGLER[@]}" d1 execute "$DB_NAME" --remote --file "$f"
  echo "已执行：$base"
done

if [ -f "$ROOT/seed/catalog.sql" ]; then
  say "导入教材目录种子 seed/catalog.sql（幂等，重复导入不产生重复节点）"
  confirm "导入目录种子到远程 D1 $DB_NAME？"
  "${WRANGLER[@]}" d1 execute "$DB_NAME" --remote --file "$ROOT/seed/catalog.sql"
else
  warn "未找到 seed/catalog.sql，跳过目录种子（教材目录需按 Skill 协议另行补充）。"
fi

# ---------- 5. LOGIN_PASSWORD 提示（部署前提醒，部署后交互设置） ----------
cat <<'EOF'

========================================================================
⚠️  登录密码 LOGIN_PASSWORD 必须设置为 Secret（secret_text）类型！
    在 Cloudflare 控制台里添加时选「Secret / 加密」，不要选普通「变量」——
    普通变量会被每次部署覆盖，密码会反复消失、登录不上。
    密码值只由你本人设置：不要写进仓库、不要发到聊天里。
    已经设置过 Secret 的，不要重复设置（脚本也不会覆盖它）。
========================================================================
EOF
SECRET_ALREADY=0
if [ "$SKIP_SECRET" = 1 ]; then
  echo "已按 --skip-secret 跳过密码设置提示流程。"
elif [ "$ASSUME_YES" = 1 ] || [ ! -t 0 ]; then
  warn "非交互/--yes 模式：不自动设置密码。部署后请自行运行：cd app && npx wrangler secret put LOGIN_PASSWORD"
  SECRET_ALREADY=1
else
  read -r -p "你是否已经把 LOGIN_PASSWORD 设置为 Secret 类型？[y/N] " ans
  case "$ans" in y|Y|yes|YES) SECRET_ALREADY=1; echo "好的，跳过，不碰已有 secret。" ;; *) SECRET_ALREADY=0 ;; esac
fi

# ---------- 6. 构建并部署 ----------
if [ "$SKIP_DEPLOY" = 1 ]; then
  say "已按 --skip-deploy 跳过部署。手动部署：cd app && npm run build && npx wrangler deploy"
else
  say "构建并部署 Worker"
  confirm "构建并部署到你的 Cloudflare 账号？（首次部署可能提示注册 workers.dev 子域）"
  if node -e 'process.exit(require("./package.json").scripts?.build?0:1)' 2>/dev/null; then
    npm run build
  fi
  "${WRANGLER[@]}" deploy
fi

# ---------- 7. 未设密码时交互设置（部署后 secret put 才有 Worker 可挂） ----------
if [ "$SKIP_SECRET" = 0 ] && [ "$SECRET_ALREADY" = 0 ] && [ "$SKIP_DEPLOY" = 0 ]; then
  say "设置登录密码（交互输入，不回显；类型自动为 Secret）"
  echo "接下来 wrangler 会提示输入密码值，输入时屏幕不显示字符，输完回车即可。"
  confirm "现在设置 LOGIN_PASSWORD？"
  "${WRANGLER[@]}" secret put LOGIN_PASSWORD
fi

say "完成 ✅"
cat <<EOF
下一步：
  1. 打开部署输出里的站点地址（形如 https://<worker名>.<你的子域>.workers.dev），
     应跳转到 /login；输入你刚设置的密码登录确认。
  2. 确认教材目录已导入（语文一至六年级上下册），题库为空属正常——
     把试卷 PDF/Word/图片发给 Muse，按 Skill 协议录题（新题默认未发布，发布后可选题）；
     也可以在网页「题目管理」手动增删。
  3. app/wrangler.jsonc 已回填你自己的 database_id，不要把这份配置提交回公开仓库。
EOF
