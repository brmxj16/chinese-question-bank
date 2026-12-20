import type { BasketItem, GroupInput, Meta, Paper, PaperDetail, Profile, Question, QuestionGroup, QuestionInput, QuestionUnit } from "./types";

async function api<T>(path: string, opt?: RequestInit): Promise<T> {
  const r = await fetch(path, opt);
  if (r.status === 401) {
    location.href = "/login";
    throw new Error("未登录");
  }
  if (!r.ok) {
    const text = await r.text();
    try {
      throw new Error(JSON.parse(text).error || text);
    } catch (e) {
      if (e instanceof SyntaxError) throw new Error(text);
      throw e;
    }
  }
  return r.json() as Promise<T>;
}
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const fetchMeta = () => api<Meta>("/api/meta");
// 个人信息：姓名/任教年级/科目/学期模式，浏览/管理默认选中
export const fetchProfile = () => api<{ profile: Profile }>("/api/profile");
export const saveProfile = (input: { name: string; grade: string; subject: string; semester_mode: Profile["semester_mode"] }) =>
  api<{ ok: boolean; profile: Profile }>("/api/profile", json("PUT", input));
export const fetchQuestions = (params: URLSearchParams) =>
  api<{ questions: Question[]; groups: QuestionGroup[]; units: QuestionUnit[];
        matched_question_ids: number[];
        stats: { matched_questions: number; matched_groups: number; matched_singles: number; units: number };
        page: number; page_size: number; total_pages: number }>(
    "/api/questions?" + params.toString());
// 批量发布「全选当前筛选全部」：只取命中 id（轻量接口，后端分页后前端无全量数据）
export const fetchQuestionIds = (params: URLSearchParams) => {
  const p = new URLSearchParams(params); p.set("ids_only", "1");
  return api<{ group_ids: number[]; single_ids: number[];
    stats: { matched_questions: number; matched_groups: number; matched_singles: number; units: number } }>(
    "/api/questions?" + p.toString());
};
export const fetchBasket = () =>
  api<{ items: BasketItem[] }>("/api/basket");
export const saveBasket = (items: BasketItem[]) => api("/api/basket", json("POST", { items }));

// 题目管理（增删改查）
export const createQuestion = (input: QuestionInput) =>
  api<{ question: Question; warnings?: string[] }>("/api/questions", json("POST", input));
export const updateQuestion = (id: number, input: QuestionInput) =>
  api<{ question: Question; warnings?: string[] }>(`/api/questions/${id}`, json("PUT", input));
export const removeQuestion = (id: number) => api<{ ok: boolean; code: string }>(`/api/questions/${id}`, { method: "DELETE" });
// 复合题管理
export const createGroup = (input: GroupInput) =>
  api<{ group: QuestionGroup; warnings?: string[] }>("/api/groups", json("POST", input));
export const updateGroup = (id: number, input: GroupInput) =>
  api<{ group: QuestionGroup; warnings?: string[] }>(`/api/groups/${id}`, json("PUT", input));
export const removeGroup = (id: number) =>
  api<{ ok: boolean; code: string }>(`/api/groups/${id}`, { method: "DELETE" });
export const removeGroupItem = (groupId: number, questionId: number) =>
  api<{ ok: boolean; group: QuestionGroup }>(`/api/groups/${groupId}/items/${questionId}`, { method: "DELETE" });

// 试卷：先建卷，再批量插入题目
export const fetchPapers = () => api<{ papers: Paper[] }>("/api/papers");
export const fetchPaper = (id: number) => api<PaperDetail>(`/api/papers/${id}`);
export const createPaper = (title: string, status: string, items: BasketItem[], purpose = "", className = "") =>
  api<{ id: number; code: string; total_score: number; item_count: number }>(
    "/api/papers",
    json("POST", { title, status, items, purpose, class_name: className }),
  );
export const updatePaper = (id: number, patch: { title?: string; purpose?: string; class_name?: string; status?: string }) =>
  api<{ paper: Paper }>(`/api/papers/${id}`, json("PUT", patch));
export const addPaperItems = (id: number, items: BasketItem[]) =>
  api<{ ok: boolean; added: number; skipped: number; total_score: number; item_count: number }>(
    `/api/papers/${id}/items`,
    json("POST", { items }),
  );
