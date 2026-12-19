import type { Meta } from "../types";
import { IconButton, Input, Select } from "./ui";
import { qtypeLabel } from "../../shared/qtype";

export interface Filters {
  catalog: string;
  kp: string;
  qtype: string;
  diff: string;
  q: string;
}
export const emptyFilters: Filters = { catalog: "", kp: "", qtype: "", diff: "", q: "" };

export default function FilterBar({
  meta,
  filters,
  onChange,
}: {
  meta: Meta;
  filters: Filters;
  onChange: (f: Filters) => void;
}) {
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) =>
    onChange({ ...filters, [k]: e.target.value });
  return (
    <div className="flex flex-wrap gap-2">
      <Select value={filters.catalog} onChange={set("catalog")} aria-label="课文或单元">
        <option value="">全部课文/单元</option>
        {meta.catalog
          .filter((c) => ["lesson", "unit"].includes(c.node_type))
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
      </Select>
      <Select value={filters.kp} onChange={set("kp")} aria-label="知识点">
        <option value="">全部知识点</option>
        {meta.knowledge.map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </Select>
      <Select value={filters.qtype} onChange={set("qtype")} aria-label="题型">
        <option value="">全部题型</option>
        {meta.qtypes.map((t) => (
          <option key={t} value={t}>{qtypeLabel(t)}</option>
        ))}
      </Select>
      <Select value={filters.diff} onChange={set("diff")} aria-label="难度">
        <option value="">全部难度</option>
        <option>基础</option>
        <option>提升</option>
        <option>拓展</option>
      </Select>
      <Input
        value={filters.q}
        onChange={set("q")}
        placeholder="搜题干关键词 / 编号"
        className="min-w-44 flex-1"
        aria-label="搜索题干"
      />
<IconButton icon="reset" label="清空筛选" onClick={() => onChange(emptyFilters)} />
    </div>
  );
}
