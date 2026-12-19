// 密码登录：只输密码。密码存 Worker secret LOGIN_PASSWORD（控制台 Secret 类型设置）。
// 校验：SHA-256 后常量时间比较；会话：HMAC 签名 cookie（HttpOnly/Secure/SameSite=Lax，30 天）。
import type { Context, Next } from "hono";
import type { Env } from "./types";
import { esc } from "./types";

const SESSION_COOKIE = "qb_session";
const SESSION_DAYS = 30;
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function sha256hex(str: string) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(str)));
}
function ctEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function passwordHash(env: Env): Promise<string | null> {
  return env.LOGIN_PASSWORD ? sha256hex(String(env.LOGIN_PASSWORD)) : null;
}
async function sign(env: Env, exp: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode((await passwordHash(env))!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode("qb-session:" + exp)));
}

export async function isAuthed(env: Env, req: Request): Promise<boolean> {
  if (!(await passwordHash(env))) return false;
  const m = (req.headers.get("cookie") || "").match(new RegExp(SESSION_COOKIE + "=([^;]+)"));
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split(".");
  if (!exp || !sig || +exp < Date.now()) return false;
  return ctEqual(sig, await sign(env, exp));
}

/** 保护 /api/* 与 /preview/*：未登录 API 返回 401，页面跳登录页。 */
export async function requireAuth(c: Context<{ Bindings: Env }>, next: Next) {
  if (await isAuthed(c.env, c.req.raw)) return next();
  if (new URL(c.req.url).pathname.startsWith("/api/")) return c.json({ error: "未登录" }, 401);
  return c.redirect("/login", 302);
}

function loginPage(msg: string, configured: boolean) {
  return new Response(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>语文题库 · 登录</title>
<style>body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#eef1f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;color:#1c2b2a}
.box{background:#fff;border:1px solid #d8dedb;border-radius:6px;padding:32px 28px;width:min(340px,90vw);box-shadow:0 1px 2px rgba(28,43,42,.06)}
.mark{font-family:"Songti SC","STSong","SimSun",serif;font-size:13px;letter-spacing:.35em;color:#2f6f6a;margin:0 0 6px}
h1{font-family:"Songti SC","STSong","SimSun",serif;font-size:24px;margin:0 0 20px;font-weight:600}
input{width:100%;padding:11px 12px;border:1px solid #c3ccc9;border-radius:4px;font-size:15px;box-sizing:border-box}
input:focus{outline:2px solid #2f6f6a;outline-offset:1px;border-color:#2f6f6a}
button{width:100%;margin-top:14px;padding:11px;background:#1f3a3d;color:#fff;border:0;border-radius:4px;font-size:15px;cursor:pointer}
button:hover{background:#2f6f6a}
.err{color:#b3402a;font-size:14px;margin:0 0 12px;line-height:1.6}</style></head>
<body><form class="box" method="POST" action="/login">
<p class="mark">语文题库</p><h1>请登录</h1>
${msg ? `<p class="err">${esc(msg)}</p>` : ""}
${
  configured
    ? '<input type="password" name="password" placeholder="请输入密码" autofocus autocomplete="current-password"><button>登录</button>'
    : '<p class="err">尚未配置登录密码：请在 Cloudflare 控制台为本 Worker 设置 secret LOGIN_PASSWORD 后再登录。</p>'
}
</form></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

export async function handleLogin(c: Context<{ Bindings: Env }>) {
  const hash = await passwordHash(c.env);
  if (c.req.method === "GET") return loginPage("", !!hash);
  if (!hash) return loginPage("尚未配置登录密码（secret LOGIN_PASSWORD 未设置）。", false);
  const form = await c.req.raw.formData().catch(() => null);
  const pw = form ? String(form.get("password") || "") : "";
  if (!ctEqual(await sha256hex(pw), hash)) return loginPage("密码不对，请重试。", true);
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  const token = exp + "." + (await sign(c.env, exp));
  return new Response(null, {
    status: 302,
    headers: {
      location: "/",
      "set-cookie": `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`,
    },
  });
}

export function handleLogout() {
  return new Response(null, {
    status: 302,
    headers: {
      location: "/login",
      "set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    },
  });
}
