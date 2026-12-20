// 站长语文题库 Worker（Hono）：选题组卷 + 试卷预览 + 题目管理（手动纠错）。
// 批量录题由 Muse 对话完成，网页不做自动录题；Muse 经 API Key 调 /api/*（见 apikeys.ts）。
import { Hono } from "hono";
import type { AppEnv, Env } from "./types";
import { handleLogin, handleLogout, isAuthed, requireAuth } from "./auth";
import { meta, listQuestions, getQuestion, getAttachment } from "./questions";
import { getBasket, setBasket } from "./basket";
import { savePaper, listPapers, getPaper, deletePaper, updatePaper, addPaperItems, removePaperItem } from "./papers";
import { createQuestion, updateQuestion, deleteQuestion, batchPublish, listRecycle, restoreQuestion, restoreGroup } from "./manage";
import { previewPaper } from "./preview";
import { createBackup, backupStatus } from "./backup";
import { createKnowledge, createTag } from "./vocab";
import { createGroup, updateGroup, deleteGroup, removeGroupItem } from "./groups";
import { apiDocs, createApiKey, listApiKeys, revokeApiKey, whoami } from "./apikeys";
import { assignSection, assignTags, createCatalogNode, createMaterial, getMaterial, importPaper, recordPaperUsage, updateCatalogNode, updateMaterial, uploadAttachment } from "./ingest";
import { createPublicLink, getGroupSource, getPublicSource, getQuestionSource, getSourceFile, revokePublicLink, uploadSourceFile, uploadSourcePreview } from "./sourcefiles";
import { getProfile, putProfile } from "./profile";
import { SPA_HTML } from "./spa-html";
import { scheduledCleanup } from "./cleanup";

const app = new Hono<AppEnv>();

app.onError((err, c) => c.json({ error: String((err as Error).message || err) }, 500));

// 原文公开链接（免登录，token 即凭证；生成/撤销只允许网页登录，见 sourcefiles.ts）
app.get("/public/source/:token", getPublicSource);

// 登录 / 退出（不需鉴权）
app.get("/login", handleLogin);
app.post("/login", handleLogin);
app.get("/logout", handleLogout);

// 受保护接口
app.use("/api/*", requireAuth);
app.use("/preview/*", requireAuth);

app.get("/api/whoami", whoami);
app.get("/api/docs", apiDocs);
app.get("/api/api-keys", listApiKeys);
app.post("/api/api-keys", createApiKey);
app.post("/api/api-keys/:id/revoke", revokeApiKey);
app.get("/api/meta", meta);
app.get("/api/profile", getProfile);
app.put("/api/profile", putProfile);
app.get("/api/questions", listQuestions);
app.post("/api/questions", createQuestion);
app.post("/api/questions/batch-publish", batchPublish);
app.get("/api/questions/:id", getQuestion);
app.put("/api/questions/:id", updateQuestion);
app.delete("/api/questions/:id", deleteQuestion);
app.get("/api/recycle", listRecycle);
app.post("/api/questions/:id/restore", restoreQuestion);
app.post("/api/groups/:id/restore", restoreGroup);
app.post("/api/groups", createGroup);
app.put("/api/groups/:id", updateGroup);
app.delete("/api/groups/:id", deleteGroup);
app.delete("/api/groups/:id/items/:questionId", removeGroupItem);
app.get("/api/attachments/:id", getAttachment);
app.post("/api/attachments", uploadAttachment);
app.post("/api/source-files", uploadSourceFile);
app.put("/api/source-files/:id/preview", uploadSourcePreview);
app.get("/api/source-files/:id/file", getSourceFile);
app.post("/api/source-files/:id/public-link", createPublicLink);
app.delete("/api/source-files/:id/public-link", revokePublicLink);
app.get("/api/questions/:id/source", getQuestionSource);
app.get("/api/groups/:id/source", getGroupSource);
app.post("/api/materials", createMaterial);
app.get("/api/materials/:id", getMaterial);
app.put("/api/materials/:id", updateMaterial);
app.post("/api/catalog", createCatalogNode);
app.put("/api/catalog/:id", updateCatalogNode);
app.post("/api/import", importPaper);
app.post("/api/questions/section", assignSection);
app.post("/api/questions/tags", assignTags);
app.post("/api/papers/:id/usage", recordPaperUsage);
app.get("/api/basket", getBasket);
app.post("/api/basket", setBasket);
app.get("/api/papers", listPapers);
app.post("/api/papers", savePaper);
app.get("/api/papers/:id", getPaper);
app.put("/api/papers/:id", updatePaper);
app.delete("/api/papers/:id", deletePaper);
app.post("/api/papers/:id/items", addPaperItems);
app.delete("/api/papers/:id/items/:itemId", removePaperItem);
app.post("/api/knowledge", createKnowledge);
app.post("/api/tags", createTag);
app.get("/api/backup", backupStatus);
app.post("/api/backup", createBackup);
app.get("/preview/:id", previewPaper);

const ASSET_CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

/**
 * 静态资源兜底：明确首页与前端资源的 Content-Type，并去掉附件下载头。
 * 避免个别浏览器把 SPA 首页或 JS/CSS 当文件下载、弹出保存文件框。
 */
function normalizeAssetResponse(req: Request, res: Response): Response {
  const headers = new Headers(res.headers);
  headers.delete("content-disposition");
  const pathname = new URL(req.url).pathname.toLowerCase();
  const ext = Object.keys(ASSET_CONTENT_TYPES).find((suffix) => pathname.endsWith(suffix));
  if (ext) {
    headers.set("content-type", ASSET_CONTENT_TYPES[ext]);
  } else if (!pathname.split("/").pop()?.includes(".")) {
    // 无扩展名一律是 SPA 路由（API 路由在前，不会走到这里）：无论 Assets 返回
    // text/plain、application/octet-stream 还是缺失类型，都强制 HTML，
    // 否则浏览器会把 index.html 源码当纯文本显示、标题乱码。
    headers.set("content-type", ASSET_CONTENT_TYPES[".html"]);
  }
  if ((headers.get("content-type") || "").includes("text/html")) {
    headers.set("cache-control", "no-store");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// 前端 SPA：未登录先跳登录页，登录后交给静态资源
app.all("*", async (c) => {
  if (!(await isAuthed(c.env, c.req.raw))) return c.redirect("/login", 302);
  const pathname = new URL(c.req.url).pathname;
  if (!pathname.split("/").pop()?.includes(".")) {
    // SPA 路由直接返回内嵌 index.html，不走 ASSETS.fetch：
    // assets 映射损坏时根路径曾返回乱码且同名重部署无效（2026-12-18）。
    return new Response(SPA_HTML, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return normalizeAssetResponse(c.req.raw, await c.env.ASSETS.fetch(c.req.raw));
});

export default {
  fetch: app.fetch,
  // 每月 1 日清理回收站中删除超过 7 天的数据（站长 2026-12-18 定）
  scheduled: async (_event: ScheduledEvent, env: Env, ctx: ExecutionContext) => {
    ctx.waitUntil(scheduledCleanup(env));
  },
};
