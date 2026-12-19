// 富文本 HTML 清洗（录题接口收 stem_html/body_html 时用）：
// 只保留排版标签与三个格式 class（加点字/标点方框/古诗居中），
// 其余标签剥离、属性全删、script/style 内容整段去掉，防注入脚本借网页登录态扩权。
const ALLOWED_TAGS = new Set(["p", "br", "b", "strong", "u", "i", "em", "span", "div", "sub", "sup"]);
const ALLOWED_CLASSES = new Set(["emphasis-dot", "punct-blank", "poem-center"]);

export function sanitizeHtml(raw: unknown): string {
  let html = String(raw ?? "");
  html = html.replace(/<(script|style|iframe|object|embed|form|link|meta)[\s\S]*?(?:<\/\1\s*>|\/>|$)/gi, "");
  html = html.replace(/<!--[\s\S]*?-->/g, "");
  return html.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^<>]*?)?)\s*\/?>/g, (m, tagRaw, attrs) => {
    const tag = String(tagRaw).toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return "";
    if (m.startsWith("</")) return tag === "br" ? "" : `</${tag}>`;
    if (tag === "br") return "<br>";
    const cls = /class\s*=\s*["']([^"']*)["']/i.exec(attrs || "");
    const keep = cls ? cls[1].split(/\s+/).filter((x) => ALLOWED_CLASSES.has(x)) : [];
    return keep.length ? `<${tag} class="${keep.join(" ")}">` : `<${tag}>`;
  });
}
