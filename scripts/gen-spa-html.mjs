// 用最新构建的 index.html 重新生成 app/src/worker/spa-html.ts
// SPA 路由由 Worker 内嵌返回 HTML，资产哈希必须与构建产物一致。
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [
  join(root, "app/.cloudflare/output/v1/workers/default/assets/index.html"),
  join(root, "app/dist/client/index.html"),
  join(root, "app/dist/index.html"),
];
const src = candidates.find((p) => existsSync(p));
if (!src) { console.error("找不到构建产物 index.html，请先在 app/ 运行 vite build"); process.exit(1); }
const html = readFileSync(src, "utf8");
const out = `// SPA 首页内嵌副本，由 scripts/gen-spa-html.mjs 从构建产物 index.html 生成，请勿手改。\n// 无扩展名 SPA 路由由 Worker 直接返回本内嵌 HTML，绕过 assets 映射。\nexport const SPA_HTML = ${JSON.stringify(html)};\n`;
writeFileSync(join(root, "app/src/worker/spa-html.ts"), out);
console.log("spa-html.ts 已按", src, "重新生成");
