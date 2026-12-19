import type { Context } from "hono";
import type { AppEnv, Env } from "./types";
import { esc } from "./types";
import { QTYPE_LABELS } from "../shared/qtype";

type Ctx = Context<AppEnv>;

/** GET /preview/:id?version=student|teacher 试卷预览（可打印） */
export async function previewPaper(c: Ctx) {
  const id = +c.req.param("id")!;
  const version = new URL(c.req.url).searchParams.get("version") || "student";
  const paper = await c.env.DB.prepare("SELECT * FROM papers WHERE id=?").bind(id).first<any>();
  if (!paper) return new Response("试卷不存在", { status: 404 });
  const items = (
    await c.env.DB.prepare("SELECT * FROM paper_items WHERE paper_id=? ORDER BY sort_order").bind(id).all()
  ).results.map((i: any) => ({ ...i, snapshot: JSON.parse(i.snapshot_json || "{}") }));
  const sections = (
    await c.env.DB.prepare("SELECT * FROM paper_sections WHERE paper_id=? ORDER BY sort_order").bind(id).all()
  ).results as any[];
  return new Response(previewHtml(paper, items, sections, version), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/** 富文本换行归一化：<br> 旁裸 \n 与 pre-line 叠加多出空白行，渲染前去重（与前端 material.tsx 同口径） */
function rich(html?: string | null): string {
  return (html || "")
    .replace(/<br\s*\/?>\s*\n+/gi, "<br>")
    .replace(/\n+\s*(<br\s*\/?>)/gi, "$1")
    .replace(/(<\/(?:p|div|li)>)\s*\n+\s*(<(?:p|div|li)[\s>])/gi, "$1$2");
}

function previewHtml(paper: any, items: any[], sections: any[], version: string) {
  const teacher = version === "teacher";
  const bySection = new Map<any, any[]>();
  for (const it of items) {
    const key = it.section_id || it.section || "题目";
    if (!bySection.has(key)) bySection.set(key, []);
    bySection.get(key)!.push(it);
  }
  const secTitle = (key: any) => { const t = sections.find((s) => s.id === key)?.title || (typeof key === "string" ? key : "题目"); return QTYPE_LABELS[t] || t; };
  const attImgs = (atts: any[] | undefined) => (atts || [])
    .filter((a) => String(a.mime_type || "").startsWith("image/"))
    .map((a) => `<p class="att"><img src="/api/attachments/${a.id}" alt="${esc(a.file_name || "题图")}"></p>`).join("");
  let n = 0;
  let body = "";
  const seenMaterials = new Set();
  for (const [key, list] of bySection) {
    const secTotal = list.reduce((s, i) => s + (+i.score || 0), 0);
    body += `<h2>${esc(secTitle(key))}（共 ${secTotal} 分）</h2>`;
    for (const it of list) {
      n++;
      const q = it.snapshot || {};
      if (q.kind === "composite") {
        body += `<div class="q composite"><p><b>${n}.（${it.score} 分）</b>${q.title ? esc(q.title) : "复合题"}</p>`;
        if (q.stem_html || q.stem_text) body += `<div>${q.stem_html ? rich(q.stem_html) : esc(q.stem_text)}</div>`;
        if (q.material) body += `<div class="material">${q.material.title ? `<p><b>${esc(q.material.title)}</b></p>` : ""}<div>${q.material.body_html ? rich(q.material.body_html) : esc(q.material.body_text || "")}</div>${attImgs(q.material.attachments)}</div>`;
        (q.children || []).forEach((child: any, idx: number) => {
          body += `<div class="subq"><p><b>${child.sub_label || `（${idx + 1}）`}（${child.default_score ?? ""} 分）</b>${child.stem_html ? rich(child.stem_html) : esc(child.stem_text || "")}</p>`;
          if (child.options?.length)
            body += '<div class="opts">' + child.options.map((o: any) => `<span>${esc(o.label)}. ${o.content_html ? rich(o.content_html) : esc(o.content_text)}</span>`).join("") + "</div>";
          if (!teacher && ["简答题", "写作题", "short", "writing"].includes(child.qtype)) body += '<div class="lines"></div>';
          if (teacher)
            body += `<div class="ans"><p><b>参考答案：</b>${child.answer_html ? rich(child.answer_html) : esc(child.answer_text || "")}</p>${child.explanation ? `<p><b>解析：</b>${esc(child.explanation)}</p>` : ""}<p class="code">题库编号：${esc(child.code || "")}｜知识点：${esc((child.knowledge || []).join("、"))}</p></div>`;
          body += "</div>";
        });
        if (teacher) body += `<p class="code">复合题编号：${esc(it.question_code || q.code || "")}｜含 ${(q.children || []).length} 小题</p>`;
        body += "</div>";
        continue;
      }
      if (q.material && !seenMaterials.has(q.material.id)) {
        seenMaterials.add(q.material.id);
        body += `<div class="material">${q.material.title ? `<p><b>${esc(q.material.title)}</b></p>` : ""}<div>${q.material.body_html ? rich(q.material.body_html) : esc(q.material.body_text || "")}</div>${attImgs(q.material.attachments)}</div>`;
      }
      body += `<div class="q"><p><b>${n}.（${it.score} 分）</b>${q.stem_html ? rich(q.stem_html) : esc(q.stem_text || "")}</p>${attImgs(q.attachments)}`;
      if (q.options?.length)
        body +=
          '<div class="opts">' +
          q.options.map((o: any) => `<span>${esc(o.label)}. ${o.content_html ? rich(o.content_html) : esc(o.content_text)}</span>`).join("") +
          "</div>";
      if (!teacher && ["简答题", "写作题", "short", "writing"].includes(q.qtype)) body += '<div class="lines"></div>';
      if (teacher)
        body += `<div class="ans"><p><b>参考答案：</b>${q.answer_html ? rich(q.answer_html) : esc(q.answer_text || "")}</p>${
          q.explanation ? `<p><b>解析：</b>${esc(q.explanation)}</p>` : ""
        }<p class="code">题库编号：${esc(it.question_code)}｜知识点：${esc((q.knowledge || []).join("、"))}</p></div>`;
      body += "</div>";
    }
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(paper.title)}${teacher ? "（教师版）" : "（学生版）"}</title>
<style>body{font-family:"Songti SC","STSong","SimSun",serif;max-width:800px;margin:24px auto;padding:0 20px;line-height:1.8;color:#1c2b2a}
h1{text-align:center;font-size:22px}h2{font-size:17px;margin-top:28px}.meta{text-align:center;color:#4c5b58}
.q{margin:14px 0;page-break-inside:avoid;white-space:pre-line}.subq{margin:10px 0 10px 18px;page-break-inside:avoid}.opts{display:flex;flex-wrap:wrap;gap:8px 32px;margin-left:24px}
.att img{max-width:100%;max-height:420px}.material{white-space:pre-line;background:#f4f6f4;border:1px solid #d8dedb;padding:12px 16px;margin:16px 0}
.ans{background:#eef4f1;border-left:3px solid #2f6f6a;padding:8px 14px;margin:8px 0 8px 24px}
.code{color:#66736f;font-size:13px}
.lines{height:110px;border-bottom:1px solid #bbb;margin:8px 24px;background:repeating-linear-gradient(transparent,transparent 35px,#ddd 36px)}
.emphasis-dot{-webkit-text-emphasis:filled dot;text-emphasis:filled dot;-webkit-text-emphasis-position:under right;text-emphasis-position:under right}
.punct-blank{color:#b45309;font-weight:600;padding:0 1px}
.poem-center,.poem-center p{text-align:center}
.toolbar{display:flex;gap:8px;margin-bottom:12px}button{padding:7px 16px;border:1px solid #1f3a3d;background:#1f3a3d;color:#fff;border-radius:4px;cursor:pointer;font-size:14px}
@media print{.toolbar{display:none}body{margin:0}}</style></head>
<body><div class="toolbar"><button onclick="print()">打印</button></div>
<h1>${esc(paper.title)}</h1><p class="meta">${teacher ? "教师版" : "学生版"}｜满分 ${paper.total_score} 分${paper.class_name ? "｜" + esc(paper.class_name) : ""}</p>${body}</body></html>`;
}
