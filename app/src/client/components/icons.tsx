// 内联 SVG 图标（currentColor 自绘，24 网格描边风格），不引入图标库依赖。
// 操作按钮统一用图标 + title/aria-label（站长 2026-12-18 界面优化）。
import type { ReactNode } from "react";

const PATHS: Record<string, ReactNode> = {
  basket: (<><path d="M4 10h16l-1.6 9.2a1.5 1.5 0 0 1-1.5 1.3H7.1a1.5 1.5 0 0 1-1.5-1.3L4 10Z" /><path d="M8.5 10 12 3.5 15.5 10" /><path d="M9.5 14v3M14.5 14v3" /></>),
  layers: (<><path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5" /><path d="m3.5 16.5 8.5 4.5 8.5-4.5" /></>),
  eye: (<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>),
  eyeOff: (<><path d="M4 4l16 16" /><path d="M10.6 6.1A9.4 9.4 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-2.7 3.2M6.6 8A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.2 0 2.3-.3 3.3-.7" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  search: (<><circle cx="11" cy="11" r="7" /><path d="m20.5 20.5-4.6-4.6" /></>),
  reset: (<><path d="M3.5 8.5A9 9 0 1 1 3 13.5" /><path d="M3.5 3.5v5h5" /></>),
  insert: (<><path d="M12 3v11m0 0 4-4m-4 4-4-4" /><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" /></>),
  plus: <path d="M12 5v14M5 12h14" />,
  trash: (<><path d="M4 7h16M9.5 7V4.5A.5.5 0 0 1 10 4h4a.5.5 0 0 1 .5.5V7M6.5 7l1 13h9l1-13" /><path d="M10 11v6M14 11v6" /></>),
  eraser: (<><path d="m7 20-3.2-3.2a1.8 1.8 0 0 1 0-2.6L13.6 4.4a1.8 1.8 0 0 1 2.6 0l4.4 4.4a1.8 1.8 0 0 1 0 2.6L13 19" /><path d="M7 20h13" /><path d="m8.5 11.5 5 5" /></>),
  x: <path d="M6 6l12 12M18 6 6 18" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  save: (<><path d="M5 3.5h11L20.5 8v12.5h-15.5v-17Z" /><path d="M8 3.5v5h8v-5M8 20.5v-7h8v7" /></>),
  pencil: (<><path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4L16.5 4.5Z" /><path d="m14.5 6.5 3 3" /></>),
  unlink: (<><path d="m9 15-2.5 2.5a3.5 3.5 0 0 1-5-5L4 10" /><path d="m15 9 2.5-2.5a3.5 3.5 0 0 1 5 5L20 14" /><path d="m4 4 16 16" /></>),
  out: (<><path d="M14 4h5.5v16H14" /><path d="M3.5 12h11m0 0-4-4m4 4-4 4" /></>),
  arrowUp: <path d="M12 20V5m0 0-5.5 5.5M12 5l5.5 5.5" />,
  arrowDown: <path d="M12 4v15m0 0 5.5-5.5M12 19l-5.5-5.5" />,
  filter: <path d="M4 5h16l-6.2 7.2V19l-3.6 2v-8.8L4 5Z" />,
  database: (<><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" /><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13" /><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /></>),
  logout: (<><path d="M14.5 4H19v16h-4.5" /><path d="M4 12h11m0 0-4-4m4 4-4 4" /></>),
  list: (<><path d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20" /><path d="M4 6.5h.01M4 12h.01M4 17.5h.01" /></>),
  target: (<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12h.01" /></>),
  book: (<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3.5H6.5A2.5 2.5 0 0 0 4 6v13.5Z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></>),
  gradCap: (<><path d="m2.5 9.5 9.5-4.5 9.5 4.5-9.5 4.5-9.5-4.5Z" /><path d="M6.5 11.8V16c0 1.7 2.5 3 5.5 3s5.5-1.3 5.5-3v-4.2" /><path d="M21.5 9.5v5" /></>),
  teacher: (<><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M12 16v3m-4 2 4-2 4 2" /><path d="M7.5 12.5 10.5 8l2 2.5 3.5-3" /></>),
  file: (<><path d="M6 2.5h8L19.5 8v13.5h-13.5v-19Z" /><path d="M13.5 2.5v6h6" /></>),
  loader: <path d="M12 3a9 9 0 1 0 9 9" />,
  key: (<><circle cx="8" cy="15.5" r="4.5" /><path d="m11.2 12.3 8.3-8.3M16.5 7l3 3M13.8 9.7l2.2 2.2" /></>),
  copy: (<><rect x="9" y="9" width="11" height="11" rx="1.5" /><path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 4h8A1.5 1.5 0 0 1 14.5 5.5V6" /></>),
  ban: (<><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></>),
  code: (<><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></>),
  fileText: (<><path d="M6 2.5h8L19.5 8v13.5h-13.5v-19Z" /><path d="M13.5 2.5v6h6" /><path d="M9 13h6M9 16.5h6" /></>),
  link: (<><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 1 0-6.4-6.4l-1.7 1.7" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 1 0 6.4 6.4l1.7-1.7" /></>),
  user: (<><circle cx="12" cy="8" r="3.6" /><path d="M5 20.5c.8-3.4 3.6-5 7-5s6.2 1.6 7 5" /></>),
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16, filled = false, className = "" }: {
  name: IconName; size?: number; filled?: boolean; className?: string;
}) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 1.4 : 1.8}
      strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
