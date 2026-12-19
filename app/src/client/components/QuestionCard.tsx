import { useEffect, useState } from "react";
import type { Question, QuestionGroup } from "../types";
import { Card, IconButton, Tag, TagList } from "./ui";
import { AttachmentImages, MaterialBody, isDuplicateTitle, normalizeRichHtml } from "./material";
import { qtypeLabel } from "../../shared/qtype";

// 题库浏览卡片（owner 2026-12-18 界面优化）：
// - 不显示题目编号（单题/复合题/小题编号全隐藏，搜索编号仍可用）
// - 复合题借参考布局的信息层级：顶部一行少量标签+右侧图标操作，材料纯文本无灰盒，
//   小题细左边线分隔、序号灰色，答案同行并以浅底色区分，底部一行小字来源/小题数
// - 标签精简：去掉上册/已发布/含 n 小题/复合题等无意义标签

const DIFFICULTY_TAG_CLASS: Record<number, string> = {
  1: "difficulty-basic bg-celadon-soft text-celadon",
  2: "difficulty-basic bg-celadon-soft text-celadon",
  3: "difficulty-medium bg-[#fef3c7] text-[#92400e]",
  4: "difficulty-hard bg-[#ffedd5] text-[#9a3412]",
  5: "difficulty-expert bg-[#fee2e2] text-[#991b1b]",
};

const DIFFICULTY_LABEL: Record<number, string> = { 1: "基础", 2: "基础", 3: "提升", 4: "拓展", 5: "拓展" };
export function DifficultyTag({ q, difficulty: diffProp, label }: { q?: Question; difficulty?: number; label?: string }) {
  const difficulty = Math.min(5, Math.max(1, diffProp ?? q?.difficulty ?? 1));
  return (
    <Tag tone="none" className={DIFFICULTY_TAG_CLASS[difficulty]} title={`难度 ${difficulty}`}>
      {label || q?.difficulty_label || DIFFICULTY_LABEL[difficulty]}
    </Tag>
  );
}

function ScoreTag({ score, total = false }: { score: number; total?: boolean }) {
  return (
    <Tag tone="none" className="score-tag bg-[#eef2f7] font-medium text-[#475569]" title={total ? "复合题总分" : "分值"}>
      {total ? `共 ${score} 分` : `${score} 分`}
    </Tag>
  );
}

function AnswerBlock({ q }: { q: Question }) {
  return (
    <div className="answer-block mt-1.5 rounded-md bg-[#f2f7e8] px-2.5 py-1.5 text-[13px] leading-5 text-[#3f6212]">
      <p>
        <span className="font-medium">答案：</span>
        {q.answer_html ? <span className="[&>div]:inline [&>p]:inline" dangerouslySetInnerHTML={{ __html: normalizeRichHtml(q.answer_html) }} /> : q.answer_text || "（无）"}
      </p>
      {q.explanation && <p className="mt-0.5 text-xs leading-5 text-[#5b7553]">解析：{q.explanation}</p>}
    </div>
  );
}

function Options({ q }: { q: Question }) {
  if (!q.options.length) return null;
  return (
    <div className="options-row mt-1 ml-0 flex flex-wrap gap-x-6 gap-y-0.5 font-song text-[14px] leading-6">
      {q.options.map((o) => (
        <span key={o.id}>
          {o.label}. {o.content_html ? <span dangerouslySetInnerHTML={{ __html: normalizeRichHtml(o.content_html) }} /> : o.content_text}
        </span>
      ))}
    </div>
  );
}

