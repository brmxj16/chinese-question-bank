export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  ASSETS: Fetcher;
  ENV_NAME?: string;
  LOGIN_PASSWORD?: string;
}

export const now = () => new Date().toISOString();
export const DIFF: Record<number, string> = { 1: "基础", 2: "基础", 3: "提升", 4: "拓展", 5: "拓展" };
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
