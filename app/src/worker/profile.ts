// 个人信息（站长 2026-12-20 定）：姓名/任教年级/科目/学期模式，存 meta 表 key='profile' 的 JSON，不新建表。
// 题目管理、题库浏览首次进入默认选中个人信息配置的科目/年级/册别；学期可按时间自动判断。
import type { Context } from "hono";
import type { AppEnv } from "./types";
import { actorOf, now } from "./types";

type Ctx = Context<AppEnv>;

export const PROFILE_SUBJECTS = ["语文", "数学", "英语", "物理", "化学", "政治", "历史", "地理", "生物"];
export const PROFILE_GRADES = ["一年级", "二年级", "三年级", "四年级", "五年级", "六年级", "七年级", "八年级", "九年级"];
export type SemesterMode = "auto" | "上册" | "下册";

export interface Profile {
  name: string;
  grade: string;
  subject: string;
  semester_mode: SemesterMode;
  semester: "上册" | "下册"; // 当前生效册别（后端算好，前端不重复算）
  auto_semester: "上册" | "下册"; // 按当前时间自动判断的结果（手动模式时供表单预览）
  configured: boolean;
  updated_at: string | null;
}

/**
 * 学期自动判断（北京时间）：8月–次年1月=上册，2月–7月=下册。
 * 取舍：8月暑假按即将开学的新学年上册算，方便备课；1月寒假前仍属上册期末。
 */
export function autoSemester(at: Date = new Date()): "上册" | "下册" {
  const month = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Shanghai", month: "numeric" }).format(at),
  );
  return month >= 8 || month === 1 ? "上册" : "下册";
}

function shape(raw: any, at: Date): Profile {
  const mode: SemesterMode = raw?.semester_mode === "上册" || raw?.semester_mode === "下册"
    ? raw.semester_mode : "auto";
  const auto = autoSemester(at);
  const name = String(raw?.name ?? "");
  const grade = String(raw?.grade ?? "");
  const subject = String(raw?.subject ?? "");
  return {
    name, grade, subject,
    semester_mode: mode,
    semester: mode === "auto" ? auto : mode,
    auto_semester: auto,
    configured: !!(name || grade || subject),
    updated_at: raw?.updated_at ?? null,
  };
}

async function readRaw(c: Ctx): Promise<any> {
  const row = await c.env.DB.prepare("SELECT value FROM meta WHERE key='profile'")
    .first<any>().catch(() => null);
  if (!row?.value) return null;
  try { return JSON.parse(row.value); } catch { return null; }
}

/** GET /api/profile 个人信息 + 当前生效学期；?at=YYYY-MM-DD 可按指定日期预览自动学期 */
export async function getProfile(c: Ctx) {
  const atParam = new URL(c.req.url).searchParams.get("at");
  let at = new Date();
  if (atParam) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(atParam)) return c.json({ error: "at 需为 YYYY-MM-DD" }, 400);
    at = new Date(`${atParam}T12:00:00+08:00`); // 按北京时间中午算，避免时区边缘翻月
    if (Number.isNaN(at.getTime())) return c.json({ error: "at 日期不合法" }, 400);
  }
  c.header("cache-control", "no-store");
  return c.json({ profile: shape(await readRaw(c), at) });
}

/** PUT /api/profile 保存个人信息 {name, grade, subject, semester_mode}；空字符串=未配置 */
export async function putProfile(c: Ctx) {
  const body = (await c.req.json().catch(() => ({}))) as any;
  const name = String(body.name ?? "").trim().slice(0, 30);
  const grade = String(body.grade ?? "").trim();
  const subject = String(body.subject ?? "").trim();
  const mode = String(body.semester_mode ?? "auto");
  // 年级/科目按固定清单校验（与前端 chips 一致）；目录树暂无该科目/年节点也允许配置，
  // 浏览默认选中时无对应册别则正常空列表/不落册，不因目录未建而拒绝保存。
  if (grade && !PROFILE_GRADES.includes(grade)) return c.json({ error: `年级不合法：${grade}` }, 400);
  if (subject && !PROFILE_SUBJECTS.includes(subject)) return c.json({ error: `科目不合法：${subject}` }, 400);
  if (!["auto", "上册", "下册"].includes(mode)) return c.json({ error: "semester_mode 需为 auto/上册/下册" }, 400);
  const stored = { name, grade, subject, semester_mode: mode, updated_at: now() };
  await c.env.DB.prepare(
    "INSERT INTO meta(key,value) VALUES('profile',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  ).bind(JSON.stringify(stored)).run();
  await c.env.DB.prepare(
    "INSERT INTO audit_log(entity_type,entity_id,action,detail_json,actor,created_at) VALUES('profile',0,'update',?,?,?)",
  ).bind(JSON.stringify(stored), actorOf(c.get("auth")), now()).run().catch(() => {});
  return c.json({ ok: true, profile: shape(stored, new Date()) });
}
