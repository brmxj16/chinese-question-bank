// shadcn/ui 风格的基础组件（手写实现，令牌见 index.css）
// 操作按钮统一图标按钮（2026-12-18）：IconButton 带 title 悬停提示 + aria-label，
// 选中态用主色填充区分；导航页签/菜单/筛选下拉保持文字。
import { useState } from "react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes } from "react";
import { Icon, type IconName } from "./icons";

const btnBase =
  "inline-flex items-center justify-center gap-1.5 rounded px-3 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "quiet" }) {
  const styles = {
    primary: "bg-primary text-white hover:bg-primary-hover",
    ghost: "bg-white text-ink-deep border border-line hover:border-celadon hover:text-celadon",
    quiet: "bg-transparent text-muted hover:text-ink-deep",
  }[variant];
  return <button className={`${btnBase} ${styles} ${className}`} {...props} />;
}

type IconVariant = "primary" | "ghost" | "quiet" | "danger";
const iconStyles: Record<IconVariant, string> = {
  primary: "bg-primary text-white border border-primary hover:bg-primary-hover",
  ghost: "bg-white text-ink-deep border border-line hover:border-celadon hover:text-celadon",
  quiet: "bg-transparent text-muted border border-transparent hover:text-ink-deep hover:bg-primary-soft",
  danger: "bg-white text-cinnabar border border-line hover:border-cinnabar hover:bg-[#fdf0ed]",
};

/** 图标操作按钮：统一 32px、同一行排列；label 同时作 title 与 aria-label */
export function IconButton({
  icon,
  label,
  variant = "ghost",
  active = false,
  filled = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  variant?: IconVariant;
  active?: boolean;
  filled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded transition-colors disabled:pointer-events-none disabled:opacity-50 ${iconStyles[active ? "primary" : variant]} ${className}`}
      {...props}
    >
      <Icon name={icon} size={16} filled={filled || active} />
    </button>
  );
}

/** 图标链接（试卷预览等新开页操作），样式与 IconButton 一致 */
export function IconLink({
  icon,
  label,
  variant = "ghost",
  className = "",
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { icon: IconName; label: string; variant?: IconVariant }) {
  return (
    <a
      title={label}
      aria-label={label}
      className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded transition-colors ${iconStyles[variant]} ${className}`}
      {...props}
    >
      <Icon name={icon} size={16} />
    </a>
  );
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`rounded border border-line bg-white px-2.5 py-1.5 text-[13px] placeholder:text-muted/70 focus:border-celadon ${className}`}
      {...props}
    />
  );
}

export function Select({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`rounded border border-line bg-white px-2 py-1.5 text-[13px] focus:border-celadon cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Tag({
  children,
  tone = "soft",
  title,
  className = "",
}: {
  children: React.ReactNode;
  tone?: "soft" | "warn" | "none";
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-px text-[12px] leading-5 font-normal whitespace-nowrap ${
        tone === "warn" ? "bg-[#f7e9e5] text-cinnabar" : tone === "none" ? "" : "bg-celadon-soft text-celadon"
      } ${className}`}
    >
      {children}
    </span>
  );
}

/** 精简标签列：最多显示 max 个，超出以 +n 折叠（2026-12-18 标签精简）；
 * +n 是省略标签数：悬停 title 显示被省略标签名，点击展开全部、再点收起。 */
export function TagList({
  items,
  max = 3,
}: {
  items: { label: string; tone?: "soft" | "warn" }[];
  max?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return null;
  const shown = expanded ? items : items.slice(0, max);
  const rest = items.slice(max);
  return (
    <>
      {shown.map((t, i) => (
        <Tag key={`${t.label}-${i}`} tone={t.tone}>{t.label}</Tag>
      ))}
      {rest.length > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? "收起标签" : `展开其余 ${rest.length} 个标签：${rest.map((t) => t.label).join("、")}`}
          title={expanded ? "收起标签" : rest.map((t) => t.label).join("、")}
          onClick={() => setExpanded((v) => !v)}
          className="tag-more inline-flex shrink-0 cursor-pointer items-center rounded-full bg-celadon-soft px-2 py-px text-[12px] leading-5 whitespace-nowrap text-celadon hover:bg-primary-soft"
        >
          {expanded ? "收起" : `+${rest.length}`}
        </button>
      )}
    </>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-md border border-line bg-white ${className}`}>{children}</div>;
}
