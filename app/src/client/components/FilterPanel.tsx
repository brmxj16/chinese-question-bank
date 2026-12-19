// 题库浏览与题目管理共用的顶部筛选面板（owner 2026-12-18 定：管理页与浏览同款，不要下拉菜单）
// 第一行科目 chips、第二行年级 chips、第三行题型/难度/知识点/标签下拉+搜索+重置。
import type { ReactNode } from "react";
import type { CatalogNode } from "../types";
import { Card, IconButton, Input, Select } from "./ui";
import { qtypeLabel } from "../../shared/qtype";

export const SUBJECTS = ["语文", "数学", "英语", "物理", "化学", "政治", "历史", "地理", "生物"];
export const GRADES = ["一年级", "二年级", "三年级", "四年级", "五年级", "六年级", "七年级", "八年级", "九年级"];

export function Chip({ label, active, disabled, onClick, title }: {
  label: string; active?: boolean; disabled?: boolean; onClick?: () => void; title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded px-2.5 py-0.5 text-[13px] transition-colors ${
        active ? "bg-primary font-medium text-white"
        : disabled ? "cursor-not-allowed text-muted/50"
        : "cursor-pointer text-ink hover:bg-primary-soft hover:text-primary"
      }`}
    >{label}</button>
  );
}

export interface FilterPanelProps {
  catalog: CatalogNode[];
  activeSubject?: string;
  activeGrade?: string;
  onPickSubject: (node: CatalogNode) => void;
  onPickGrade: (node: CatalogNode) => void;
  /** 科目行右侧附加内容（浏览页开关 / 管理页图例等） */
  subjectRowExtra?: ReactNode;
  /** 年级行右侧附加内容（管理页册别 chips 等） */
  gradeRowExtra?: ReactNode;
  qtype: string; onQtype: (v: string) => void; qtypes: string[];
  diff: string; onDiff: (v: string) => void;
  kp: string; onKp: (v: string) => void; knowledge: { id: number; name: string }[];
  tag: string; onTag: (v: string) => void; tags: string[];
  section?: string; onSection?: (v: string) => void; sections?: { id: number; name: string }[];
  q: string; onQ: (v: string) => void;
  onSearch: () => void;
  onReset: () => void;
  /** 第三行附加筛选（管理页状态/目录下拉等），紧凑排列 */
  row3Extra?: ReactNode;
  footer?: ReactNode;
}

export default function FilterPanel(p: FilterPanelProps) {
  const subjects = p.catalog.filter((n) => n.node_type === "subject");
  const grades = p.catalog.filter((n) => n.node_type === "grade");
  return (
    <Card className="filter-panel space-y-2 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="w-10 shrink-0 text-[13px] text-muted">科目</span>
        {SUBJECTS.map((s) => {
          const node = subjects.find((n) => n.name === s);
          return <Chip key={s} label={s} active={p.activeSubject === s} disabled={!node}
            title={node ? s : `${s}暂无题目`}
            onClick={() => node && p.onPickSubject(node)} />;
        })}
        <span className="flex-1" />
        {p.subjectRowExtra}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="w-10 shrink-0 text-[13px] text-muted">年级</span>
        {GRADES.map((g) => {
          const node = grades.find((n) => n.name === g && (!p.activeSubject || subjects.some(
            (s) => s.name === p.activeSubject && s.id === n.parent_id)) || n.name === g);
          const scoped = grades.find((n) => n.name === g && subjects.some(
            (s) => s.name === p.activeSubject && s.id === n.parent_id));
          const pick = scoped ?? node;
          return <Chip key={g} label={g} active={p.activeGrade === g} disabled={p.activeSubject ? !scoped : !node}
            title={pick ? g : `${g}暂无题目`}
            onClick={() => pick && p.onPickGrade(pick)} />;
        })}
        {p.gradeRowExtra}
      </div>
      {p.sections && p.onSection && (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="w-10 shrink-0 text-[13px] text-muted">板块</span>
        <Chip label="全部" active={!p.section} onClick={() => p.onSection?.("")} />
        {p.sections.map((s) => (
          <Chip key={s.id} label={s.name} active={p.section === String(s.id)} onClick={() => p.onSection?.(String(s.id))} />
        ))}
      </div>)}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-2">
        <label className="flex items-center gap-1.5 text-[13px] text-muted">题型
          <Select value={p.qtype} onChange={(e) => p.onQtype(e.target.value)} aria-label="题型筛选">
            <option value="">全部</option>
            {p.qtypes.map((t) => <option key={t} value={t}>{qtypeLabel(t)}</option>)}
          </Select></label>
        <label className="flex items-center gap-1.5 text-[13px] text-muted">难度
          <Select value={p.diff} onChange={(e) => p.onDiff(e.target.value)} aria-label="难度筛选">
            <option value="">全部</option><option>基础</option><option>提升</option><option>拓展</option>
          </Select></label>
        <label className="flex items-center gap-1.5 text-[13px] text-muted">知识点
          <Select value={p.kp} onChange={(e) => p.onKp(e.target.value)} aria-label="知识点筛选">
            <option value="">全部（本册）</option>
            {p.knowledge.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </Select></label>
        <label className="flex items-center gap-1.5 text-[13px] text-muted">标签
          <Select value={p.tag} onChange={(e) => p.onTag(e.target.value)} aria-label="标签筛选">
            <option value="">全部</option>
            {p.tags.map((t) => <option key={t}>{t}</option>)}
          </Select></label>
        {p.row3Extra}
        <Input value={p.q} placeholder="搜题干关键词 / 编号" className="min-w-40 flex-1"
          onChange={(e) => p.onQ(e.target.value)} aria-label="搜索题干"
          onKeyDown={(e) => { if (e.key === "Enter") p.onSearch(); }} />
        <IconButton icon="search" label="搜索" variant="primary" onClick={p.onSearch} />
        <IconButton icon="reset" label="重置筛选" onClick={p.onReset} />
      </div>
      {p.footer}
    </Card>
  );
}
