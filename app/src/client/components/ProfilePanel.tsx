// 个人信息（站长 2026-12-20 定）：姓名/任教年级/科目/学期模式。
// 题库浏览、题目管理首次进入默认选中这里配置的科目/年级/册别；手动改筛选后以手动为准。
import { useEffect, useState } from "react";
import type { CatalogNode, Profile } from "../types";
import { saveProfile } from "../api";
import { Card, IconButton, Input, Select } from "./ui";
import { GRADES, SUBJECTS } from "./FilterPanel";

/** 按个人信息在目录树里定位默认册别；科目/年/册任一无对应节点返回 null（保持现有默认） */
export function resolveProfileBook(catalog: CatalogNode[], profile: Profile | null):
  { subjectId: string; gradeId: string; bookId: string } | null {
  if (!profile?.configured || !profile.subject || !profile.grade) return null;
  const subject = catalog.find((n) => n.node_type === "subject" && n.name === profile.subject);
  if (!subject) return null;
  const grade = catalog.find((n) => n.node_type === "grade" && n.name === profile.grade && n.parent_id === subject.id);
  if (!grade) return null;
  const book = catalog.find((n) => n.node_type === "volume" && n.name === profile.semester && n.parent_id === grade.id);
  if (!book) return null;
  return { subjectId: String(subject.id), gradeId: String(grade.id), bookId: String(book.id) };
}

export default function ProfilePanel({ profile, onClose, onSaved, fail }: {
  profile: Profile | null;
  onClose: () => void;
  onSaved: (p: Profile) => void;
  fail: (msg: string) => void;
}) {
  const [name, setName] = useState(profile?.name ?? "");
  const [grade, setGrade] = useState(profile?.grade ?? "");
  const [subject, setSubject] = useState(profile?.subject ?? "");
  const [mode, setMode] = useState<Profile["semester_mode"]>(profile?.semester_mode ?? "auto");
  const [saving, setSaving] = useState(false);
  const effective = mode === "auto" ? (profile?.auto_semester ?? "上册") : mode;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async () => {
    setSaving(true);
    try {
      const d = await saveProfile({ name: name.trim(), grade, subject, semester_mode: mode });
      onSaved(d.profile);
    } catch (e) { fail("个人信息保存失败：" + (e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:p-6"
      role="dialog" aria-modal="true" aria-label="个人信息" onClick={onClose}>
      <Card className="w-full max-w-md px-3 py-2.5 shadow-xl">
        <div onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold">个人信息</span>
            <span className="text-xs text-muted">浏览/管理默认选中配置的科目、年级与册别</span>
            <span className="flex-1" />
            <IconButton icon="x" label="取消（不保存）" variant="quiet" onClick={onClose} />
            <IconButton icon={saving ? "loader" : "save"} label={saving ? "保存中…" : "保存"} variant="primary" disabled={saving} onClick={save} />
          </div>
          <div className="mt-2.5 grid gap-2.5">
            <label className="text-xs text-muted">姓名
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="如：刘老师"
                className="mt-1 w-full" aria-label="姓名" maxLength={30} />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="text-xs text-muted">任教年级
                <Select value={grade} onChange={(e) => setGrade(e.target.value)} className="mt-1 w-full" aria-label="任教年级">
                  <option value="">未设置</option>
                  {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                </Select>
              </label>
              <label className="text-xs text-muted">科目
                <Select value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1 w-full" aria-label="科目">
                  <option value="">未设置</option>
                  {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </Select>
              </label>
            </div>
            <label className="text-xs text-muted">学期
              <Select value={mode} onChange={(e) => setMode(e.target.value as Profile["semester_mode"])}
                className="mt-1 w-full" aria-label="学期模式">
                <option value="auto">自动判断（按时间）</option>
                <option value="上册">上册（手动）</option>
                <option value="下册">下册（手动）</option>
              </Select>
            </label>
            <p className="text-xs leading-5 text-muted">
              当前生效：{subject || "未设科目"}{grade || ""}{effective}
              {mode === "auto" ? "（自动：8月–次年1月上册，2月–7月下册）" : "（手动）"}
              。保存后浏览/管理立即按此默认选中；手动改筛选后以手动为准，刷新页面重新按个人信息默认。
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
