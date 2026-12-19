import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Select } from "./ui";
import { Icon } from "./icons";

// 分页（2026-12-18 定）：题库浏览与题目管理共用，页面大小 20/50/100/300、默认 20，
// LocalStorage 全局记忆（同一 key 两页共享，刷新/切换页面保留，非法值兜底 20）。
// 分页对象为筛选后题目单元：复合题整组算 1 单元，子题不单独占行。
export const PAGE_SIZE_KEY = "chinese-question-bank:page-size";
export const PAGE_SIZE_OPTIONS = [20, 50, 100, 300] as const;
export const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_EVENT = "chinese-question-bank:page-size-change";

export function parsePageSize(raw: string | number | null | undefined): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_PAGE_SIZE;
}
export function readStoredPageSize(storage?: Pick<Storage, "getItem"> | null): number {
  try {
    const s = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    return parsePageSize(s?.getItem(PAGE_SIZE_KEY));
  } catch { return DEFAULT_PAGE_SIZE; }
}
export function storePageSize(size: number, storage?: Pick<Storage, "setItem"> | null): number {
  const valid = parsePageSize(size);
  try {
    const s = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
    s?.setItem(PAGE_SIZE_KEY, String(valid));
  } catch { /* 隐私模式等写入失败不阻断分页 */ }
  return valid;
}
export const totalPagesOf = (total: number, pageSize: number) =>
  Math.max(1, Math.ceil(Math.max(0, total) / parsePageSize(pageSize)));
export const clampPage = (page: number, total: number, pageSize: number) =>
  Math.min(Math.max(1, Math.floor(page) || 1), totalPagesOf(total, pageSize));
export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const size = parsePageSize(pageSize);
  const p = clampPage(page, items.length, size);
  return items.slice((p - 1) * size, p * size);
}
// 改页面大小时保持当前页首条可见：新页码 = floor(首条下标 / 新页大小) + 1
export const pageForSizeChange = (page: number, oldSize: number, newSize: number) =>
  Math.floor(((Math.max(1, page) - 1) * parsePageSize(oldSize)) / parsePageSize(newSize)) + 1;

export function pageNumbers(page: number, totalPages: number): (number | "…")[] {
  const tp = Math.max(1, totalPages);
  const p = Math.min(Math.max(1, page), tp);
  if (tp <= 7) return Array.from({ length: tp }, (_, i) => i + 1);
  const wanted = [...new Set([1, 2, p - 1, p, p + 1, tp - 1, tp])].filter((n) => n >= 1 && n <= tp).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  for (const n of wanted) {
    const last = out[out.length - 1];
    if (typeof last === "number" && n - last > 1) out.push("…");
    out.push(n);
  }
  return out;
}

// 全局页大小：两页共用同一 key；一页改动经自定义事件同步另一页已挂载实例，storage 事件同步其他标签页。
export function usePageSize(): [number, (size: number) => void] {
  const [pageSize, setPageSizeState] = useState<number>(() => readStoredPageSize());
  useEffect(() => {
    const sync = () => setPageSizeState(readStoredPageSize());
    const onCustom = (e: Event) => setPageSizeState(parsePageSize((e as CustomEvent<number>).detail));
    window.addEventListener("storage", sync);
    window.addEventListener(PAGE_SIZE_EVENT, onCustom);
    sync();
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(PAGE_SIZE_EVENT, onCustom);
    };
  }, []);
  const setPageSize = useCallback((size: number) => {
    const valid = storePageSize(size);
    setPageSizeState(valid);
    window.dispatchEvent(new CustomEvent(PAGE_SIZE_EVENT, { detail: valid }));
  }, []);
  return [pageSize, setPageSize];
}

// resetKey 变化（筛选/搜索/目录/册别）回到第 1 页；数据减少导致页码越界自动钳制。
export function usePagination(total: number, resetKey: string) {
  const [pageSize, setPageSizeStored] = usePageSize();
  const [page, setPageState] = useState(1);
  const prevResetKey = useRef(resetKey);
  useEffect(() => {
    if (prevResetKey.current !== resetKey) {
      prevResetKey.current = resetKey;
      setPageState(1);
    }
  }, [resetKey]);
  const totalPages = totalPagesOf(total, pageSize);
  const safePage = clampPage(page, total, pageSize);
  useEffect(() => { if (page !== safePage) setPageState(safePage); }, [page, safePage]);
  const setPage = useCallback((p: number) => setPageState(clampPage(p, total, pageSize)), [total, pageSize]);
  const setPageSize = useCallback((size: number) => {
    const valid = parsePageSize(size);
    setPageState((cur) => clampPage(pageForSizeChange(cur, pageSize, valid), total, valid));
    setPageSizeStored(valid);
  }, [pageSize, total, setPageSizeStored]);
  // 另一页改了全局页大小时，本页同样保持首条可见并钳制
  const prevSize = useRef(pageSize);
  useEffect(() => {
    if (prevSize.current !== pageSize) {
      const old = prevSize.current;
      prevSize.current = pageSize;
      setPageState((cur) => clampPage(pageForSizeChange(cur, old, pageSize), total, pageSize));
    }
  }, [pageSize, total]);
  return { page: safePage, pageSize, totalPages, setPage, setPageSize };
}

export default function Pagination({ total, page, pageSize, onPage, onPageSize, unitLabel = "题", center }: {
  total: number;
  page: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
  unitLabel?: string;
  // 可选中间摘要插槽（2026-12-18 定）：浏览页顶部把命中摘要放进分页中间空白处，
  // 不再单独占一行；底部与管理页不传则保持原布局。窄屏时摘要整行换行，不挤压左右控件。
  center?: ReactNode;
}) {
  const totalPages = totalPagesOf(total, pageSize);
  const safePage = clampPage(page, total, pageSize);
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);
  const numbers = useMemo(() => pageNumbers(safePage, totalPages), [safePage, totalPages]);
  const btn = "min-w-7 px-1.5 py-0.5 text-[13px]";
  return (
    <nav className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted" aria-label="分页">
      <span>共 {total} {unitLabel}，第 {from}–{to} {unitLabel}</span>
      <label className="flex items-center gap-1">每页
        <Select value={pageSize} aria-label="每页条数" className="px-1.5 py-0.5"
          onChange={(e) => onPageSize(+e.target.value)}>
          {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
        </Select>
        条
      </label>
      {center != null
        ? <span className="min-w-56 flex-1 text-center max-sm:order-last max-sm:basis-full">{center}</span>
        : <span className="flex-1" />}
      <Button variant="ghost" className={btn} disabled={safePage <= 1} onClick={() => onPage(safePage - 1)}
        aria-label="上一页" title="上一页"><Icon name="chevronLeft" size={14} /></Button>
      {numbers.map((n, i) => n === "…" ? (
        <span key={`ellipsis-${i}`} className="px-0.5" aria-hidden="true">…</span>
      ) : (
        <Button key={n} variant={n === safePage ? "primary" : "ghost"} className={btn}
          aria-label={`第 ${n} 页`} aria-current={n === safePage ? "page" : undefined}
          onClick={() => onPage(n)}>{n}</Button>
      ))}
      <Button variant="ghost" className={btn} disabled={safePage >= totalPages} onClick={() => onPage(safePage + 1)}
        aria-label="下一页" title="下一页"><Icon name="chevronRight" size={14} /></Button>
      <span>共 {totalPages} 页</span>
    </nav>
  );
}
