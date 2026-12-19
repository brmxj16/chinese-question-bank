/**
 * 题型中文映射词典（唯一出处，显示层专用）。
 * 数据库 questions.qtype 存英文代码不变；所有界面/预览只显示中文名。
 * 新题型录题前先在此加映射（见录题 Skill 协议），未知代码兜底「其他题型」。
 */
export const QTYPE_LABELS: Record<string, string> = {
  choice: "单选题",
  multi: "多选题",
  judge: "判断题",
  fill: "填空题",
  sort: "排序题",
  match: "连线题",
  short: "简答题",
  reading: "朗读题",
  writing: "写作题",
  composite: "复合题",
};

/** qtype 代码 → 中文名；已是中文名原样返回；未知代码兜底「其他题型」。 */
export function qtypeLabel(qtype: string | null | undefined): string {
  if (!qtype) return "其他题型";
  if (QTYPE_LABELS[qtype]) return QTYPE_LABELS[qtype];
  if (/[一-鿿]/.test(qtype)) return qtype;
  return "其他题型";
}
