export interface CatalogNode {
  id: number;
  parent_id: number | null;
  node_type: string;
  name: string;
  sort_order?: number;
  question_count?: number;
  extra_json?: string | null;
}
export interface KnowledgePoint {
  id: number;
  parent_id: number | null;
  domain_catalog_id?: number | null;
  domain_label?: string;
  name: string;
  question_count?: number;
  status?: string;
}
export interface Domain {
  id: number;
  label: string;
  question_count?: number;
}
export interface Meta {
  env: string;
  catalog: CatalogNode[];
  domains?: Domain[];
  knowledge: KnowledgePoint[];
  sections?: { id: number; code: string; name: string; question_count?: number }[];
  qtypes: string[];
  tags: string[];
  tag_counts?: { name: string; question_count: number; status?: string }[];
  stats?: { questions: number; papers: number; basket: number; materials: number; groups?: number; group_children?: number; units?: number };
}
export interface Attachment { id: number; file_name?: string; mime_type?: string }
/** 个人信息（站长 2026-12-20 定）：浏览/管理默认选中配置的科目/年级/册别 */
export interface Profile {
  name: string;
  grade: string;
  subject: string;
  semester_mode: "auto" | "上册" | "下册";
  semester: "上册" | "下册";
  auto_semester: "上册" | "下册";
  configured: boolean;
  updated_at: string | null;
}
export interface Option {
  id: number;
  label: string;
  content_html?: string;
  content_text: string;
  is_correct?: number;
}
export interface Question {
  id: number;
  code: string;
  catalog_node_id?: number | null;
  catalog_name?: string;
  ability_level?: string;
  status?: string;
  deleted_at?: string | null;
  version?: number;
  est_minutes?: number | null;
  source_ref?: string;
  tags?: string[];
  knowledge_ids?: number[];
  updated_at?: string;
  qtype: string;
  difficulty: number;
  difficulty_label: string;
  stem_html?: string;
  stem_text: string;
  answer_html?: string;
  answer_text?: string;
  explanation?: string;
  default_score?: number;
  used_count?: number;
  knowledge: string[];
  section_id?: number | null;
  section?: string | null;
  options: Option[];
  attachments?: Attachment[];
  material?: { id: number; title?: string; body_html?: string; body_text?: string; attachments?: Attachment[] } | null;
  kind?: "single";
  group_id?: number | null;
  group_code?: string | null;
  group_title?: string | null;
  sub_label?: string | null;
  has_source?: boolean;
  source_file_id?: number | null;
  has_public_link?: boolean;
}
export interface QuestionGroup {
  kind: "group";
  id: number;
  code: string;
  title: string;
  stem_html?: string;
  stem_text?: string;
  material_id?: number | null;
  catalog_node_id?: number | null;
  catalog_name?: string;
  status?: string;
  deleted_at?: string | null;
  source_ref?: string;
  attachments?: Attachment[];
  material?: { id: number; title?: string; body_html?: string; body_text?: string; attachments?: Attachment[] } | null;
  children: Question[];
  child_ids: number[];
  child_count: number;
  total_score: number;
  difficulty?: number;
  difficulty_label?: string;
  difficulty_auto?: number;
  difficulty_override?: number | null;
  knowledge: string[];
  tags: string[];
  section_id?: number | null;
  section?: string | null;
  matched_child_ids?: number[];
  matched_count?: number;
  has_source?: boolean;
  source_file_id?: number | null;
  has_public_link?: boolean;
}
export type QuestionUnit = Question | QuestionGroup;
export interface GroupInput {
  title: string;
  stem_text: string;
  status: string;
  catalog_node_id: number | null;
  material_id?: number | null;
  tags: string[];
  child_ids: number[];
  source_ref: string;
  difficulty_override?: number | null;
}
export interface BasketItem {
  kind?: "single" | "group";
  question_id: number | null;
  group_id?: number | null;
  code: string;
  title?: string;
  child_ids?: number[];
  child_count?: number;
  parent_group_id?: number | null;
  parent_group_code?: string | null;
  parent_group_title?: string | null;
  score: number;
  section: string;
}
export interface Paper {
  id: number;
  code: string;
  title: string;
  status: string;
  total_score: number;
  item_count: number;
  purpose?: string;
  class_name?: string;
  created_at?: string;
}
export interface PaperItem {
  id: number;
  paper_id: number;
  question_id: number | null;
  group_id?: number | null;
  question_code: string;
  sort_order: number;
  score: number;
  section_id?: number | null;
  snapshot: Partial<Omit<Question, "kind">> & { stem_text?: string; qtype?: string; kind?: string; title?: string; children?: Question[] };
}
export interface PaperDetail {
  paper: Paper;
  items: PaperItem[];
  sections: { id: number; title: string; sort_order: number }[];
}
export interface QuestionInput {
  stem_text: string;
  answer_text: string;
  explanation: string;
  qtype: string;
  difficulty: number;
  ability_level: string;
  default_score: number;
  est_minutes: number | null;
  status: string;
  catalog_node_id: number | null;
  section_id?: number | null;
  knowledge_ids: number[];
  tags: string[];
  options: { label: string; content_text: string; is_correct: number }[];
  source_ref: string;
}
export const SECTIONS = ["选择题", "填空题", "阅读题", "简答题", "写作题", "题目"];