export default function QuestionCard({
  q,
  inBasket,
  onToggle,
  forceShowAnswer = false,
}: {
  q: Question;
  inBasket: boolean;
  onToggle: (q: Question, on: boolean) => void;
  forceShowAnswer?: boolean;
}) {
  const [ownShow, setOwnShow] = useState(false);
  const [showMaterial, setShowMaterial] = useState(false); // 单题材料默认折叠
  const showAnswer = forceShowAnswer || ownShow;
  return (
    <Card className={`px-3.5 py-3 ${inBasket ? "border-celadon" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <Tag>{qtypeLabel(q.qtype)}</Tag>
          <DifficultyTag q={q} />
          <TagList max={2} items={[...(q.section ? [{ label: q.section, tone: "warn" as const }] : []), ...q.knowledge.map((k) => ({ label: k })), ...(q.tags || []).map((t) => ({ label: t, tone: "warn" as const }))]} />
          {!!q.used_count && <span className="text-xs text-cinnabar">已用 {q.used_count} 次</span>}
          <ScoreTag score={q.default_score ?? 5} />
        </div>
        <div className="flex shrink-0 flex-row items-center gap-1.5">
          <IconButton
            icon="basket"
            label={inBasket ? "已加入选题篮，点击移出" : "加入选题篮"}
            active={inBasket}
            aria-pressed={inBasket}
            onClick={() => onToggle(q, !inBasket)}
          />
          <IconButton
            icon={showAnswer ? "eyeOff" : "eye"}
            label={showAnswer ? "收起答案" : "看答案"}
            aria-expanded={showAnswer}
            onClick={() => setOwnShow((v) => !(forceShowAnswer || v))}
          />
        </div>
      </div>

      {q.material && (
        <div className="mt-2">
          <div className="flex items-center gap-1.5">
            <IconButton
              icon={showMaterial ? "chevronUp" : "book"}
              label={showMaterial ? "收起材料" : "查看材料"}
              variant="quiet"
              aria-expanded={showMaterial}
              onClick={() => setShowMaterial((v) => !v)}
            />
            {q.material.title && <span className="text-[13px] text-muted">{q.material.title}</span>}
          </div>
          {showMaterial && <MaterialBody material={q.material} showTitle={false} className="mt-1" />}
        </div>
      )}

      <div className="mt-1.5 font-song text-[14px] leading-6">
        {q.stem_html ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: normalizeRichHtml(q.stem_html) }} /> : <p>{q.stem_text}</p>}
        <AttachmentImages attachments={q.attachments} />
      </div>
      <Options q={q} />
      {showAnswer && <AnswerBlock q={q} />}
    </Card>
  );
}

export function CompositeCard({
  g,
  groupInBasket,
  childInBasket,
  onToggleGroup,
  onToggleChild,
  forceShowAnswer = false,
  onlyMatched = false,
  autoExpand = false,
}: {
  g: QuestionGroup;
  groupInBasket: boolean;
  childInBasket: (q: Question) => boolean;
  onToggleGroup: (g: QuestionGroup, on: boolean) => void;
  onToggleChild: (q: Question, on: boolean) => void;
  forceShowAnswer?: boolean;
  onlyMatched?: boolean;
  autoExpand?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  // 题库浏览复合题默认展开（owner 2026-12-18 04:10 最新口径，取代同日两处折叠）：
  // 浏览页默认展开材料+全部小题，可手动收起；搜索命中小题时确保展开并高亮。
  // 题目管理仍默认折叠（QuestionManage 独立状态，不受此影响）。
  const [expanded, setExpanded] = useState(true);
  useEffect(() => { if (autoExpand) setExpanded(true); }, [autoExpand]);
  const matched = new Set(g.matched_child_ids ?? g.child_ids);
  const children = onlyMatched ? g.children.filter((q) => matched.has(q.id)) : g.children;
  const showAnswers = forceShowAnswer || showAll;
  // 主题干只显示一次：组标题与主题干/材料标题重复时去重
  const heading = g.title || g.stem_text || "";
  const stemIsHeading = isDuplicateTitle(g.stem_text, heading);
  const materialTitleDup =
    isDuplicateTitle(g.material?.title, heading) || isDuplicateTitle(g.material?.title, g.stem_text);

  return (
    <Card className={`px-3.5 py-3 ${groupInBasket ? "border-celadon" : ""}`}>
      {/* 顶部一行：少量标签在左，图标操作靠右 */}
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {g.difficulty != null && <DifficultyTag difficulty={g.difficulty} label={g.difficulty_label} />}
          <TagList
            max={3}
            items={[
              ...(g.section ? [{ label: g.section, tone: "warn" as const }] : []),
              ...g.knowledge.map((k) => ({ label: k })),
              ...(g.tags || []).map((t) => ({ label: t, tone: "warn" as const })),
            ]}
          />
          <ScoreTag score={g.total_score} total />
        </div>
        <div className="flex shrink-0 flex-row items-center gap-1.5">
          <IconButton
            icon="layers"
            label={groupInBasket ? "已加入整组，点击取消整组" : "加入整组"}
            active={groupInBasket}
            aria-pressed={groupInBasket}
            onClick={() => onToggleGroup(g, !groupInBasket)}
          />
          <IconButton
            icon={expanded ? "chevronUp" : "chevronDown"}
            label={expanded ? "收起" : "展开"}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          />
          {expanded && (
            <IconButton
              icon={showAnswers ? "eyeOff" : "eye"}
              label={showAnswers ? "收起答案" : "看答案"}
              aria-expanded={showAnswers}
              onClick={() => setShowAll((v) => !v)}
            />
          )}
        </div>
      </div>

      {heading && <p className="mt-1.5 font-song text-[15px] leading-6 font-semibold">{heading}</p>}
      {expanded && (g.stem_html || g.stem_text) && !stemIsHeading && (
        <div className="font-song text-[14px] leading-6">
          {g.stem_html ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: normalizeRichHtml(g.stem_html) }} /> : <p>{g.stem_text}</p>}
        </div>
      )}
      {/* 材料纯文本直接排版，无灰底容器；标题与主题干重复时不再显示 */}
      {expanded && g.material && (
        <MaterialBody material={g.material} showTitle={!materialTitleDup} className="mt-1.5" />
      )}

      {expanded && (
        <div className="mt-2.5 space-y-2.5">
          {children.map((q, idx) => {
            const inBasket = childInBasket(q);
            const isMatched = matched.has(q.id);
            const partial = g.matched_count != null && g.matched_count < g.child_count;
            return (
              <div
                key={q.id}
                className={`border-l-2 pl-3 ${isMatched && partial ? "border-[#e8c87a] bg-[#fffaf0]" : "border-line"}`}
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] text-muted">{q.sub_label || `（${idx + 1}）`}</span>
                      <Tag>{qtypeLabel(q.qtype)}</Tag>
                      <DifficultyTag q={q} />
                      <TagList max={2} items={[...(q.section ? [{ label: q.section, tone: "warn" as const }] : []), ...q.knowledge.map((k) => ({ label: k })), ...(q.tags || []).map((t) => ({ label: t, tone: "warn" as const }))]} />
                      <ScoreTag score={q.default_score ?? 5} />
                    </div>
                    <div className="mt-0.5 font-song text-[14px] leading-6">
                      {q.stem_html ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: normalizeRichHtml(q.stem_html) }} /> : <p>{q.stem_text}</p>}
                      <AttachmentImages attachments={q.attachments} />
                    </div>
                    <Options q={q} />
                    {showAnswers && <AnswerBlock q={q} />}
                  </div>
                  <IconButton
                    icon="basket"
                    label={
                      groupInBasket
                        ? "已随整组加入，取消整组后可单独选择"
                        : inBasket
                          ? "已加入选题篮，点击移出"
                          : "只把这一小题加入选题篮"
                    }
                    active={groupInBasket || inBasket}
                    disabled={groupInBasket}
                    aria-pressed={groupInBasket || inBasket}
                    onClick={() => onToggleChild(q, !inBasket)}
                  />
                </div>
              </div>
            );
          })}
          {onlyMatched && children.length < g.children.length && (
            <p className="text-xs text-muted">
              只看命中小题：已隐藏 {g.children.length - children.length} 道未命中小题，整组加入仍包含全部 {g.child_count} 小题。
            </p>
          )}
        </div>
      )}

      {/* 底部一行小字：小题数 / 来源 */}
      <p className="mt-2.5 text-xs text-muted">
        {g.child_count} 小题{g.source_ref ? ` · 来源：${g.source_ref}` : ""}
      </p>
    </Card>
  );
}