export const removePaperItem = (paperId: number, itemId: number) =>
  api<{ ok: boolean; total_score: number; item_count: number }>(`/api/papers/${paperId}/items/${itemId}`, { method: "DELETE" });
export const removePaper = (id: number) => api(`/api/papers/${id}`, { method: "DELETE" });

export interface BackupStatus { last_backup_at: string | null; snapshots: { key: string; size: number; uploaded: string }[] }
export const fetchBackup = () => api<BackupStatus>("/api/backup");
export const createBackup = () => api<{ ok: boolean; key: string; questions: number; papers: number }>("/api/backup", { method: "POST" });

// 有界词典：知识点按域新增（同域同名/近似会被后端拦下提示复用），标签全局受控
export const createKnowledge = (name: string, domainCatalogId: number, force = false) =>
  api<{ knowledge: { id: number; name: string; domain_catalog_id: number } }>(
    "/api/knowledge", json("POST", { name, domain_catalog_id: domainCatalogId, force }));
export const createTag = (name: string, force = false) =>
  api<{ tag: { id: number; name: string }; reused: boolean }>("/api/tags", json("POST", { name, force }));

export interface BatchPublishResult {
  ok: boolean; published_questions: number; published_groups: number; cascaded_children: number; published_knowledge?: number; published_tags?: number;
  skipped_questions: number; skipped_groups: number; skipped: number;
  requested: { question_ids: number; group_ids: number };
}
export interface RecycleData {
  groups: (QuestionGroup & { deleted_at?: string })[];
  singles: (Question & { deleted_at?: string })[];
}
export const fetchRecycle = (params?: URLSearchParams) => api<RecycleData>("/api/recycle" + (params ? "?" + params.toString() : ""));
export const restoreQuestion = (id: number) =>
  api<{ ok: boolean; code: string; status: string }>(`/api/questions/${id}/restore`, { method: "POST" });
export const restoreGroup = (id: number) =>
  api<{ ok: boolean; code: string; status: string; restored_children: number }>(`/api/groups/${id}/restore`, { method: "POST" });

export const batchPublish = (questionIds: number[], groupIds: number[]) =>
  api<BatchPublishResult>("/api/questions/batch-publish", json("POST", { question_ids: questionIds, group_ids: groupIds }));

// API Key 管理（只允许网页登录；明文只在创建响应出现一次）
export interface ApiKeyInfo {
  id: number; name: string; key_prefix: string; scopes: string[];
  status: "active" | "revoked" | "expired"; expires_at: string | null;
  last_used_at: string | null; created_at: string; revoked_at: string | null;
}
export const fetchApiKeys = () =>
  api<{ keys: ApiKeyInfo[]; scopes: string[]; scope_labels: Record<string, string> }>("/api/api-keys");
export const createApiKey = (name: string, scopes: string[], expiresDays: number | null) =>
  api<{ ok: boolean; api_key: string; warning: string; key: ApiKeyInfo }>(
    "/api/api-keys", json("POST", { name, scopes, expires_days: expiresDays }));
export const revokeApiKey = (id: number) =>
  api<{ ok: boolean; status: string }>(`/api/api-keys/${id}/revoke`, { method: "POST" });

// 查看原文（默认登录后查看；公开链接生成/撤销只允许网页登录）
export interface SourceInfo {
  id: number; batch_id: number | null; file_name: string; mime_type: string; size_bytes: number;
  source_ref: string; source_no: string | null; page: number | null;
  has_public_link: boolean; has_preview?: boolean; view_url: string; download_url?: string;
}
export const fetchQuestionSource = (id: number) => api<{ source: SourceInfo }>(`/api/questions/${id}/source`);
export const fetchGroupSource = (id: number) => api<{ source: SourceInfo }>(`/api/groups/${id}/source`);
export const createPublicLink = (sourceFileId: number) =>
  api<{ ok: boolean; has_public_link: boolean; public_url: string }>(`/api/source-files/${sourceFileId}/public-link`, { method: "POST" });
export const revokePublicLink = (sourceFileId: number) =>
  api<{ ok: boolean; has_public_link: boolean }>(`/api/source-files/${sourceFileId}/public-link`, { method: "DELETE" });
