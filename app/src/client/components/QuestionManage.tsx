import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GroupInput, Meta, Profile, Question, QuestionGroup, QuestionInput, QuestionUnit } from "../types";
import { batchPublish, createPublicLink, createQuestion, fetchGroupSource, fetchQuestionSource, fetchQuestionIds, fetchQuestions, fetchRecycle, removeGroup, removeGroupItem, removeQuestion, restoreGroup, restoreQuestion, revokePublicLink, updateGroup, updateQuestion, type RecycleData, type SourceInfo } from "../api";
import { Button, Card, IconButton, Input, Select, TagList } from "./ui";
import { Icon } from "./icons";
import { DifficultyTag } from "./QuestionCard";
import { MaterialBody, isDuplicateTitle } from "./material";
import FilterPanel, { Chip } from "./FilterPanel";
import { resolveProfileBook } from "./ProfilePanel";
import Pagination, { paginate, usePagination } from "./Pagination";
import { QTYPE_LABELS, qtypeLabel } from "../../shared/qtype";

const STATUS_LABEL: Record<string, string> = { draft: "待审", published: "已发布", retired: "已退役" };
const STATUS_ROW_CLASS: Record<string, string> = {
  published: "status-row-published bg-[#f4fbf4]",
  draft: "status-row-draft bg-[#fffbeb]",
  retired: "status-row-retired bg-[#f3f4f6] text-muted",
};
const statusRowClass = (status?: string) => STATUS_ROW_CLASS[status || ""] || "bg-white";
const ABILITIES = ["识记", "理解", "品析", "分析", "迁移", "运用"];

function emptyInput(): QuestionInput {
  return {
    stem_text: "", answer_text: "", explanation: "", qtype: "choice", difficulty: 3,
    ability_level: "理解", default_score: 5, est_minutes: null, status: "published",
    catalog_node_id: null, section_id: null, knowledge_ids: [], tags: [],
    options: ["A", "B", "C", "D"].map((label) => ({ label, content_text: "", is_correct: 0 })),
    source_ref: "",
  };
}
function toInput(q: Question): QuestionInput {
  return {
    stem_text: q.stem_text || "", answer_text: q.answer_text || "", explanation: q.explanation || "",
    qtype: q.qtype, difficulty: q.difficulty || 3, ability_level: q.ability_level || "",
    default_score: q.default_score ?? 5, est_minutes: q.est_minutes ?? null,
    status: q.status || "published", catalog_node_id: q.catalog_node_id ?? null, section_id: q.section_id ?? null,
    knowledge_ids: q.knowledge_ids || [], tags: q.tags || [],
    options: (q.options || []).map((o) => ({ label: o.label, content_text: o.content_text, is_correct: o.is_correct ? 1 : 0 })),
    source_ref: q.source_ref || "",
  };
}

/**
 * 查看原文按钮（站长 2026-12-20 定）：操作列图标按钮 + 下拉菜单。
 * 默认登录后查看（新标签打开，PDF 带页码时跳页）；特殊情况可复制公开链接
 * （无则先生成再复制，免登录可看）、可撤销公开链接。无原文的题按钮置灰。
 */
function SourceButton({ kind, id, hasSource, notify, fail }: {
  kind: "question" | "group"; id: number; hasSource?: boolean;
  notify: (msg: string) => void; fail: (msg: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<SourceInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 0, right: 0 });
  const btnRef = useRef<HTMLSpanElement>(null);
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
    setOpen(true);
    if (!info) {
      try {
        const d = kind === "group" ? await fetchGroupSource(id) : await fetchQuestionSource(id);
        setInfo(d.source);
      } catch (e) { setOpen(false); fail("原文信息加载失败：" + (e as Error).message); }
    }
  };
  const view = () => {
    if (!info) return;
    const frag = info.page && (info.has_preview || /pdf/i.test(info.mime_type + info.file_name)) ? `#page=${info.page}` : "";
    window.open(info.view_url + frag, "_blank", "noopener");
    setOpen(false);
  };
  const copyPublic = async () => {
    if (!info || busy) return;
    setBusy(true);
    try {
      const d = await createPublicLink(info.id);
      const url = new URL(d.public_url, location.origin).href;
      setInfo({ ...info, has_public_link: true });
      try {
        await navigator.clipboard.writeText(url);
        notify("公开链接已复制（免登录可看原文，撤销前一直有效）。");
      } catch {
        // 剪贴板不可用时兜底展示链接供手动复制
        prompt("复制公开链接（免登录可看原文）：", url);
      }
      setOpen(false);
    } catch (e) { fail("生成公开链接失败：" + (e as Error).message); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!info || busy) return;
    if (!confirm("撤销公开链接？撤销后已发出的链接立即打不开，登录后查看不受影响。")) return;
    setBusy(true);
    try {
      await revokePublicLink(info.id);
      setInfo({ ...info, has_public_link: false });
      notify("公开链接已撤销。");
      setOpen(false);
    } catch (e) { fail("撤销失败：" + (e as Error).message); }
    finally { setBusy(false); }
  };
  const itemCls = "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-[#f3f6f5] disabled:opacity-50 cursor-pointer";
  return (
    <span className="relative inline-flex" ref={btnRef}>
      <IconButton icon="fileText" label={hasSource ? "查看原文" : "无原文（录题时未上传原卷）"}
        aria-haspopup="menu" aria-expanded={open} disabled={!hasSource} onClick={toggle} />
      {open && (
        <>
          <span className="fixed inset-0 z-10" onClick={() => setOpen(false)} aria-hidden="true" />
          <span role="menu" aria-label="原文操作"
            style={{ top: pos.top, right: pos.right }}
            className="fixed z-20 block w-48 rounded-md border border-line bg-white py-1 shadow-lg">
            {info && (
              <span className="block truncate border-b border-line/60 px-3 py-1.5 text-xs text-muted" title={info.file_name}>
                {info.file_name}{info.source_no ? ` · 原卷 ${info.source_no}` : ""}{info.page ? ` · 第 ${info.page} 页` : ""}
              </span>
            )}
            <button type="button" role="menuitem" className={itemCls} disabled={!info} onClick={view}>
              <Icon name="eye" size={15} />查看原文
            </button>
            <button type="button" role="menuitem" className={itemCls} disabled={!info}
              onClick={() => { if (info) { window.open(info.download_url || `${info.view_url}?download=1`, "_blank", "noopener"); setOpen(false); } }}>
              <Icon name="insert" size={15} />下载原文件
            </button>
            <button type="button" role="menuitem" className={itemCls} disabled={!info || busy} onClick={copyPublic}>
              <Icon name="link" size={15} />{info?.has_public_link ? "复制公开链接" : "生成并复制公开链接"}
            </button>
            {info?.has_public_link && (
              <button type="button" role="menuitem" className={`${itemCls} text-cinnabar`} disabled={busy} onClick={revoke}>
                <Icon name="ban" size={15} />撤销公开链接
              </button>
            )}
          </span>
        </>
      )}
    </span>
  );
}

