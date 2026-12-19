// 材料展示：纯文本直接排版，不包裹灰底容器（owner 2026-12-18 界面优化）。
// 组标题与材料标题相同/仅差后缀时只显示一次主题干，避免「两个题目」。

export interface MaterialLike {
title?: string;
body_html?: string;
body_text?: string;
attachments?: { id: number; file_name?: string; mime_type?: string }[];
}

export function AttachmentImages({ attachments }: { attachments?: { id: number; file_name?: string; mime_type?: string }[] }) {
const imgs = (attachments || []).filter((a) => String(a.mime_type || "").startsWith("image/"));
if (!imgs.length) return null;
return (
<div className="mt-1.5 space-y-1.5">
{imgs.map((a) => (
<img key={a.id} src={`/api/attachments/${a.id}`} alt={a.file_name || "题图"} className="max-h-[420px] max-w-full rounded border border-line" />
))}
</div>
);
}

const SUFFIX = /(（语段）|\(语段\)|（材料）|\(材料\)|（选段）|\(选段\)|（节选）|\(节选\))\s*$/;

/** 归一化标题：去空白标点与「（语段）」等后缀，用于重复标题判定 */
export function normalizeTitle(s?: string | null): string {
return (s || "")
.trim()
.replace(SUFFIX, "")
.replace(/[\s，。、；：·・\-—_（）()《》「」『』]/g, "")
.toLowerCase();
}

/** 两个标题是否视为重复（相同，或仅差后缀/标点） */
export function isDuplicateTitle(a?: string | null, b?: string | null): boolean {
const na = normalizeTitle(a);
const nb = normalizeTitle(b);
return!!na &&!!nb && na === nb;
}

/** 富文本换行归一化：<br> 旁的裸 \n 与 pre-line 叠加会多出空白行（owner 2026-12-18），
 * 渲染前去重；块级标签间的裸换行同样去掉。纯裸 \n（旧数据）保留由 pre-line 显示。 */
export function normalizeRichHtml(html?: string | null): string {
return (html || "")
.replace(/<br\s*\/?>\s*\n+/gi, "<br>")
.replace(/\n+\s*(<br\s*\/?>)/gi, "$1")
.replace(/(<\/(?:p|div|li)>)\s*\n+\s*(<(?:p|div|li)[\s>])/gi, "$1$2");
}

/**
* 材料正文：宋体纯文本段落，无灰底/边框盒子。
* showTitle=false 时不重复显示材料标题（外层主题干已显示）。
*/
export function MaterialBody({
material,
showTitle = true,
className = "",
}: {
material: MaterialLike;
showTitle?: boolean;
className?: string;
}) {
return (
<div className={`font-song text-[14px] leading-6 ${className}`}>
{showTitle && material.title && !(material.body_html || "").includes("poem-center") && <p className="mb-1 font-semibold">{material.title}</p>}
{material.body_html? (
<div className="rich-text" dangerouslySetInnerHTML={{ __html: normalizeRichHtml(material.body_html)}} />
): (
<p className="whitespace-pre-wrap">{material.body_text}</p>
)}
<AttachmentImages attachments={material.attachments} />
</div>
);
}
