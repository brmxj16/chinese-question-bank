import { useState } from "react";
import type { Paper, PaperDetail } from "../types";
import { createPaper, fetchPaper, removePaperItem } from "../api";
import { Card, IconButton, IconLink, Input, Select, Tag } from "./ui";

const STATUS: Record<string, string> = { draft: "草稿", confirmed: "已确认", exported: "已导出", used: "已使用" };

export default function PapersPanel({ papers, targetId, onPickTarget, onGoBrowse, onChanged, onDelete, notify, fail, compact = false }: {
  papers: Paper[];
  targetId: string;
  onPickTarget: (id: string) => void;
  onGoBrowse: (paper: Paper) => void;
  onChanged: () => void;
  onDelete: (id: number) => void;
  notify: (msg: string) => void;
  fail: (msg: string) => void;
  compact?: boolean;
}) {
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("小测");
  const [className, setClassName] = useState("");
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<PaperDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const create = async () => {
    if (!title.trim()) { fail("请先填写试卷名称"); return; }
    setCreating(true);
    try {
      const d = await createPaper(title.trim(), "draft", [], purpose, className.trim());
      notify(`已新增试卷 ${d.code}「${title.trim()}」，现在去题库浏览勾选题目插入。`);
      setTitle("");
      onChanged();
      onGoBrowse({ id: d.id, code: d.code, title: title.trim(), status: "draft", total_score: 0, item_count: 0 });
    } catch (e) { fail("新增试卷失败：" + (e as Error).message); }
    finally { setCreating(false); }
  };

  const openDetail = async (p: Paper) => {
    if (detail?.paper.id === p.id) { setDetail(null); return; }
    setDetailLoading(true);
    try { setDetail(await fetchPaper(p.id)); }
    catch (e) { fail("试卷详情加载失败：" + (e as Error).message); }
    finally { setDetailLoading(false); }
  };

  const removeItem = async (itemId: number, code: string) => {
    if (!detail || !confirm(`从试卷移除 ${code}？`)) return;
    try {
      await removePaperItem(detail.paper.id, itemId);
      setDetail(await fetchPaper(detail.paper.id));
      onChanged();
      notify(`已移除 ${code}。`);
    } catch (e) { fail("移除失败：" + (e as Error).message); }
  };

  const sectionTitle = (id?: number | null) => detail?.sections.find((s) => s.id === id)?.title || "题目";

  return (
    <div className="space-y-2">
      {!compact && (
        <Card className="flex flex-wrap items-end gap-2 px-3 py-2.5">
          <div>
            <p className="text-[14px] font-semibold">我的试卷</p>
            <p className="text-xs text-muted">先新增试卷，再去题库浏览批量勾选题目插入</p>
          </div>
          <label className="min-w-52 flex-1 text-xs text-muted">试卷名称 *
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="如：第四单元周测"
              className="mt-0.5 block w-full" onKeyDown={(e) => e.key === "Enter" && create()} />
          </label>
          <label className="text-xs text-muted">用途
            <Select value={purpose} onChange={(e) => setPurpose(e.target.value)} className="mt-0.5 block">
              <option>小测</option><option>作业</option><option>考试</option><option>练习</option>
            </Select>
          </label>
          <label className="text-xs text-muted">班级（可空）
            <Input value={className} onChange={(e) => setClassName(e.target.value)} placeholder="如：六（1）班" className="mt-0.5 block w-32" />
          </label>
          <IconButton icon={creating ? "loader" : "plus"} label={creating ? "创建中…" : "新增试卷并去选题"} variant="primary" disabled={creating} onClick={create} />
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr className="border-b border-line bg-[#fafbfc] text-left text-muted">
              <th className="px-2.5 py-1.5 font-medium">试卷</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">编号</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">题量 / 总分</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">状态</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">创建时间</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">操作</th>
            </tr>
          </thead>
          <tbody>
            {papers.length === 0 && (
              <tr><td colSpan={6} className="px-2.5 py-3 text-muted">暂无试卷。先在上方新增一份试卷，再去题库浏览勾选题目插入。</td></tr>
            )}
            {papers.map((p) => (
              <tr key={p.id} className={`border-b border-line/60 hover:bg-primary-soft/40 ${String(p.id) === targetId ? "bg-primary-soft/60" : ""}`}>
                <td className="px-2.5 py-1.5">
                  <span className="font-medium">{p.title}</span>
                  {(p.purpose || p.class_name) && <span className="ml-2 text-xs text-muted">{[p.purpose, p.class_name].filter(Boolean).join(" · ")}</span>}
                  {String(p.id) === targetId && <Tag>当前插入目标</Tag>}
                </td>
                <td className="px-2.5 py-1.5 font-song whitespace-nowrap">{p.code}</td>
                <td className="px-2.5 py-1.5 whitespace-nowrap">{p.item_count} 题 / {p.total_score} 分</td>
                <td className="px-2.5 py-1.5 whitespace-nowrap">{STATUS[p.status] || p.status}</td>
                <td className="px-2.5 py-1.5 whitespace-nowrap text-muted">{p.created_at ? new Date(p.created_at).toLocaleDateString("zh-CN") : "—"}</td>
                <td className="px-2.5 py-1.5 whitespace-nowrap">
                  <span className="flex flex-row items-center gap-1.5">
                    <IconButton icon="target" label="去选题插入" onClick={() => onGoBrowse(p)} />
                    <IconButton icon={detail?.paper.id === p.id ? "chevronUp" : "list"} label={detail?.paper.id === p.id ? "收起卷内题目" : "卷内题目"} aria-expanded={detail?.paper.id === p.id} onClick={() => openDetail(p)} />
                    <IconLink icon="gradCap" label="学生版预览" href={`/preview/${p.id}?version=student`} target="_blank" rel="noreferrer" />
                    <IconLink icon="teacher" label="教师版预览" href={`/preview/${p.id}?version=teacher`} target="_blank" rel="noreferrer" />
                    <IconButton icon="trash" label="删除试卷" variant="danger" onClick={() => { if (confirm(`删除试卷「${p.title}」？`)) onDelete(p.id); }} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {detailLoading && <Card className="px-3 py-2 text-[13px] text-muted">加载卷内题目…</Card>}
      {detail && (
        <Card className="px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] font-semibold">{detail.paper.title}</span>
            <span className="text-xs text-muted">{detail.paper.code}｜{detail.items.length} 题｜总分 {detail.paper.total_score} 分</span>
            <span className="flex-1" />
            <IconButton icon="target" label="继续选题插入" onClick={() => onGoBrowse(detail.paper)} />
            <IconLink icon="gradCap" label="学生版预览" href={`/preview/${detail.paper.id}?version=student`} target="_blank" rel="noreferrer" />
            <IconLink icon="teacher" label="教师版预览" href={`/preview/${detail.paper.id}?version=teacher`} target="_blank" rel="noreferrer" />
          </div>
          {detail.items.length === 0 ? (
            <p className="mt-2 text-[13px] text-muted">卷内还没有题目，点「继续选题插入」去题库浏览勾选。</p>
          ) : (
            <table className="mt-2 w-full text-[13px]">
              <tbody>
                {detail.items.map((it, i) => (
                  <tr key={it.id} className="border-b border-line/60">
                    <td className="w-10 px-2 py-1.5 text-muted">{i + 1}</td>
                    <td className="w-24 px-2 py-1.5 font-song font-semibold whitespace-nowrap">{it.question_code}</td>
                    <td className="w-24 px-2 py-1.5 whitespace-nowrap">{sectionTitle(it.section_id)}</td>
                    <td className="px-2 py-1.5"><span className="line-clamp-1">
                      {it.snapshot.kind === "composite"
                        ? `复合题（含 ${it.snapshot.children?.length || 0} 小题）${it.snapshot.title || ""}`
                        : it.snapshot.stem_text || ""}
                    </span></td>
                    <td className="w-16 px-2 py-1.5 whitespace-nowrap">{it.score} 分</td>
                    <td className="w-14 px-2 py-1.5 whitespace-nowrap">
                      <IconButton icon="trash" label="从试卷移除" variant="danger" onClick={() => removeItem(it.id, it.question_code)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-xs text-muted">试卷保存的是插入时的题目快照，之后在题目管理里改题不会影响本卷。确认后对话告诉 Muse「导出这份试卷」即可精修成 Word / PDF。</p>
        </Card>
      )}
    </div>
  );
}
