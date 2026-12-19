import type { BasketItem, Paper } from "../types";
import { SECTIONS } from "../types";
import { Card, IconButton, Input, Select } from "./ui";

export default function BasketPanel({ basket, papers, targetId, onTarget, onChange, onInsert, onGoPapers, inserting }: {
  basket: BasketItem[];
  papers: Paper[];
  targetId: string;
  onTarget: (id: string) => void;
  onChange: (items: BasketItem[]) => void;
  onInsert: () => void;
  onGoPapers: () => void;
  inserting: boolean;
}) {
  const total = basket.reduce((s, b) => s + (+b.score || 0), 0);
  const update = (i: number, patch: Partial<BasketItem>) =>
    onChange(basket.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= basket.length) return;
    const next = [...basket];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <Card className="border-0 p-0 shadow-none">
      <p className="text-xs leading-5 text-muted">选中的单题、复合题整组或单小题先收在这里，确认分值后批量插入目标试卷。</p>
      {basket.length === 0 ? (
        <p className="mt-2 text-[13px] leading-6 text-muted">还没选题。在题库浏览里加入整组或单小题，就会收进这里。</p>
      ) : (
        <ul className="mt-1 divide-y divide-line/70">
          {basket.map((b, i) => (
            <li key={`${b.kind || "single"}-${b.group_id ?? b.question_id}`} className="flex flex-wrap items-center gap-1 py-1.5 text-[13px]">
              <span className="min-w-20 flex-1">{i + 1}. <span className="font-song font-semibold">{b.code}</span>
                {b.kind === "group"
                  ? <span className="ml-1 text-xs text-muted">复合题整组（含 {b.child_count || 0} 小题）{b.title ? `· ${b.title}` : ""}</span>
                  : b.parent_group_code
                    ? <span className="ml-1 text-xs text-muted">单小题（所属 {b.parent_group_code}）</span>
                    : <span className="ml-1 text-xs text-muted">单题</span>}
              </span>
              <Select value={b.section} onChange={(e) => update(i, { section: e.target.value })}
                className="w-24 px-1.5 py-1 text-[13px]" aria-label="所属大题">
                {[...new Set([...SECTIONS, b.section])].map((s) => <option key={s}>{s}</option>)}
              </Select>
              <Input type="number" min={0} value={b.score}
                onChange={(e) => update(i, { score: +e.target.value })}
                className="w-16 px-2 py-1 text-[13px]" aria-label="分值" />
              <span className="text-muted">分</span>
              <IconButton icon="arrowUp" label="上移" variant="quiet" onClick={() => move(i, -1)} />
              <IconButton icon="arrowDown" label="下移" variant="quiet" onClick={() => move(i, 1)} />
              <IconButton icon="trash" label="移除" variant="quiet" onClick={() => onChange(basket.filter((_, j) => j !== i))} />
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 border-t border-line pt-2 text-[13px]">
        已选 <b className="font-song text-[15px]">{basket.length}</b> 项（{basket.reduce((sum, b) => sum + (b.child_count || 1), 0)} 小题），总分 <b className="font-song text-[15px]">{total}</b> 分
      </p>

      <label className="mt-2 block text-xs text-muted">插入到试卷（先在「我的试卷」新增）
        <Select value={targetId} onChange={(e) => onTarget(e.target.value)} className="mt-0.5 block w-full" aria-label="目标试卷">
          <option value="">（请选择目标试卷）</option>
          {papers.map((p) => <option key={p.id} value={p.id}>{p.title}（{p.code}，{p.item_count} 题 / {p.total_score} 分）</option>)}
        </Select>
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <IconButton icon={inserting ? "loader" : "insert"} label={inserting ? "插入中…" : `批量插入试卷（${basket.length} 项）`}
          variant="primary" disabled={inserting || !basket.length || !targetId} onClick={onInsert} />
        <IconButton icon="plus" label="去新增试卷" onClick={onGoPapers} />
        <IconButton icon="eraser" label="清空选题篮" disabled={!basket.length} onClick={() => onChange([])} />
      </div>
      <p className="mt-2 text-xs leading-5 text-muted">
        已在卷内的题目会自动跳过；插入时冻结快照，之后改题不影响试卷。
      </p>
    </Card>
  );
}
