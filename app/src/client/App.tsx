
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BasketItem, CatalogNode, Meta, Paper, Profile, Question, QuestionGroup, QuestionUnit } from "./types";
import {
  addPaperItems, createBackup, createKnowledge, createTag, fetchBackup, fetchBasket, fetchMeta, fetchPapers,
  fetchProfile, fetchQuestions, removePaper, saveBasket, type BackupStatus,
} from "./api";
import QuestionCard, { CompositeCard } from "./components/QuestionCard";
import BasketPanel from "./components/BasketPanel";
import PapersPanel from "./components/PapersPanel";
import QuestionManage from "./components/QuestionManage";
import ApiKeysPanel from "./components/ApiKeysPanel";
import FilterPanel from "./components/FilterPanel";
import ProfilePanel, { resolveProfileBook } from "./components/ProfilePanel";
import Pagination, { usePagination } from "./components/Pagination";
import { Button, Card, IconButton, IconLink, Input, Select, Tag } from "./components/ui";
import { Icon } from "./components/icons";
import { qtypeLabel } from "../shared/qtype";

type View = "home" | "browse" | "papers" | "catalog" | "tags" | "books" | "backup" | "manage" | "apikeys";
const VIEW_LABEL: Record<View, string> = {
  home: "首页", browse: "题库浏览", papers: "我的试卷", catalog: "目录管理",
  tags: "标签管理", books: "教材册管理", backup: "数据备份", manage: "题目管理", apikeys: "API 接口",
};
const BANK_MENU: View[] = ["browse", "manage", "books", "catalog", "tags", "papers"];

interface Filters { catalog: string; kp: string; qtype: string; diff: string; tag: string; q: string; section: string }
const emptyFilters: Filters = { catalog: "", kp: "", qtype: "", diff: "", tag: "", q: "", section: "" };