export default function QuestionManage({ meta, profile, profileVersion, onChanged, notify, fail }: {
  meta: Meta | null;
  profile?: Profile | null;
  profileVersion?: number;
  onChanged: () => void;
  notify: (msg: string) => void;
  fail: (msg: string) => void;
}) {
  const [rows, setRows] = useState<Question[]>([]);
  const [units, setUnits] = useState<QuestionUnit[]>([]);
  const [totalUnits, setTotalUnits] = useState(0);
  const seenUnitsRef = useRef(new Map<string, QuestionUnit>()); // 跨页已见单元（勾选计数/连带预估）
  const [matchStats, setMatchStats] = useState<{ matched_questions: number; matched_groups: number; matched_singles: number; units: number } | null>(null);
  const [openGroupIds, setOpenGroupIds] = useState<Set<number>>(new Set()); // 复合题默认折叠（站长 2026-12-18 03:31 新定），仅记录展开的组
  const hadChildFilterRef = useRef(false);
  const [editingGroup, setEditingGroup] = useState<QuestionGroup | null>(null);
  const [groupForm, setGroupForm] = useState<GroupInput>({ title: "", stem_text: "", status: "published", catalog_node_id: null, tags: [], child_ids: [], source_ref: "", difficulty_override: null });
  const [groupTagsText, setGroupTagsText] = useState("");
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [qtype, setQtype] = useState("");
  const [diff, setDiff] = useState("");
  const [status, setStatus] = useState("");
  const [catalog, setCatalog] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [bookId, setBookId] = useState("");
  const [kp, setKp] = useState("");
  const [tag, setTag] = useState("");
  const [section, setSection] = useState("");
  const [editing, setEditing] = useState<Question | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<QuestionInput>(emptyInput());
  const [tagsText, setTagsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [openMaterialId, setOpenMaterialId] = useState<number | null>(null);
  // 批量发布勾选（站长 2026-12-18）：单题/子题走 question_ids，复合题整组走 group_ids
  const [selQ, setSelQ] = useState<Set<number>>(new Set());
  const [selG, setSelG] = useState<Set<number>>(new Set());
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [allFilteredIds, setAllFilteredIds] = useState<{ group_ids: number[]; single_ids: number[] } | null>(null);
  const [recycle, setRecycle] = useState<RecycleData | null>(null); // 回收站（status=deleted 时）
  const [publishing, setPublishing] = useState(false);
  const clearSelection = useCallback(() => { setSelQ(new Set()); setSelG(new Set()); }, []);
  // 筛选变化清空勾选，避免把看不见的题误发布（翻页不清空，跨页勾选保留）
  useEffect(() => { clearSelection(); seenUnitsRef.current.clear(); setAllFilteredIds(null); }, [q, qtype, diff, status, catalog, bookId, kp, tag, section, subjectId, gradeId, clearSelection]);
  // 分页：筛选后题目单元（复合题整组算 1 单元）；筛选/搜索/目录/册别变化回到第 1 页
  const recycleUnits = status === "deleted" && recycle
    ? [...recycle.groups.map((g) => ({ kind: "group" as const, g })), ...recycle.singles.map((row) => ({ kind: "single" as const, row }))]
    : [];
  const managePagination = usePagination(status === "deleted" ? recycleUnits.length : totalUnits,
    [q, qtype, diff, status, catalog, bookId, kp, tag, section, subjectId, gradeId].join("|"));
  const pagedUnits = units; // 后端分页：units 即当前页
  const pagedRecycle = paginate(recycleUnits, managePagination.page, managePagination.pageSize);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (status === "deleted") { // 回收站：软删可恢复，超 7 天每月 cron 清理
        setRecycle(await fetchRecycle(new URLSearchParams({ q, qtype, diff, catalog: catalog || bookId, kp, tag })));
        setUnits([]); setRows([]); setMatchStats(null);
        return;
      }
      setRecycle(null);
      const params = new URLSearchParams({ manage: "1", q, qtype, diff, status, catalog: catalog || bookId, kp, tag, section, page: String(managePagination.page), page_size: String(managePagination.pageSize) });
      const d = await fetchQuestions(params);
      setRows(d.questions);
      setUnits(d.units || d.questions);
      setTotalUnits(d.stats?.units ?? (d.units || []).length);
      for (const u of d.units || []) seenUnitsRef.current.set((u.kind || "single") + u.id, u);
      setMatchStats(d.stats || null);
      // 复合题默认折叠只显组行摘要（站长 2026-12-18 03:31 新定，推翻此前默认展开）；
      // 例外：搜索/筛选命中小题时所属组默认展开并高亮（管理搜小题编号定位展开）。
      // 目录/状态筛选不触发展开；清除子题筛选后恢复默认折叠。
      const childFilter = !!(q || qtype || diff || kp || tag);
      if (childFilter) {
        const matchedIds = new Set((d.groups || []).filter((g) => (g.matched_count ?? 0) > 0).map((g) => g.id));
        setOpenGroupIds((prev) => new Set([...prev, ...matchedIds]));
      } else if (hadChildFilterRef.current) {
        setOpenGroupIds(new Set());
      }
      hadChildFilterRef.current = childFilter;
      setOpenMaterialId(null); // 单题材料维持默认折叠
    } catch (e) { fail("题目列表加载失败：" + (e as Error).message); }
    finally { setLoading(false); }
  }, [q, qtype, diff, status, catalog, bookId, kp, tag, section, fail, managePagination.page, managePagination.pageSize]);

  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  // 弹窗 Esc 关闭（不保存）
  useEffect(() => {
    if (!creating && !editing && !editingGroup && !confirmPublish) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setCreating(false); setEditing(null); setEditingGroup(null); setConfirmPublish(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [creating, editing, editingGroup, confirmPublish]);

  const catalogOptions = useMemo(() => {
    const byId = new Map((meta?.catalog ?? []).map((n) => [n.id, n]));
    const label = (id: number) => {
      const parts: string[] = [];
      let cur = byId.get(id);
      while (cur) { parts.unshift(cur.name); cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
      return parts.join(" / ");
    };
    return (meta?.catalog ?? []).map((n) => ({ id: n.id, label: label(n.id) }));
  }, [meta]);

  const catalogById = useMemo(() => new Map((meta?.catalog ?? []).map((n) => [n.id, n])), [meta]);
  const subjects = useMemo(() => (meta?.catalog ?? []).filter((n) => n.node_type === "subject"), [meta]);
  const grades = useMemo(
    () => (meta?.catalog ?? []).filter((n) => n.node_type === "grade" && String(n.parent_id ?? "") === subjectId),
    [meta, subjectId],
  );
  const volumes = useMemo(
    () => (meta?.catalog ?? []).filter((n) => n.node_type === "volume" && String(n.parent_id ?? "") === gradeId),
    [meta, gradeId],
  );
  const pathTo = useCallback((id: number) => {
    const parts = [];
    let cur = catalogById.get(id);
    while (cur) { parts.unshift(cur); cur = cur.parent_id != null ? catalogById.get(cur.parent_id) : undefined; }
    return parts;
  }, [catalogById]);

  // 目录显示全称精确到册别（站长 2026-12-18 定）：科目+年级+册别拼接如「语文六年级上册」；
  // 底层 catalog_node_id 仍精确到课文，筛选不变；无册别祖先时兜底现有目录名。
  const catalogFullName = useCallback((catalogId: number | null | undefined, fallback?: string) => {
    if (catalogId == null) return fallback || "—";
    const path = pathTo(catalogId);
    const volIdx = path.findIndex((n) => n.node_type === "volume");
    if (volIdx < 0) return fallback || path[path.length - 1]?.name || "—";
    return path.slice(0, volIdx + 1)
      .filter((n) => ["subject", "grade", "volume"].includes(n.node_type))
      .map((n) => n.name).join("") || fallback || "—";
  }, [pathTo]);

  // 首次进入默认选中个人信息配置的科目/年级/册别（站长 2026-12-20 定）；
  // 未配置或无对应目录节点时落到第一册。手动改筛选后以手动为准（仅进入/保存个人信息时应用一次）。
  const appliedProfileRef = useRef<string>("");
  useEffect(() => {
    if (!meta) return;
    const key = `${profileVersion ?? 0}|${profile?.subject ?? ""}|${profile?.grade ?? ""}|${profile?.semester ?? ""}`;
    if (appliedProfileRef.current === key) return;
    appliedProfileRef.current = key;
    const def = resolveProfileBook(meta.catalog, profile ?? null);
    if (def) {
      setSubjectId(def.subjectId); setGradeId(def.gradeId); setBookId(def.bookId);
      setCatalog(""); setKp("");
      return;
    }
    if (profile?.configured) {
      // 配置了但目录暂无该科目/年/册节点：不冒充默认册，chips 高亮个人信息配置，手动选科目后恢复
      setSubjectId(""); setGradeId(""); setBookId(""); setCatalog(""); setKp("");
      return;
    }
    if (bookId) return;
    const firstVolume = meta.catalog.find((n) => n.node_type === "volume");
    if (!firstVolume) return;
    const path = pathTo(firstVolume.id);
    setSubjectId(String(path.find((n) => n.node_type === "subject")?.id ?? ""));
    setGradeId(String(path.find((n) => n.node_type === "grade")?.id ?? ""));
    setBookId(String(firstVolume.id));
  }, [meta, bookId, pathTo, profile, profileVersion]);

  const pickSubject = (id: string) => {
    const firstGrade = (meta?.catalog ?? []).find((n) => n.node_type === "grade" && String(n.parent_id ?? "") === id);
    const firstVolume = firstGrade
      ? (meta?.catalog ?? []).find((n) => n.node_type === "volume" && n.parent_id === firstGrade.id)
      : undefined;
    setSubjectId(id);
    setGradeId(firstGrade ? String(firstGrade.id) : "");
    setBookId(firstVolume ? String(firstVolume.id) : "");
    setCatalog(""); setKp("");
  };
  const pickGrade = (id: string) => {
    const firstVolume = (meta?.catalog ?? []).find((n) => n.node_type === "volume" && String(n.parent_id ?? "") === id);
    setGradeId(id);
    setBookId(firstVolume ? String(firstVolume.id) : "");
    setCatalog(""); setKp("");
  };
  const pickBook = (id: string) => { setBookId(id); setCatalog(""); setKp(""); };
  const resetFilters = () => {
    setQ(""); setQtype(""); setDiff(""); setStatus(""); setCatalog(""); setKp(""); setTag(""); setSection("");
  };
  const scopedCatalogOptions = useMemo(() => {
    if (!bookId) return [];
    const rootId = +bookId;
    const descendants = new Set<number>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of meta?.catalog ?? []) {
        if (n.parent_id != null && (n.parent_id === rootId || descendants.has(n.parent_id)) && !descendants.has(n.id)) {
          descendants.add(n.id); changed = true;
        }
      }
    }
    return (meta?.catalog ?? [])
      .filter((n) => descendants.has(n.id))
      .map((n) => ({
        id: n.id,
        label: pathTo(n.id).filter((x) => !["subject", "grade", "volume"].includes(x.node_type)).map((x) => x.name).join(" / "),
      }));
  }, [meta, bookId, pathTo]);
  const filterKnowledge = (meta?.knowledge ?? []).filter((k) => String(k.domain_catalog_id ?? "") === bookId);

  // 题目所属域（学科+年级+学期）由目录归属向上找册别节点；知识点只显示本域词表
  const domainOf = (catalogId: number | null): number | null => {
    const byId = new Map((meta?.catalog ?? []).map((n) => [n.id, n]));
    let cur = catalogId != null ? byId.get(catalogId) : undefined;
    while (cur) {
      if (cur.node_type === "volume") return cur.id;
      cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined;
    }
    return null;
  };
  const formDomain = domainOf(form.catalog_node_id);
  const formDomainLabel = (meta?.domains ?? []).find((d) => d.id === formDomain)?.label || "";
  const domainKnowledge = (meta?.knowledge ?? []).filter((k) => k.domain_catalog_id === formDomain);
  // 已选但不属于当前域的知识点（改目录后可能出现）单独提示，保存时后端会拦截
  const strayKnowledge = (meta?.knowledge ?? []).filter(
    (k) => form.knowledge_ids.includes(k.id) && k.domain_catalog_id !== formDomain);

  const openCreate = () => { setForm(emptyInput()); setTagsText(""); setEditing(null); setCreating(true); };
  const openEdit = (row: Question) => { setForm(toInput(row)); setTagsText((row.tags || []).join("、")); setCreating(false); setEditing(row); };
  const closeForm = () => { setCreating(false); setEditing(null); };

  const save = async () => {
    if (!form.stem_text.trim()) { fail("题干不能为空"); return; }
    setSaving(true);
    try {
      const input = { ...form, tags: tagsText.split(/[、,，\s]+/).map((t) => t.trim()).filter(Boolean) };
      if (editing) {
        const d = await updateQuestion(editing.id, input);
        notify(`已保存 ${d.question.code} 的修改（已入试卷的快照不受影响）。${(d.warnings || []).join("；")}`);
      } else {
        const d = await createQuestion(input);
        notify(`已新增题目 ${d.question.code}。${(d.warnings || []).join("；")}`);
      }
      closeForm();
      await load();
      onChanged();
    } catch (e) { fail("保存失败：" + (e as Error).message); }
    finally { setSaving(false); }
  };

  const del = async (row: Question) => {
    if (!confirm(`删除题目 ${row.code}？\n软删除进回收站：编号保留、已入试卷快照保留，可在状态筛选「已删除（回收站）」恢复；删除超过 7 天后每月自动清理。`)) return;
    try {
      await removeQuestion(row.id);
      notify(`已删除 ${row.code}。`);
      await load();
      onChanged();
    } catch (e) { fail("删除失败：" + (e as Error).message); }
  };

  const openEditGroup = (g: QuestionGroup) => {
    setGroupForm({ title: g.title || "", stem_text: g.stem_text || "", status: g.status || "published",
      catalog_node_id: g.catalog_node_id ?? null, material_id: g.material_id ?? null,
      tags: g.tags || [], child_ids: g.child_ids, source_ref: g.source_ref || "",
      difficulty_override: g.difficulty_override ?? null });
    setGroupTagsText((g.tags || []).join("、"));
    setEditingGroup(g);
  };
  const saveGroup = async () => {
    if (!editingGroup) return;
    setSaving(true);
    try {
      const input = { ...groupForm, tags: groupTagsText.split(/[、,，\s]+/).map((t) => t.trim()).filter(Boolean) };
      const d = await updateGroup(editingGroup.id, input);
      notify(`已保存复合题 ${d.group.code}（含 ${d.group.child_count} 小题，已入试卷快照不受影响）。${(d.warnings || []).join("；")}`);
      setEditingGroup(null);
      await load(); onChanged();
    } catch (e) { fail("保存复合题失败：" + (e as Error).message); }
    finally { setSaving(false); }
  };
  const moveChild = (idx: number, dir: number) => {
    const ids = [...groupForm.child_ids];
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j], ids[idx]];
    setGroupForm({ ...groupForm, child_ids: ids });
  };
  // 复合题始终为一体（站长 2026-12-18 定）：不提供拆分操作，只有删除整组
  const delGroup = async (g: QuestionGroup) => {
    if (!confirm(`删除复合题 ${g.code} 及全部 ${g.child_count} 道小题？\n软删除：编号保留、已入试卷快照保留，但题库里不再显示。`)) return;
    try {
      await removeGroup(g.id);
      notify(`已删除复合题 ${g.code} 及小题。`);
      await load(); onChanged();
    } catch (e) { fail("操作失败：" + (e as Error).message); }
  };
  const removeChild = async (g: QuestionGroup, child: Question) => {
    if (!confirm(`把小题 ${child.code} 移出复合题 ${g.code}？\n小题保留为单题，不删除。`)) return;
    try {
      await removeGroupItem(g.id, child.id);
      notify(`已把 ${child.code} 移出 ${g.code}，保留为单题。`);
      await load(); onChanged();
    } catch (e) { fail("移出失败：" + (e as Error).message); }
  };
  const isGroupOpen = (id: number) => openGroupIds.has(id);
  const toggleGroupOpen = (id: number) =>
    setOpenGroupIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const toggleSelQ = (id: number) => setSelQ((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleSelG = (id: number) => setSelG((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // 表头全选：当前页的组+单题（不重复计子题）；跨页勾选保留，另有「全选当前筛选全部」入口
  const pageGroupIds = pagedUnits.filter((u) => u.kind === "group").map((u) => u.id);
  const pageSingleIds = pagedUnits.filter((u) => u.kind !== "group").map((u) => u.id);
  const allUnitsSelected = pagedUnits.length > 0
    && pageGroupIds.every((id) => selG.has(id)) && pageSingleIds.every((id) => selQ.has(id));
  const someUnitsSelected = pageGroupIds.some((id) => selG.has(id)) || pageSingleIds.some((id) => selQ.has(id));
  const toggleSelectAll = () => {
    if (allUnitsSelected) {
      setSelG((prev) => new Set([...prev].filter((id) => !pageGroupIds.includes(id))));
      setSelQ((prev) => new Set([...prev].filter((id) => !pageSingleIds.includes(id))));
    } else {
      setSelG((prev) => new Set([...prev, ...pageGroupIds]));
      setSelQ((prev) => new Set([...prev, ...pageSingleIds]));
    }
  };
  const allFilteredSelected = !!allFilteredIds
    && allFilteredIds.group_ids.every((id) => selG.has(id)) && allFilteredIds.single_ids.every((id) => selQ.has(id));
  const selectAllFiltered = async () => {
    try {
      const d = await fetchQuestionIds(new URLSearchParams({ manage: "1", q, qtype, diff, status, catalog: catalog || bookId, kp, tag, section }));
      setAllFilteredIds(d);
      setSelG((prev) => new Set([...prev, ...d.group_ids]));
      setSelQ((prev) => new Set([...prev, ...d.single_ids]));
    } catch (e) { fail("全选失败：" + (e as Error).message); }
  };
  const seenUnits = [...seenUnitsRef.current.values()];
  const childIdSet = new Set(seenUnits.flatMap((u) => (u.kind === "group" ? u.child_ids : [])));
  const selSingles = [...selQ].filter((id) => !childIdSet.has(id)).length;
  const selChildren = [...selQ].filter((id) => childIdSet.has(id)).length;
  const selTotal = selQ.size + selG.size;
  // 确认弹窗预估：已发布将跳过；选中组连带未发布子题
  const selGroups = seenUnits.filter((u): u is QuestionGroup => u.kind === "group" && selG.has(u.id));
  const cascadeKids = selGroups.flatMap((g) => g.children.filter((ch) => ch.status !== "published" && !selQ.has(ch.id)));
  const alreadyPublished = selGroups.filter((g) => g.status === "published").length
    + seenUnits.flatMap((u) => (u.kind === "group" ? u.children : [u]))
        .filter((row) => selQ.has(row.id) && row.status === "published").length;
  const doRestore = async (kind: "question" | "group", id: number, code: string) => {
    try {
      const r = kind === "group" ? await restoreGroup(id) : await restoreQuestion(id);
      notify(`已恢复 ${code}（回到删除前状态「${STATUS_LABEL[r.status] || r.status}」${kind === "group" ? `，连带子题 ${(r as any).restored_children ?? 0} 道` : ""}）。`);
      await load(); onChanged();
    } catch (e) { fail("恢复失败：" + (e as Error).message); }
  };
  const doBatchPublish = async () => {
    setPublishing(true);
    try {
      const r = await batchPublish([...selQ], [...selG]);
      setConfirmPublish(false);
      clearSelection();
      notify(`批量发布完成：发布 ${r.published_groups} 组复合题、${r.published_questions} 道题`
        + (r.cascaded_children ? `（含组连带子题 ${r.cascaded_children} 道）` : "")
        + ((r.published_knowledge || r.published_tags) ? `；关联知识点/标签同步发布 ${(r.published_knowledge || 0) + (r.published_tags || 0)} 个` : "")
        + (r.skipped ? `；跳过已发布/不存在 ${r.skipped} 项` : "") + "。");
      await load(); onChanged();
    } catch (e) { fail("批量发布失败：" + (e as Error).message); }
    finally { setPublishing(false); }
  };
  const selCheckbox = (checked: boolean, onChange: () => void, label: string) => (
    <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} title={label}
      className="h-4 w-4 cursor-pointer accent-[#1677ff]" />
  );

  const setOpt = (i: number, patch: Partial<QuestionInput["options"][number]>) =>
    setForm((f) => ({ ...f, options: f.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) }));
  const toggleKp = (id: number, on: boolean) =>
    setForm((f) => ({ ...f, knowledge_ids: on ? [...f.knowledge_ids, id] : f.knowledge_ids.filter((x) => x !== id) }));

  const showForm = creating || editing;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 px-1">
        <span className="text-[14px] font-semibold">题目管理</span>
        <span className="text-xs text-muted">手动纠错入口：可增删改查；批量录题仍发材料给 Muse 对话录入</span>
        <span className="flex-1" />
        <IconButton icon="plus" label="新增题目" variant="primary" onClick={openCreate} />
      </div>
      <FilterPanel
        catalog={meta?.catalog ?? []}
        activeSubject={subjects.find((n) => String(n.id) === subjectId)?.name ?? (profile?.configured ? profile.subject || undefined : undefined)}
        activeGrade={(meta?.catalog ?? []).find((n) => String(n.id) === gradeId)?.name ?? (profile?.configured ? profile.grade || undefined : undefined)}
        onPickSubject={(n) => pickSubject(String(n.id))}
        onPickGrade={(n) => pickGrade(String(n.id))}
        subjectRowExtra={
          <span className="flex items-center gap-2 text-xs text-muted" aria-label="状态行色图例">
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-line bg-[#f4fbf4]" />已发布</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-line bg-[#fffbeb]" />待审</span>
            <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-line bg-[#f3f4f6]" />已退役</span>
          </span>
        }
        gradeRowExtra={volumes.length > 0 && <>
          <span className="ml-3 w-10 shrink-0 text-[13px] text-muted">册别</span>
          {volumes.map((n) => (
            <Chip key={n.id} label={n.name} active={String(n.id) === bookId} onClick={() => pickBook(String(n.id))} />
          ))}
        </>}
        qtype={qtype} onQtype={setQtype} qtypes={meta?.qtypes ?? []}
        diff={diff} onDiff={setDiff}
        kp={kp} onKp={setKp} knowledge={filterKnowledge}
        tag={tag} onTag={setTag} tags={(meta?.tag_counts ?? []).map((t) => t.name)}
        section={section} onSection={setSection} sections={meta?.sections ?? []}
        q={q} onQ={setQ}
        onSearch={() => load()}
        onReset={resetFilters}
        row3Extra={<>
          <label className="flex items-center gap-1.5 text-[13px] text-muted">目录
            <Select value={catalog} onChange={(e) => setCatalog(e.target.value)} aria-label="目录筛选" className="max-w-44">
              <option value="">全部（本册）</option>
              {scopedCatalogOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </Select></label>
          <label className="flex items-center gap-1.5 text-[13px] text-muted">状态
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="状态筛选">
              <option value="">全部</option>
              {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              <option value="deleted">已删除（回收站）</option>
            </Select></label>
        </>}
      />

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6"
          role="dialog" aria-modal="true" aria-label={editing ? `编辑题目 ${editing.code}` : "新增题目"}
          onClick={closeForm}>
        <Card className="w-full max-w-4xl px-3 py-2.5 shadow-xl" >
          <div onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold">{editing ? `编辑 ${editing.code}` : "新增题目"}</span>
            {editing && <span className="text-xs text-muted">保存后已入试卷的快照不变；旧版留修订记录</span>}
            <span className="flex-1" />
            <IconButton icon="x" label="取消（不保存）" variant="quiet" onClick={closeForm} />
            <IconButton icon={saving ? "loader" : "save"} label={saving ? "保存中…" : "保存"} variant="primary" disabled={saving} onClick={save} />
          </div>
          {editing?.material && (
            <div className="mt-2 border-l-2 border-line pl-3">
              <p className="text-xs font-medium text-muted">
                关联材料{editing.material.title ? `：${editing.material.title}` : ""}（只读，材料由 Muse 统一维护，避免改一题影响同材料其他题）
              </p>
              <MaterialBody material={editing.material} showTitle={false} className="mt-1" />
            </div>
          )}
          <div className="mt-2 grid gap-2 lg:grid-cols-2">
            <label className="text-xs text-muted">题干 *
              <textarea value={form.stem_text} onChange={(e) => setForm({ ...form, stem_text: e.target.value })}
                className="mt-0.5 h-20 w-full rounded border border-line px-2.5 py-1.5 text-[13px] text-ink" placeholder="输入题干" />
            </label>
            <label className="text-xs text-muted">参考答案
              <textarea value={form.answer_text} onChange={(e) => setForm({ ...form, answer_text: e.target.value })}
                className="mt-0.5 h-20 w-full rounded border border-line px-2.5 py-1.5 text-[13px] text-ink" placeholder="选择题填选项字母，如 C" />
            </label>
            <label className="text-xs text-muted lg:col-span-2">解析 / 评分要点
              <textarea value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })}
                className="mt-0.5 h-14 w-full rounded border border-line px-2.5 py-1.5 text-[13px] text-ink" />
            </label>
          </div>
          <div className="mt-2">
            <p className="text-xs text-muted">选项（无选项的题型可留空；勾选为正确答案）</p>
            <div className="mt-1 grid gap-1.5 md:grid-cols-2">
              {form.options.map((o, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <Input value={o.label} onChange={(e) => setOpt(i, { label: e.target.value })} className="w-11 px-1.5 text-center" aria-label="选项标号" />
                  <Input value={o.content_text} onChange={(e) => setOpt(i, { content_text: e.target.value })} className="flex-1" placeholder={`选项 ${o.label} 内容`} />
                  <label className="flex items-center gap-1 text-xs whitespace-nowrap">
                    <input type="checkbox" checked={!!o.is_correct} onChange={(e) => setOpt(i, { is_correct: e.target.checked ? 1 : 0 })} className="accent-[#1677ff]" />正确
                  </label>
                  <IconButton icon="x" label="删除选项" variant="quiet" onClick={() => setForm((f) => ({ ...f, options: f.options.filter((_, j) => j !== i) }))} />
                </div>
              ))}
            </div>
            <IconButton icon="plus" label="加一个选项" variant="quiet" className="mt-1" onClick={() => setForm((f) => ({ ...f, options: [...f.options, { label: "ABCDEFGH"[f.options.length] || String(f.options.length + 1), content_text: "", is_correct: 0 }] }))} />
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted">题型
              <Select value={form.qtype} onChange={(e) => setForm({ ...form, qtype: e.target.value })} className="mt-0.5 block w-28">
                {[...new Set([...Object.keys(QTYPE_LABELS), ...(meta?.qtypes ?? []), form.qtype].filter((t) => t && t !== "composite"))].map((t) => (
                  <option key={t} value={t}>{qtypeLabel(t)}</option>
                ))}
              </Select>
            </label>
            <label className="text-xs text-muted">板块
              <Select value={form.section_id ?? ""} onChange={(e) => setForm({ ...form, section_id: e.target.value ? +e.target.value : null })} className="mt-0.5 block w-28">
                <option value="">（未定）</option>
                {(meta?.sections ?? []).map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
              </Select>
            </label>
            <label className="text-xs text-muted">难度（1–5）
              <Select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: +e.target.value })} className="mt-0.5 block">
                {[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{d}{d <= 2 ? " 基础" : d === 3 ? " 提升" : " 拓展"}</option>)}
              </Select>
            </label>
            <label className="text-xs text-muted">能力层级
              <Input value={form.ability_level} onChange={(e) => setForm({ ...form, ability_level: e.target.value })} className="mt-0.5 block w-24" list="ability-list" />
              <datalist id="ability-list">{ABILITIES.map((t) => <option key={t} value={t} />)}</datalist>
            </label>
            <label className="text-xs text-muted">默认分值
              <Input type="number" min={0} value={form.default_score} onChange={(e) => setForm({ ...form, default_score: +e.target.value })} className="mt-0.5 block w-20" />
            </label>
            <label className="text-xs text-muted">预计分钟
              <Input type="number" min={0} value={form.est_minutes ?? ""} onChange={(e) => setForm({ ...form, est_minutes: e.target.value === "" ? null : +e.target.value })} className="mt-0.5 block w-20" />
            </label>
            <label className="text-xs text-muted">状态
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="mt-0.5 block">
                {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </label>
            <label className="min-w-56 flex-1 text-xs text-muted">目录归属（课文 / 单元）
              <Select value={form.catalog_node_id ?? ""} onChange={(e) => {
                  const cid = e.target.value ? +e.target.value : null;
                  const dom = domainOf(cid);
                  setForm({ ...form, catalog_node_id: cid,
                    knowledge_ids: form.knowledge_ids.filter((id) =>
                      (meta?.knowledge ?? []).some((k) => k.id === id && k.domain_catalog_id === dom)) });
                }} className="mt-0.5 block w-full">
                <option value="">（未归类）</option>
                {catalogOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Select>
            </label>
            <label className="min-w-44 flex-1 text-xs text-muted">标签（顿号分隔）
              <Input value={tagsText} onChange={(e) => setTagsText(e.target.value)} className="mt-0.5 block w-full" placeholder="优先复用已有标签，如：易错、期末重点" list="tag-list" />
              <datalist id="tag-list">{(meta?.tag_counts ?? []).map((t) => <option key={t.name} value={t.name} label={t.status === "draft" ? "待发布" : undefined} />)}</datalist>
            </label>
            <label className="min-w-36 flex-1 text-xs text-muted">来源备注
              <Input value={form.source_ref} onChange={(e) => setForm({ ...form, source_ref: e.target.value })} className="mt-0.5 block w-full" placeholder="如：手动纠错" />
            </label>
          </div>
          <div className="mt-2">
            <p className="text-xs text-muted">
              知识点{formDomain ? `（本域「${formDomainLabel}」词表，域间独立）` : "（请先选目录归属，知识点按所属域显示）"}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {domainKnowledge.map((k) => (
                <label key={k.id} className="flex cursor-pointer items-center gap-1 text-[13px]">
                  <input type="checkbox" checked={form.knowledge_ids.includes(k.id)}
                    onChange={(e) => toggleKp(k.id, e.target.checked)} className="accent-[#1677ff]" />
                  {k.name}{k.status === "draft" && <span className="text-xs text-[#b45309]">待发布</span>}
                </label>
              ))}
              {formDomain && domainKnowledge.length === 0 &&
                <span className="text-[13px] text-muted">本域暂无知识点，可在「标签管理」页按域新增，或对话告诉 Muse 录题时提炼。</span>}
              {!formDomain && <span className="text-[13px] text-muted">未选目录时不显示知识点，避免跨域挂词。</span>}
            </div>
            {strayKnowledge.length > 0 && (
              <p className="mt-1 text-xs text-cinnabar">
                已选知识点 {strayKnowledge.map((k) => `「${k.name}」`).join("、")} 不属于当前域，保存会被拦截，请取消勾选或改目录。
                {strayKnowledge.map((k) => (
                  <IconButton key={k.id} icon="x" label={`取消勾选「${k.name}」`} variant="quiet" onClick={() => toggleKp(k.id, false)} />
                ))}
              </p>
            )}
          </div>
          <div className="mt-3 flex justify-end gap-1.5 border-t border-line/70 pt-2.5">
            <IconButton icon="x" label="取消（不保存）" variant="quiet" onClick={closeForm} />
            <IconButton icon={saving ? "loader" : "save"} label={saving ? "保存中…" : "保存"} variant="primary" disabled={saving} onClick={save} />
          </div>
          </div>
        </Card>
        </div>
      )}

      {editingGroup && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6"
          role="dialog" aria-modal="true" aria-label={`编辑复合题 ${editingGroup.code}`}
          onClick={() => setEditingGroup(null)}>
          <Card className="w-full max-w-4xl px-3 py-2.5 shadow-xl">
            <div onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold">编辑复合题 {editingGroup.code}</span>
                <span className="text-xs text-muted">含 {editingGroup.child_count} 小题 · 共 {editingGroup.total_score} 分；已入试卷快照不变</span>
                <span className="flex-1" />
                <IconButton icon="x" label="取消（不保存）" variant="quiet" onClick={() => setEditingGroup(null)} />
                <IconButton icon={saving ? "loader" : "save"} label={saving ? "保存中…" : "保存"} variant="primary" disabled={saving} onClick={saveGroup} />
              </div>
              {editingGroup.material && (
                <div className="mt-2 border-l-2 border-line pl-3">
                  <p className="text-xs font-medium text-muted">关联材料{editingGroup.material.title ? `：${editingGroup.material.title}` : ""}（只读，材料由 Muse 统一维护）</p>
                  <MaterialBody material={editingGroup.material} showTitle={!isDuplicateTitle(editingGroup.material.title, groupForm.title)} className="mt-1" />
                </div>
              )}
              <div className="mt-2 grid gap-2 lg:grid-cols-2">
                <label className="text-xs text-muted">复合题标题
                  <Input value={groupForm.title} onChange={(e) => setGroupForm({ ...groupForm, title: e.target.value })} className="mt-0.5 block w-full" />
                </label>
                <label className="text-xs text-muted">主题干 / 共同指令
                  <Input value={groupForm.stem_text} onChange={(e) => setGroupForm({ ...groupForm, stem_text: e.target.value })} className="mt-0.5 block w-full" placeholder="可空，材料本身即主题干时留空" />
                </label>
                <label className="text-xs text-muted">状态（改组状态同步全部小题）
                  <Select value={groupForm.status} onChange={(e) => setGroupForm({ ...groupForm, status: e.target.value })} className="mt-0.5 block">
                    {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </label>
                <label className="text-xs text-muted">整体难度（{editingGroup.difficulty_override != null ? "手动" : "自动"}）
                  <Select value={groupForm.difficulty_override ?? ""} aria-label="复合题整体难度"
                    onChange={(e) => setGroupForm({ ...groupForm, difficulty_override: e.target.value === "" ? null : +e.target.value })}
                    className="mt-0.5 block">
                    <option value="">自动（按小题分值加权，当前 {editingGroup.difficulty_auto ?? editingGroup.difficulty ?? 3}）</option>
                    {[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>手动 {d}{d <= 2 ? " 基础" : d === 3 ? " 提升" : " 拓展"}</option>)}
                  </Select>
                </label>
                <label className="text-xs text-muted">目录归属
                  <Select value={groupForm.catalog_node_id ?? ""} onChange={(e) => setGroupForm({ ...groupForm, catalog_node_id: e.target.value ? +e.target.value : null })} className="mt-0.5 block w-full">
                    <option value="">（未归类）</option>
                    {catalogOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </Select>
                </label>
                <label className="text-xs text-muted">标签（顿号分隔）
                  <Input value={groupTagsText} onChange={(e) => setGroupTagsText(e.target.value)} className="mt-0.5 block w-full" list="tag-list" />
                </label>
                <label className="text-xs text-muted">来源备注
                  <Input value={groupForm.source_ref} onChange={(e) => setGroupForm({ ...groupForm, source_ref: e.target.value })} className="mt-0.5 block w-full" />
                </label>
              </div>
              <div className="mt-2">
                <p className="text-xs text-muted">小题顺序（小题内容点列表里每题的「编辑」单独改；这里只调顺序）</p>
                <ul className="mt-1 divide-y divide-line/60">
                  {groupForm.child_ids.map((cid, idx) => {
                    const child = editingGroup.children.find((x) => x.id === cid);
                    return (
                      <li key={cid} className="flex items-center gap-2 py-1.5 text-[13px]">
                        <span className="font-semibold">（{idx + 1}）</span>
                        <span className="font-song font-semibold">{child?.code || cid}</span>
                        <span className="min-w-0 flex-1 truncate">{child?.stem_text || ""}</span>
                        <IconButton icon="arrowUp" label="上移" variant="quiet" onClick={() => moveChild(idx, -1)} />
                        <IconButton icon="arrowDown" label="下移" variant="quiet" onClick={() => moveChild(idx, 1)} />
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="mt-3 flex justify-end gap-1.5 border-t border-line/70 pt-2.5">
                <IconButton icon="x" label="取消（不保存）" variant="quiet" onClick={() => setEditingGroup(null)} />
                <IconButton icon={saving ? "loader" : "save"} label={saving ? "保存中…" : "保存"} variant="primary" disabled={saving} onClick={saveGroup} />
              </div>
            </div>
          </Card>
        </div>
      )}

      {status === "deleted" && (<>
        <Pagination total={recycleUnits.length} page={managePagination.page} pageSize={managePagination.pageSize}
          onPage={managePagination.setPage} onPageSize={managePagination.setPageSize} />
        <Card className="overflow-x-auto">
          <p className="px-2.5 pt-2 text-xs text-muted">回收站：软删题目可恢复（回到删除前状态，编号不变）；删除超过 7 天的由每月定时任务自动清理，试卷快照不受影响。</p>
          <table className="w-full min-w-[760px] text-[13px]">
            <thead><tr className="border-b border-line bg-[#fafbfc] text-left text-muted">
              <th className="px-2.5 py-1.5 font-medium">编号</th><th className="px-2.5 py-1.5 font-medium">题干</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">原状态</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">删除时间</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">操作</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="px-2.5 py-3 text-muted">加载中…</td></tr>}
              {!loading && recycle && recycleUnits.length === 0 &&
                <tr><td colSpan={5} className="px-2.5 py-3 text-muted">回收站是空的。</td></tr>}
              {pagedRecycle.filter((u) => u.kind === "group").map(({ g }: any) => (
                <Fragment key={`rg-${g.id}`}>
                  <tr className="border-b border-line/60 bg-[#f3f4f6] text-muted">
                    <td className="px-2.5 py-1.5 font-semibold whitespace-nowrap">{g.code}</td>
                    <td className="max-w-[380px] px-2.5 py-1.5"><span className="line-clamp-2">{g.title || "复合题"}（含 {g.child_count} 小题）</span></td>
                    <td className="px-2.5 py-1.5 whitespace-nowrap">{STATUS_LABEL[g.status || ""] || g.status}</td>
                    <td className="px-2.5 py-1.5 whitespace-nowrap">{(g.deleted_at || "").slice(0, 16).replace("T", " ")}</td>
                    <td className="px-2.5 py-1.5"><Button variant="ghost" onClick={() => doRestore("group", g.id, g.code)}>恢复整组</Button></td>
                  </tr>
                  {(g.children || []).map((ch: any) => (
                    <tr key={ch.id} className="border-b border-line/60 bg-[#f3f4f6] text-muted">
                      <td className="px-2.5 py-1.5 pl-6 whitespace-nowrap">{ch.code}</td>
                      <td className="max-w-[380px] px-2.5 py-1.5"><span className="line-clamp-1">{ch.stem_text}</span></td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{STATUS_LABEL[ch.status || ""] || ch.status}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{(ch.deleted_at || "").slice(0, 16).replace("T", " ")}</td>
                      <td className="px-2.5 py-1.5 text-xs">随整组恢复</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              {pagedRecycle.filter((u) => u.kind === "single").map(({ row }: any) => (
                <tr key={row.id} className="border-b border-line/60 bg-[#f3f4f6] text-muted">
                  <td className="px-2.5 py-1.5 font-semibold whitespace-nowrap">{row.code}</td>
                  <td className="max-w-[380px] px-2.5 py-1.5"><span className="line-clamp-2">{row.stem_text}</span></td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">{STATUS_LABEL[row.status || ""] || row.status}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">{(row.deleted_at || "").slice(0, 16).replace("T", " ")}</td>
                  <td className="px-2.5 py-1.5"><Button variant="ghost" onClick={() => doRestore("question", row.id, row.code)}>恢复</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Pagination total={recycleUnits.length} page={managePagination.page} pageSize={managePagination.pageSize}
          onPage={managePagination.setPage} onPageSize={managePagination.setPageSize} />
      </>)}
      {status !== "deleted" && selTotal > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary-soft px-2.5 py-1.5 text-[13px]" role="region" aria-label="批量发布操作条">
          <span>已选 <b>{selTotal}</b> 项（单题 {selSingles}、复合题 {selG.size}、子题 {selChildren}）</span>
          {selG.size > 0 && <span className="text-xs text-muted">复合题整组发布会连带全部子题一起发布</span>}
          <span className="flex-1" />
          {!allFilteredSelected && (
            <Button variant="ghost" onClick={selectAllFiltered} disabled={publishing}>
              全选当前筛选全部（{totalUnits}）
            </Button>
          )}
          <Button onClick={() => setConfirmPublish(true)} disabled={publishing}>
            <Icon name="check" size={15} />一键批量发布
          </Button>
          <Button variant="ghost" onClick={clearSelection} disabled={publishing}>取消选择</Button>
        </div>
      )}
      {confirmPublish && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6"
          role="dialog" aria-modal="true" aria-label="确认批量发布" onClick={() => !publishing && setConfirmPublish(false)}>
          <Card className="w-full max-w-md px-3 py-2.5 shadow-xl">
            <div onClick={(e) => e.stopPropagation()}>
              <p className="text-[14px] font-semibold">确认批量发布？</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px]">
                <li>将发布 <b>{selG.size}</b> 组复合题、<b>{selSingles + selChildren}</b> 道勾选题（单题 {selSingles}、子题 {selChildren}）</li>
                {selG.size > 0 && <li>复合题整组发布会连带全部子题一起发布{cascadeKids.length ? `，另连带未勾选子题 ${cascadeKids.length} 道` : ""}</li>}
                {selChildren > 0 && <li>单独勾选的子题只发布子题本身，不改变所属复合题状态</li>}
                {alreadyPublished > 0 && <li>其中 {alreadyPublished} 项已是已发布状态，将自动跳过</li>}
              </ul>
              <div className="mt-3 flex justify-end gap-1.5 border-t border-line/70 pt-2.5">
                <Button variant="ghost" onClick={() => setConfirmPublish(false)} disabled={publishing}>取消</Button>
                <Button onClick={doBatchPublish} disabled={publishing}>
                  <Icon name={publishing ? "loader" : "check"} size={15} />{publishing ? "发布中…" : "确认发布"}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {status !== "deleted" && <div className="flex flex-wrap items-center gap-2 px-1">
        <div className="min-w-0 flex-1">
          <Pagination total={totalUnits} page={managePagination.page} pageSize={managePagination.pageSize}
            onPage={managePagination.setPage} onPageSize={managePagination.setPageSize} />
        </div>
        {totalUnits > pagedUnits.length && !allFilteredSelected && (
          <Button variant="ghost" className="px-2 py-0.5 text-[13px]" onClick={selectAllFiltered}>
            全选当前筛选全部（{totalUnits}）
          </Button>
        )}
      </div>}
      {status !== "deleted" && <Card className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-[13px]">
          <thead>
            <tr className="border-b border-line bg-[#fafbfc] text-left text-muted">
              <th className="w-9 px-2.5 py-1.5">
                <input type="checkbox" checked={allUnitsSelected} disabled={pagedUnits.length === 0}
                  ref={(el) => { if (el) el.indeterminate = someUnitsSelected && !allUnitsSelected; }}
                  onChange={toggleSelectAll} aria-label="全选当前页（复合题整组与单题）"
                  title="全选当前页（复合题整组与单题，不重复计子题；跨页勾选保留）"
                  className="h-4 w-4 cursor-pointer accent-[#1677ff]" />
              </th>
              <th className="px-2.5 py-1.5 font-medium">编号</th>
              <th className="px-2.5 py-1.5 font-medium">题干</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">目录</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">题型</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">难度</th>
              <th className="px-2.5 py-1.5 font-medium">知识点 / 标签</th>
              <th className="px-2.5 py-1.5 font-medium whitespace-nowrap">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={8} className="px-2.5 py-3 text-muted">加载中…</td></tr>}
            {!loading && units.length === 0 && <tr><td colSpan={8} className="px-2.5 py-3 text-muted">暂无题目，换个筛选条件试试。</td></tr>}
            {pagedUnits.map((unit) => unit.kind === "group" ? (
              <Fragment key={`g-${unit.id}`}>
                <tr className={`border-b border-line/60 ${statusRowClass(unit.status)}`}>
                  <td className="px-2.5 py-1.5">{selCheckbox(selG.has(unit.id), () => toggleSelG(unit.id), `勾选复合题 ${unit.code} 整组批量发布`)}</td>
                  <td className="px-2.5 py-1.5 font-song font-semibold whitespace-nowrap">{unit.code}</td>
                  <td className="max-w-[380px] px-2.5 py-1.5">
                    <span className="flex items-center gap-1.5">
                      <span className="line-clamp-2 font-medium">{unit.title || unit.stem_text || "复合题"}</span>
                      {unit.matched_count != null && unit.matched_count < unit.child_count && (
                        <span className="shrink-0 text-xs text-cinnabar">命中 {unit.matched_count}/{unit.child_count}</span>
                      )}
                    </span>
                    <span className="block text-xs text-muted">含 {unit.child_count} 小题 · 共 {unit.total_score} 分</span>
                    {unit.material?.title && !isDuplicateTitle(unit.material.title, unit.title) && (
                      <span className="block truncate text-xs text-muted">材料：{unit.material.title}</span>
                    )}
                  </td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">{catalogFullName(unit.catalog_node_id, unit.catalog_name)}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">复合题</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap"><DifficultyTag difficulty={unit.difficulty} label={unit.difficulty_label} /></td>
                  <td className="px-2.5 py-1.5">
                    <span className="flex flex-wrap gap-1"><TagList max={3} items={[...unit.knowledge.map((k) => ({ label: k })), ...(unit.tags || []).map((t) => ({ label: t, tone: "warn" as const }))]} /></span>
                  </td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">
                    <span className="flex flex-row items-center gap-1.5">
                      <IconButton icon={isGroupOpen(unit.id) ? "chevronUp" : "chevronDown"}
                        label={isGroupOpen(unit.id) ? "收起小题" : `展开 ${unit.child_count} 小题`}
                        aria-expanded={isGroupOpen(unit.id)} onClick={() => toggleGroupOpen(unit.id)} />
                      <SourceButton kind="group" id={unit.id} hasSource={unit.has_source} notify={notify} fail={fail} />
                      <IconButton icon="pencil" label="编辑整组" onClick={() => openEditGroup(unit)} />
                      <IconButton icon="trash" label="删除整组" variant="danger" onClick={() => delGroup(unit)} />
                    </span>
                  </td>
                </tr>
                {isGroupOpen(unit.id) && (
                  <>
                    {unit.material && (
                      <tr className={`border-b border-line/60 ${statusRowClass(unit.status)}`}>
                        <td colSpan={8} className="px-3 py-2">
                          <MaterialBody material={unit.material} showTitle={!isDuplicateTitle(unit.material.title, unit.title)} />
                        </td>
                      </tr>
                    )}
                    {unit.children.map((row, idx) => (
                      <tr key={row.id} className={`border-b border-line/60 ${statusRowClass(row.status)} ${(unit.matched_child_ids || []).includes(row.id) && (unit.matched_count ?? unit.child_count) < unit.child_count ? "shadow-[inset_3px_0_0_#e8c87a]" : ""}`}>
                        <td className="px-2.5 py-1.5 pl-5">{selCheckbox(selQ.has(row.id), () => toggleSelQ(row.id), `勾选子题 ${row.code} 批量发布`)}</td>
                        <td className="px-2.5 py-1.5 pl-6 font-song font-semibold whitespace-nowrap">{row.sub_label || `（${idx + 1}）`} {row.code}</td>
                        <td className="max-w-[380px] px-2.5 py-1.5"><span className="line-clamp-2">{row.stem_text}</span></td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">{catalogFullName(row.catalog_node_id, row.catalog_name)}</td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">{qtypeLabel(row.qtype)}</td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap"><DifficultyTag q={row} /></td>
                        <td className="px-2.5 py-1.5">
                          <span className="flex flex-wrap gap-1"><TagList max={3} items={[...row.knowledge.map((k) => ({ label: k })), ...(row.tags || []).map((t) => ({ label: t, tone: "warn" as const }))]} /></span>
                        </td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">
                          <span className="flex flex-row items-center gap-1.5">
                            <SourceButton kind="question" id={row.id} hasSource={row.has_source} notify={notify} fail={fail} />
                            <IconButton icon="pencil" label="编辑小题" onClick={() => openEdit(row)} />
                            <IconButton icon="out" label="移出整组（保留为单题）" onClick={() => removeChild(unit, row)} />
                            <IconButton icon="trash" label="删除小题" variant="danger" onClick={() => del(row)} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </Fragment>
            ) : (
              <Fragment key={unit.id}>
              <tr className={`border-b border-line/60 ${statusRowClass(unit.status)}`}>
                <td className="px-2.5 py-1.5">{selCheckbox(selQ.has(unit.id), () => toggleSelQ(unit.id), `勾选题目 ${unit.code} 批量发布`)}</td>
                <td className="px-2.5 py-1.5 font-song font-semibold whitespace-nowrap">{unit.code}</td>
                <td className="max-w-[380px] px-2.5 py-1.5">
                  {unit.material?.title && (
                    <span className="mb-0.5 block truncate text-xs text-muted">{unit.material.title}</span>
                  )}
                  <span className="line-clamp-2">{unit.stem_text}</span>
                </td>
                <td className="px-2.5 py-1.5 whitespace-nowrap">{catalogFullName(unit.catalog_node_id, unit.catalog_name)}</td>
                <td className="px-2.5 py-1.5 whitespace-nowrap">{qtypeLabel(unit.qtype)}</td>
                <td className="px-2.5 py-1.5 whitespace-nowrap"><DifficultyTag q={unit} /></td>
                <td className="px-2.5 py-1.5">
                  <span className="flex flex-wrap gap-1"><TagList max={3} items={[...unit.knowledge.map((k) => ({ label: k })), ...(unit.tags || []).map((t) => ({ label: t, tone: "warn" as const }))]} /></span>
                </td>
                <td className="px-2.5 py-1.5 whitespace-nowrap">
                  <span className="flex flex-row items-center gap-1.5">
                    {unit.material && (
                      <IconButton icon={openMaterialId === unit.id ? "chevronUp" : "book"}
                        label={openMaterialId === unit.id ? "收起材料" : "查看材料"}
                        aria-expanded={openMaterialId === unit.id}
                        onClick={() => setOpenMaterialId(openMaterialId === unit.id ? null : unit.id)} />
                    )}
                    <SourceButton kind="question" id={unit.id} hasSource={unit.has_source} notify={notify} fail={fail} />
                    <IconButton icon="pencil" label="编辑题目" onClick={() => openEdit(unit)} />
                    <IconButton icon="trash" label="删除题目" variant="danger" onClick={() => del(unit)} />
                  </span>
                </td>
              </tr>
              {unit.material && openMaterialId === unit.id && (
                <tr className={`border-b border-line/60 ${statusRowClass(unit.status)}`}>
                  <td colSpan={8} className="px-3 py-2">
                    <MaterialBody material={unit.material} showTitle={false} />
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        <div className="border-t border-line/60 px-2.5 py-1.5">
          <Pagination total={totalUnits} page={managePagination.page} pageSize={managePagination.pageSize}
            onPage={managePagination.setPage} onPageSize={managePagination.setPageSize} />
          <p className="mt-1 text-xs text-muted">
            {matchStats ? `命中 ${matchStats.matched_questions} 小题，分布在 ${matchStats.matched_groups} 道复合题与 ${matchStats.matched_singles} 道单题` : `共 ${rows.length} 题`}
            {status ? "" : "（含待审 / 已退役，软删不显示）"}
          </p>
        </div>
      </Card>}
    </div>
  );
}