function childrenOf(catalog: CatalogNode[], parentId: number | null) {
  return catalog.filter((n) => (n.parent_id ?? null) === parentId);
}
function pathOf(catalog: CatalogNode[], id: number): CatalogNode[] {
  const byId = new Map(catalog.map((n) => [n.id, n]));
  const path: CatalogNode[] = [];
  let cur = byId.get(id);
  while (cur) { path.unshift(cur); cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
  return path;
}

function TreeNode({ node, catalog, selected, onSelect, depth }: {
  node: CatalogNode; catalog: CatalogNode[]; selected: string;
  onSelect: (n: CatalogNode) => void; depth: number;
}) {
  const kids = childrenOf(catalog, node.id);
  const [open, setOpen] = useState(true); // 默认全部展开
  const active = selected === String(node.id);
  return (
    <div>
      <div
        className={`flex cursor-pointer items-center gap-1 rounded px-1.5 py-[3px] text-[13px] leading-5 hover:bg-primary-soft ${active ? "bg-primary-soft font-medium text-primary" : ""}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        onClick={() => onSelect(node)}
        title={node.name}
      >
        {kids.length > 0 ? (
          <button
            className="flex w-4 shrink-0 cursor-pointer justify-center text-muted"
            aria-label={open ? "收起" : "展开"}
            title={open ? "收起" : "展开"}
            onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
          ><Icon name={open ? "chevronDown" : "chevronRight"} size={12} /></button>
        ) : <span className="w-4 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        {!!node.question_count && <span className="shrink-0 text-xs text-muted">{node.question_count}</span>}
      </div>
      {open && kids.map((k) => (
        <TreeNode key={k.id} node={k} catalog={catalog} selected={selected} onSelect={onSelect} depth={depth + 1} />
      ))}
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[13px] select-none">
      {label}
      <button
        role="switch" aria-checked={on} aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-primary" : "bg-[#c9d1dd]"}`}
      >
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export default function App() {
  const [view, setView] = useState<View>("browse");
  const [tabs, setTabs] = useState<View[]>(["home", "browse"]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [units, setUnits] = useState<QuestionUnit[]>([]);
  const [totalUnits, setTotalUnits] = useState(0);
  const [matchStats, setMatchStats] = useState<{ matched_questions: number; matched_groups: number; matched_singles: number; units: number } | null>(null);
  const [onlyMatched, setOnlyMatched] = useState(false);
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [backup, setBackup] = useState<BackupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [inserting, setInserting] = useState(false);
  const [targetPaperId, setTargetPaperId] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [showAnswers, setShowAnswers] = useState(false);
  const [onlyCurrentBook, setOnlyCurrentBook] = useState(false);
  const [bookId, setBookId] = useState("");
  const [topQ, setTopQ] = useState("");
  const [newKpName, setNewKpName] = useState("");
  const [newKpDomain, setNewKpDomain] = useState("");
  const [newTagName, setNewTagName] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileVersion, setProfileVersion] = useState(0); // 保存个人信息后递增，管理页据此重新默认选中
  // 个人信息默认选中（科目/年级无目录节点时仅 chips 高亮展示）；手动改筛选即清除，以手动为准
  const [profileDefault, setProfileDefault] = useState<{ subject: string; grade: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 分页：筛选后题目单元（复合题整组算 1 单元）；筛选/搜索/目录/册别变化回到第 1 页
  const browsePagination = usePagination(totalUnits, JSON.stringify(filters) + "|" + bookId + "|" + onlyMatched);
  const pagedUnits = units; // 后端分页：units 即当前页

  const catalog = useMemo(() => meta?.catalog ?? [], [meta]);
  const subjects = useMemo(() => catalog.filter((n) => n.node_type === "subject"), [catalog]);
  const grades = useMemo(() => catalog.filter((n) => n.node_type === "grade"), [catalog]);
  const volumes = useMemo(() => catalog.filter((n) => n.node_type === "volume"), [catalog]);
  const selectedPath = filters.catalog ? pathOf(catalog, +filters.catalog) : [];
  const activeSubject = selectedPath.find((n) => n.node_type === "subject")?.name;
  const activeGrade = selectedPath.find((n) => n.node_type === "grade")?.name;

  const loadQuestions = useCallback(async (f: Filters, page = 1, pageSize = browsePagination.pageSize) => {
    const d = await fetchQuestions(new URLSearchParams({ ...f, page: String(page), page_size: String(pageSize) }));
    setQuestions(d.questions);
    setUnits(d.units || d.questions);
    setTotalUnits(d.stats?.units ?? (d.units || []).length);
    setMatchStats(d.stats || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browsePagination.pageSize]);
  const loadPapers = useCallback(async () => setPapers((await fetchPapers()).papers), []);

  useEffect(() => {
    (async () => {
      try {
        const [m, b, pf] = await Promise.all([fetchMeta(), fetchBasket(), fetchProfile().catch(() => null)]);
        setMeta(m);
        const prof = pf?.profile ?? null;
        setProfile(prof);
        setBasket(b.items.map((i) => ({ ...i, kind: i.kind || (i.group_id ? "group" : "single"), section: i.section || (i.group_id ? "阅读题" : "题目") })));
        const vols = m.catalog.filter((n) => n.node_type === "volume");
        // 首次进入默认选中个人信息配置的科目/年级/册别（站长 2026-12-20 定）；未配置保持现有默认
        const def = resolveProfileBook(m.catalog, prof);
        if (prof?.configured) setProfileDefault({ subject: prof.subject, grade: prof.grade });
        if (def) {
          setBookId(def.bookId);
          const f = { ...emptyFilters, catalog: def.bookId };
          setFilters(f);
          await Promise.all([loadQuestions(f, 1), loadPapers()]);
        } else {
          if (vols.length) setBookId(String(vols[0].id));
          await Promise.all([loadQuestions(emptyFilters, 1), loadPapers()]);
        }
      } catch (e) {
        setError("加载失败：" + (e as Error).message);
      } finally { setLoading(false); }
    })();
  }, [loadQuestions, loadPapers]);

  const browsePageRef = useRef("");
  useEffect(() => {
    const key = browsePagination.page + "/" + browsePagination.pageSize;
    if (browsePageRef.current === key) return;
    const first = browsePageRef.current === "";
    browsePageRef.current = key;
    if (!first) loadQuestions(filters, browsePagination.page, browsePagination.pageSize).catch((e) => setError("翻页失败：" + e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browsePagination.page, browsePagination.pageSize]);
  useEffect(() => {
    if (view === "backup" && !backup) fetchBackup().then(setBackup).catch((e) => setError("备份状态加载失败：" + e.message));
  }, [view, backup]);

  const applyFilters = (f: Filters, immediate = false) => {
    setProfileDefault(null); // 手动改筛选后以手动为准，不被个人信息覆盖回跳
    setFilters(f);
    if (timer.current) clearTimeout(timer.current);
    const run = () => loadQuestions(f, 1).catch((e) => setError("筛选失败：" + e.message));
    if (immediate) run(); else timer.current = setTimeout(run, 250);
  };
  const onProfileSaved = (prof: Profile) => {
    setProfile(prof);
    setProfileOpen(false);
    setProfileVersion((v) => v + 1);
    const def = resolveProfileBook(catalog, prof);
    if (def) {
      setBookId(def.bookId);
      applyFilters({ ...emptyFilters, catalog: def.bookId }, true);
    } else if (prof.configured) {
      applyFilters(emptyFilters, true);
    }
    if (prof.configured) setProfileDefault({ subject: prof.subject, grade: prof.grade });
    setNotice(`个人信息已保存：${prof.name ? prof.name + "，" : ""}${prof.subject}${prof.grade}${prof.semester}，浏览/管理已按此默认选中。`);
  };
  const go = (v: View) => {
    setView(v); setMenuOpen(false);
    setTabs((t) => (t.includes(v) ? t : [...t, v]));
  };
  const closeTab = (v: View) => {
    setTabs((t) => {
      const next = t.filter((x) => x !== v);
      if (view === v && next.length) setView(next[next.length - 1]);
      return next.length ? next : ["browse"];
    });
  };
  const persist = (items: BasketItem[]) => {
    setBasket(items);
    saveBasket(items).catch((e) => setError("选题篮保存失败：" + e.message));
  };
  const toggle = (q: Question, on: boolean) =>
    persist(on ? [...basket.filter((b) => b.question_id !== q.id),
                  { kind: "single", question_id: q.id, group_id: null, code: q.code, child_ids: [q.id], child_count: 1,
                    parent_group_id: q.group_id ?? null, parent_group_code: q.group_code ?? null,
                    score: q.default_score || 5, section: qtypeLabel(q.qtype) }]
               : basket.filter((b) => b.question_id !== q.id));
  const toggleGroup = (g: QuestionGroup, on: boolean) =>
    persist(on
      ? [...basket.filter((b) => b.group_id !== g.id && !(b.question_id != null && g.child_ids.includes(b.question_id))),
         { kind: "group", question_id: null, group_id: g.id, code: g.code, title: g.title,
           child_ids: g.child_ids, child_count: g.child_count, score: g.total_score, section: "阅读题" }]
      : basket.filter((b) => b.group_id !== g.id));
  const refreshMeta = useCallback(async () => {
    try { setMeta(await fetchMeta()); } catch { /* 统计刷新失败不打断操作 */ }
  }, []);
  const onInsertToPaper = async () => {
    if (!targetPaperId) { setError("请先选择目标试卷（没有试卷先去「我的试卷」新增）"); return; }
    if (!basket.length) { setError("请先勾选题目"); return; }
    setInserting(true);
    try {
      const d = await addPaperItems(+targetPaperId, basket);
      const paper = papers.find((x) => String(x.id) === targetPaperId);
      setNotice(`已插入 ${d.added} 题到「${paper?.title || "试卷"}」${d.skipped ? `，跳过已在卷内的 ${d.skipped} 题` : ""}；卷内共 ${d.item_count} 题，总分 ${d.total_score} 分。`);
      persist([]);
      await Promise.all([loadPapers(), refreshMeta()]);
    } catch (e) { setError("插入失败：" + (e as Error).message); }
    finally { setInserting(false); }
  };
  const goBrowseForPaper = (paper: Paper) => {
    setTargetPaperId(String(paper.id));
    setDrawer(false);
    go("browse");
    setNotice(`正在为「${paper.title}」选题：勾选题目后点「批量插入试卷」。`);
  };
  const onDeletePaper = async (id: number) => {
    await removePaper(id).catch((e) => setError("删除失败：" + e.message));
    await Promise.all([loadQuestions(emptyFilters, 1), loadPapers()]);
  };
  const pickNode = (n: CatalogNode | null) =>
    applyFilters({ ...filters, catalog: n ? String(n.id) : "" }, true);
  const bookLabel = (v: CatalogNode) => pathOf(catalog, v.id).map((n) => n.name).join(" ");
  // 知识点按域划分：浏览页知识点筛选只显示当前册（域）的词表
  const domainKnowledge = (meta?.knowledge ?? []).filter((k) => String(k.domain_catalog_id ?? "") === bookId && k.status !== "draft"); // 浏览筛选只显已发布知识点
  const switchBook = (id: string) => {
    setBookId(id);
    // 切换册别即切换域：目录筛选落到该册，知识点筛选清空（旧域词表不再适用）
    applyFilters({ ...filters, catalog: id, kp: "" }, true);
  };
  const addKnowledge = async (force = false) => {
    const domainId = +(newKpDomain || bookId);
    if (!newKpName.trim() || !domainId) { setError("请填写知识点名称并选择所属域（教材册）"); return; }
    try {
      const d = await createKnowledge(newKpName.trim(), domainId, force);
      setNotice(`已新增知识点「${d.knowledge.name}」（待发布：关联题目发布时同步转正；有界词典请优先复用已有词）。`);
      setNewKpName("");
      await refreshMeta();
    } catch (e) {
      const msg = (e as Error).message;
      if (!force && msg.includes("近似") && confirm(msg + "\n\n仍要新建吗？")) return addKnowledge(true);
      setError(msg);
    }
  };
  const addTag = async (force = false) => {
    if (!newTagName.trim()) { setError("请填写标签名称"); return; }
    try {
      const d = await createTag(newTagName.trim(), force);
      setNotice(d.reused ? `标签「${d.tag.name}」已存在，已复用。` : `已新增标签「${d.tag.name}」（待发布：关联题目发布时同步转正）。`);
      setNewTagName("");
      await refreshMeta();
    } catch (e) {
      const msg = (e as Error).message;
      if (!force && msg.includes("近似") && confirm(msg + "\n\n仍要新建吗？")) return addTag(true);
      setError(msg);
    }
  };

  const navBtn = (label: string, v: View) => (
    <button onClick={() => go(v)}
      className={`rounded px-2.5 py-1 text-[13px] whitespace-nowrap hover:bg-primary-soft hover:text-primary ${view === v ? "font-medium text-primary" : ""}`}>
      {label}
    </button>
  );

  return (
    <div className="min-h-screen">
      {/* 顶栏 */}
      <header className="sticky top-0 z-30 border-b border-line bg-white shadow-[0_1px_4px_rgba(0,21,41,0.06)]">
        <div className="flex h-11 items-center gap-1.5 px-2.5 sm:px-3">
          <div className="flex items-center gap-2.5 pr-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary font-song text-[15px] font-bold text-white">题</span>
            <span className="text-[15px] font-semibold whitespace-nowrap">站长语文题库</span>
            {meta && <Tag>{meta.env === "dev" ? "开发环境" : "生产环境"}</Tag>}
          </div>
          <nav className="hidden items-center gap-0.5 lg:flex">
            {navBtn("首页", "home")}
            {navBtn("仪表盘", "home")}
            <div className="relative">
              <button onClick={() => setMenuOpen(!menuOpen)}
                className={`rounded px-2.5 py-1 text-[13px] whitespace-nowrap hover:bg-primary-soft hover:text-primary ${BANK_MENU.includes(view) ? "font-medium text-primary" : ""}`}>
                题库管理
              </button>
              {menuOpen && (
                <div className="absolute top-full left-0 z-40 mt-1 w-44 rounded-lg border border-line bg-white py-1.5 shadow-lg">
                  {BANK_MENU.map((v) => (
                    <button key={v} onClick={() => go(v)}
                      className={`block w-full px-4 py-2 text-left text-sm hover:bg-primary-soft hover:text-primary ${view === v ? "bg-primary-soft font-medium text-primary" : ""}`}>
                      {VIEW_LABEL[v]}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {navBtn("数据备份", "backup")}
            {navBtn("API 接口", "apikeys")}
          </nav>
          <span className="flex-1" />
          <div className="relative hidden md:block">
            <Input value={topQ} onChange={(e) => setTopQ(e.target.value)} placeholder="搜索题干 / 编号"
              className="w-48 rounded-full py-1 pr-11" aria-label="全局搜索"
              onKeyDown={(e) => { if (e.key === "Enter") { go("browse"); applyFilters({ ...filters, q: topQ }, true); } }} />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded border border-line px-1 text-[11px] text-muted">回车</span>
          </div>
          <span className="relative">
            <IconButton icon="basket" label={`选题篮（已选 ${basket.length} 项）`} variant="quiet" onClick={() => setDrawer(true)} />
            {basket.length > 0 && (
              <span className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-cinnabar px-1 text-[10px] text-white">{basket.length}</span>
            )}
          </span>
          <button type="button" onClick={() => setProfileOpen(true)} title="个人信息"
            aria-label="个人信息"
            className="flex cursor-pointer items-center gap-1.5 rounded-full py-0.5 pr-1 hover:bg-primary-soft">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary font-song text-[13px] font-bold text-white">
              {profile?.name ? profile.name.slice(0, 1) : <Icon name="user" size={15} />}
            </span>
            {profile?.name && <span className="hidden max-w-24 truncate text-[13px] sm:inline">{profile.name}</span>}
          </button>
          <IconLink icon="logout" label="退出登录" variant="quiet" href="/logout" />
        </div>
        {/* 页签栏 */}
        <div className="flex items-center gap-0.5 overflow-x-auto border-t border-line/70 bg-[#fafbfc] px-2.5 py-1">
          {tabs.map((v) => (
            <span key={v} onClick={() => setView(v)}
              className={`flex cursor-pointer items-center gap-1 rounded px-2.5 py-0.5 text-[13px] whitespace-nowrap ${
                view === v ? "bg-primary-soft font-medium text-primary" : "text-muted hover:bg-primary-soft/60"}`}>
              {VIEW_LABEL[v]}
              {tabs.length > 1 && (
                <button aria-label={`关闭${VIEW_LABEL[v]}`} title={`关闭${VIEW_LABEL[v]}`}
                  className="flex cursor-pointer opacity-60 hover:opacity-100"
                  onClick={(e) => { e.stopPropagation(); closeTab(v); }}><Icon name="x" size={12} /></button>
              )}
            </span>
          ))}
          <span className="flex-1" />
          <span className="hidden text-xs text-muted sm:inline">批量录题请对话告诉 Muse；单题纠错在「题目管理」</span>
        </div>
      </header>

      {error && <p className="mx-2.5 mt-2 rounded border border-cinnabar/40 bg-[#fdf0ed] px-3 py-1.5 text-[13px] text-cinnabar sm:mx-3">{error}</p>}
      {notice && <p className="mx-2.5 mt-2 rounded border border-primary/30 bg-primary-soft px-3 py-1.5 text-[13px] sm:mx-3">{notice}</p>}

      <main className="p-2.5 sm:p-3">
        {view === "home" && (
          <div className="space-y-2.5">
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ["题目总数", meta?.stats?.units ?? meta?.stats?.questions ?? "—",
                 `题目单元（复合题 ${meta?.stats?.groups ?? 0} 道 / 小题 ${meta?.stats?.questions ?? 0} 道）`],
                ["我的试卷", papers.length, "草稿与已确认试卷"],
                ["选题篮", basket.length, "当前已选题目"],
                ["阅读材料", meta?.stats?.materials ?? "—", "材料挂小题"],
              ].map(([label, num, sub]) => (
                <Card key={label as string} className="px-3.5 py-3">
                  <p className="text-[13px] text-muted">{label}</p>
                  <p className="mt-0.5 font-song text-[26px] leading-none font-semibold">{num}</p>
                  <p className="mt-1 text-xs text-muted">{sub}</p>
                </Card>
              ))}
            </div>
            <Card className="px-3.5 py-3">
              <h2 className="text-[14px] font-semibold">快捷入口</h2>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button onClick={() => go("browse")}>题库浏览</Button>
                <Button variant="ghost" onClick={() => go("papers")}>我的试卷</Button>
                <Button variant="ghost" onClick={() => go("catalog")}>目录管理</Button>
                <Button variant="ghost" onClick={() => go("manage")}>题目管理</Button>
                <Button variant="ghost" onClick={() => go("backup")}>数据备份</Button>
                <Button variant="ghost" onClick={() => go("apikeys")}>API 接口</Button>
              </div>
              <p className="mt-2.5 text-[13px] leading-6 text-muted">
                站长，流程：先在「我的试卷」新增试卷，再到题库浏览勾选题目批量插入；
                新题目把 PDF / Word 发给 Muse 对话录入，单题出错在「题目管理」手动改；
                试卷确认后对话说一句「导出某份试卷」，即可拿到精修版 Word / PDF。
              </p>
            </Card>
            <PapersPanel papers={papers.slice(0, 5)} compact targetId={targetPaperId} onPickTarget={setTargetPaperId}
              onGoBrowse={goBrowseForPaper} onChanged={loadPapers} onDelete={onDeletePaper}
              notify={setNotice} fail={setError} />
          </div>
        )}

        {view === "browse" && (
          <div className="grid items-start gap-2.5 xl:grid-cols-[260px_1fr]">
            {/* 左侧教材目录 */}
            <Card className="p-2.5 xl:sticky xl:top-[88px]">
              <h2 className="px-1 pb-1.5 text-[14px] font-semibold">教材目录</h2>
              <Select className="w-full" value={bookId} aria-label="选择教材册别"
                onChange={(e) => switchBook(e.target.value)}>
                {volumes.length === 0 && <option value="">（暂无教材册）</option>}
                {volumes.map((v) => <option key={v.id} value={v.id}>{bookLabel(v)}</option>)}
              </Select>
              <div className="mt-1.5 max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
                <div className={`cursor-pointer rounded px-2 py-[5px] text-[13px] hover:bg-primary-soft ${filters.catalog === bookId ? "bg-primary-soft font-medium text-primary" : ""}`}
                  onClick={() => bookId && applyFilters({ ...filters, catalog: bookId }, true)}>全部题目（本册）</div>
                {/* 左侧导航只显示单元与课文（及更深层级），科目/年级/册别由上方下拉与 chips 表达；默认全部展开 */}
                {childrenOf(catalog, bookId ? +bookId : null).map((n) => (
                  <TreeNode key={`${bookId}-${n.id}`} node={n} catalog={catalog} selected={filters.catalog} onSelect={pickNode} depth={0} />
                ))}
                {catalog.length === 0 && <p className="px-2 py-3 text-[13px] text-muted">目录加载中…</p>}
              </div>
            </Card>

            {/* 主区 */}
            <section className="min-w-0">
              <FilterPanel
                catalog={catalog}
                activeSubject={activeSubject ?? (profileDefault?.subject || undefined)}
                activeGrade={activeGrade ?? (profileDefault?.grade || undefined)}
                onPickSubject={pickNode}
                onPickGrade={pickNode}
                subjectRowExtra={<>
                  <Switch label="含解析" on={showAnswers} onChange={setShowAnswers} />
                  <Switch label="只看命中小题" on={onlyMatched} onChange={setOnlyMatched} />
                  <Switch label="仅当前册" on={onlyCurrentBook}
                    onChange={(v) => { setOnlyCurrentBook(v); applyFilters({ ...filters, catalog: v ? bookId : "" }, true); }} />
                </>}
                qtype={filters.qtype} onQtype={(v) => applyFilters({ ...filters, qtype: v }, true)} qtypes={meta?.qtypes ?? []}
                diff={filters.diff} onDiff={(v) => applyFilters({ ...filters, diff: v }, true)}
                kp={filters.kp} onKp={(v) => applyFilters({ ...filters, kp: v }, true)} knowledge={domainKnowledge}
                tag={filters.tag} onTag={(v) => applyFilters({ ...filters, tag: v }, true)} tags={meta?.tags ?? []}
                section={filters.section} onSection={(v) => applyFilters({ ...filters, section: v }, true)} sections={meta?.sections ?? []}
                q={filters.q} onQ={(v) => applyFilters({ ...filters, q: v })}
                onSearch={() => loadQuestions(filters, browsePagination.page).catch((e) => setError(e.message))}
                onReset={() => {
                  setOnlyCurrentBook(false);
                  const def = resolveProfileBook(catalog, profile);
                  if (def) { setBookId(def.bookId); applyFilters({ ...emptyFilters, catalog: def.bookId }, true); }
                  else applyFilters(emptyFilters, true);
                  if (profile?.configured) setProfileDefault({ subject: profile.subject, grade: profile.grade });
                }}
                footer={selectedPath.length > 0 && (
                  <p className="text-[13px] text-muted">
                    当前目录：{selectedPath.map((n) => n.name).join(" / ")}
                    <IconButton icon="x" label="清除目录筛选" variant="quiet" className="ml-1 align-middle" onClick={() => pickNode(null)} />
                  </p>
                )}
              />

              <Card className="mt-2 flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="text-[13px] font-medium">批量插入试卷</span>
                <Select value={targetPaperId} onChange={(e) => setTargetPaperId(e.target.value)} className="min-w-56 flex-1" aria-label="目标试卷">
                  <option value="">（先选目标试卷；没有就去「我的试卷」新增）</option>
                  {papers.map((p) => <option key={p.id} value={p.id}>{p.title}（{p.code}，{p.item_count} 题 / {p.total_score} 分）</option>)}
                </Select>
                <span className="text-[13px] text-muted">已选 {basket.length} 项（{basket.reduce((sum, b) => sum + (b.child_count || 1), 0)} 小题）/ {basket.reduce((sum, b) => sum + (+b.score || 0), 0)} 分</span>
                <IconButton icon={inserting ? "loader" : "insert"} label={inserting ? "插入中…" : "批量插入试卷"}
                  variant="primary" disabled={inserting || !basket.length || !targetPaperId} onClick={onInsertToPaper} />
                <IconButton icon="plus" label="新增试卷" onClick={() => go("papers")} />
                <IconButton icon="eraser" label="清空已选" disabled={!basket.length} onClick={() => persist([])} />
              </Card>
              {/* 命中摘要放进顶部分页中间空白处（站长 2026-12-18 定），不单独占一行；底部不重复 */}
              <div className="mt-2">
                <Pagination total={totalUnits} page={browsePagination.page} pageSize={browsePagination.pageSize}
                  onPage={browsePagination.setPage} onPageSize={browsePagination.setPageSize}
                  center={<>
                    {matchStats
                      ? `命中 ${matchStats.matched_questions} 小题，分布在 ${matchStats.matched_groups} 道复合题与 ${matchStats.matched_singles} 道单题`
                      : `共 ${questions.length} 题`}
                    {loading ? "（加载中…）" : ""}，已选 {basket.length} 项
                  </>} />
              </div>
              <div className="mt-1.5 space-y-2">
                {loading && <Card className="px-3 py-3 text-[13px] text-muted">加载中…</Card>}
                {!loading && units.length === 0 && (
                  <Card className="px-3 py-8 text-center">
                    <p className="text-[15px] text-muted">暂无题目</p>
                    <p className="mt-1 text-[13px] text-muted">放宽筛选条件，或把新材料发给 Muse 对话录入。</p>
                  </Card>
                )}
                {pagedUnits.map((u) => u.kind === "group" ? (
                  <CompositeCard key={`g-${u.id}`} g={u} forceShowAnswer={showAnswers} onlyMatched={onlyMatched}
                    autoExpand={!!(filters.q || filters.kp || filters.qtype || filters.diff || filters.tag) && (u.matched_count ?? 0) > 0}
                    groupInBasket={basket.some((b) => b.group_id === u.id)}
                    childInBasket={(q) => basket.some((b) => b.question_id === q.id)}
                    onToggleGroup={toggleGroup} onToggleChild={toggle} />
                ) : (
                  <QuestionCard key={u.id} q={u} forceShowAnswer={showAnswers}
                    inBasket={basket.some((b) => b.question_id === u.id)} onToggle={toggle} />
                ))}
              </div>
              <div className="mt-2">
                <Pagination total={totalUnits} page={browsePagination.page} pageSize={browsePagination.pageSize}
                  onPage={browsePagination.setPage} onPageSize={browsePagination.setPageSize} />
              </div>
            </section>
          </div>
        )}

        {view === "papers" && (
          <PapersPanel papers={papers} targetId={targetPaperId} onPickTarget={setTargetPaperId}
            onGoBrowse={goBrowseForPaper} onChanged={loadPapers} onDelete={onDeletePaper}
            notify={setNotice} fail={setError} />
        )}

        {view === "manage" && (
          <QuestionManage meta={meta} profile={profile} profileVersion={profileVersion} notify={setNotice} fail={setError}
            onChanged={() => { refreshMeta(); loadQuestions(filters, browsePagination.page).catch(() => {}); }} />
        )}

        {view === "catalog" && (
          <Card className="max-w-3xl px-3.5 py-3">
            <h2 className="text-[14px] font-semibold">目录管理（只读）</h2>
            <p className="mt-1 text-[13px] text-muted">目录树：学科 → 年级 → 册别 → 单元 → 课文。增删目录请对话告诉 Muse，避免误改分类。</p>
            <div className="mt-3">
              {childrenOf(catalog, null).map((n) => (
                <TreeNode key={n.id} node={n} catalog={catalog} selected=""
                  onSelect={(node) => { go("browse"); pickNode(node); }} depth={0} />
              ))}
            </div>
          </Card>
        )}

        {view === "books" && (
          <Card className="overflow-x-auto">
            <div className="flex flex-wrap items-center gap-2 px-3 py-2">
              <h2 className="text-[14px] font-semibold">教材册管理</h2>
              <span className="text-xs text-muted">只读查看；教材册由 Muse 维护，需要增删改请对话告诉 Muse</span>
            </div>
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="border-y border-line bg-[#fafbfc] text-left text-muted">
                  {["序号", "科目", "学段", "年级", "册别", "版本", "排序", "状态", "备注"].map((h) => (
                    <th key={h} className="px-2.5 py-1.5 font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {volumes.map((v, i) => {
                  const path = pathOf(catalog, v.id);
                  const subject = path.find((n) => n.node_type === "subject")?.name || "—";
                  const grade = path.find((n) => n.node_type === "grade")?.name || "—";
                  const editionNode = path.find((n) => n.node_type === "edition")?.name;
                  let edition = editionNode || "";
                  if (!edition && v.extra_json) {
                    try {
                      const extra = JSON.parse(v.extra_json);
                      edition = extra.edition || extra.version || extra.版本 || "";
                    } catch { /* extra_json 非 JSON 时留空，不编造版本 */ }
                  }
                  const stage = /^(一|二|三|四|五|六)年级$/.test(grade) ? "小学"
                    : /^(七|八|九)年级$/.test(grade) ? "初中"
                    : grade.includes("高") ? "高中" : "—";
                  return (
                    <tr key={v.id} className="border-b border-line/60 hover:bg-primary-soft/40">
                      <td className="px-2.5 py-1.5">{i + 1}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{subject}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{stage}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{grade}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{v.name}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{edition || "—"}</td>
                      <td className="px-2.5 py-1.5">{v.sort_order ?? i + 1}</td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap"><Tag>启用</Tag></td>
                      <td className="px-2.5 py-1.5 text-muted">{subject}{grade}{v.name}，共 {v.question_count ?? 0} 题</td>
                    </tr>
                  );
                })}
                {volumes.length === 0 && (
                  <tr><td colSpan={9} className="px-2.5 py-3 text-muted">暂无教材册数据。</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        )}

        {view === "tags" && (
          <div className="grid max-w-5xl gap-2.5 lg:grid-cols-2">
            <Card className="px-3.5 py-3">
              <h2 className="text-[14px] font-semibold">知识点词典（按域划分）</h2>
              <p className="mt-1 text-xs leading-5 text-muted">
                域 = 学科+年级+学期，各域词表完全独立、互不关联。有界词典：优先复用已有词，
                同域同名不重复建词，近似词会提示确认。批量录题时 Muse 会先读本域词表再提炼。
              </p>
              {(meta?.domains ?? []).map((d) => (
                <div key={d.id} className="mt-3">
                  <p className="text-[13px] font-medium">{d.label}
                    <span className="ml-2 text-xs font-normal text-muted">
                      {(meta?.knowledge ?? []).filter((k) => k.domain_catalog_id === d.id).length} 个知识点
                    </span>
                  </p>
                  <div className="mt-1 divide-y divide-line/70">
                    {(meta?.knowledge ?? []).filter((k) => k.domain_catalog_id === d.id).map((k) => (
                      <div key={k.id} className="flex items-center gap-3 py-1.5 text-sm">
                        <span className="flex-1">{k.parent_id ? "　" : ""}{k.name}{k.status === "draft" && <span className="ml-1.5 text-xs text-[#b45309]">待发布</span>}</span><Tag>{k.question_count ?? 0} 题</Tag>
                        <IconButton icon="filter" label={k.status === "draft" ? `「${k.name}」待发布，关联题目发布后可筛选` : `按「${k.name}」筛选`} variant="quiet" disabled={k.status === "draft"} onClick={() => { setBookId(String(d.id)); go("browse"); applyFilters({ ...emptyFilters, catalog: String(d.id), kp: String(k.id) }, true); }} />
                      </div>
                    ))}
                    {(meta?.knowledge ?? []).filter((k) => k.domain_catalog_id === d.id).length === 0 &&
                      <p className="py-1.5 text-sm text-muted">本域暂无知识点。</p>}
                  </div>
                </div>
              ))}
              {(meta?.domains ?? []).length === 0 && <p className="mt-2 text-sm text-muted">暂无教材册（域）。</p>}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-2.5">
                <Input value={newKpName} onChange={(e) => setNewKpName(e.target.value)} placeholder="新知识点名称" className="w-40" aria-label="新知识点名称" />
                <Select value={newKpDomain || bookId} onChange={(e) => setNewKpDomain(e.target.value)} aria-label="知识点所属域">
                  {(meta?.domains ?? []).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </Select>
                <IconButton icon="plus" label="新增知识点" variant="primary" onClick={() => addKnowledge()} />
              </div>
            </Card>
            <Card className="px-3.5 py-3">
              <h2 className="text-[14px] font-semibold">标签词典（全局受控）</h2>
              <p className="mt-1 text-xs leading-5 text-muted">
                标签是跨册复用的随手标记（如「易错」「期末重点」），保持全局一份词表不分域；
                同样受控：同名复用、近似提示，避免无限扩张。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(meta?.tag_counts ?? []).map((t) => (
                  <button key={t.name} className={t.status === "draft" ? "cursor-not-allowed opacity-70" : "cursor-pointer"}
                    title={t.status === "draft" ? "待发布：关联题目发布后可筛选" : undefined}
                    onClick={() => { if (t.status !== "draft") { go("browse"); applyFilters({ ...emptyFilters, tag: t.name }, true); } }}>
                    <Tag>{t.name}{t.status === "draft" ? "（待发布）" : ""} · {t.question_count}</Tag>
                  </button>
                ))}
                {(meta?.tag_counts ?? []).length === 0 && <p className="text-sm text-muted">暂无标签。录题时 Muse 会按需打标签。</p>}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-2.5">
                <Input value={newTagName} onChange={(e) => setNewTagName(e.target.value)} placeholder="新标签名称" className="w-40" aria-label="新标签名称" />
                <IconButton icon="plus" label="新增标签" variant="primary" onClick={() => addTag()} />
              </div>
            </Card>
          </div>
        )}

        {view === "apikeys" && (
          <ApiKeysPanel onError={setError} onNotice={setNotice} />
        )}

        {view === "backup" && (
          <Card className="max-w-3xl px-3.5 py-3">
            <h2 className="text-[14px] font-semibold">数据备份</h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              最近备份：{backup?.last_backup_at ? new Date(backup.last_backup_at).toLocaleString("zh-CN") : "暂无记录"}
            </p>
            <div className="mt-3 divide-y divide-line/70">
              {(backup?.snapshots ?? []).map((s) => (
                <div key={s.key} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="flex-1 break-all">{s.key}</span>
                  <span className="text-muted">{(s.size / 1024).toFixed(1)} KB</span>
                  <span className="text-muted">{new Date(s.uploaded).toLocaleString("zh-CN")}</span>
                </div>
              ))}
              {backup && backup.snapshots.length === 0 && <p className="py-2 text-sm text-muted">R2 里暂无快照。</p>}
              {!backup && <p className="py-2 text-sm text-muted">加载中…</p>}
            </div>
            <IconButton icon="database" label="立即备份一份快照" variant="primary" className="mt-4" onClick={async () => {
              try {
                const d = await createBackup();
                setNotice(`备份完成：${d.key}（${d.questions} 题 / ${d.papers} 份试卷）`);
                setBackup(await fetchBackup());
              } catch (e) { setError("备份失败：" + (e as Error).message); }
            }} />
          </Card>
        )}

      </main>

      {profileOpen && (
        <ProfilePanel profile={profile} onClose={() => setProfileOpen(false)}
          onSaved={onProfileSaved} fail={setError} />
      )}

      {/* 选题篮抽屉 */}
      {drawer && (
        <div className="fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrawer(false)} />
          <aside className="drawer-in absolute top-0 right-0 h-full w-[min(400px,92vw)] overflow-y-auto bg-white p-3 shadow-xl">
            <div className="mb-2 flex items-center">
              <span className="flex-1 text-[14px] font-semibold">选题篮</span>
              <IconButton icon="x" label="关闭选题篮" variant="quiet" onClick={() => setDrawer(false)} />
            </div>
            <BasketPanel basket={basket} papers={papers} targetId={targetPaperId} onTarget={setTargetPaperId}
              onChange={persist} onInsert={onInsertToPaper} inserting={inserting}
              onGoPapers={() => { setDrawer(false); go("papers"); }} />
          </aside>
        </div>
      )}
    </div>
  );
}
