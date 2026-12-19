// API 接口 / API Key 管理（2026-12-18 定）：
// 给 Muse / 外部工具留接口——拿 api_key 调 /api/* 选题、出卷、录题。
// 明文只在创建后显示一次；列表只显前缀；可设权限范围与有效期，可随时吊销。
import { useCallback, useEffect, useState } from "react";
import { createApiKey, fetchApiKeys, revokeApiKey, type ApiKeyInfo } from "../api";
import { Card, IconButton, Input, Select, Tag } from "./ui";

const fmt = (t: string | null) => (t ? new Date(t).toLocaleString("zh-CN", { hour12: false }) : "—");
const STATUS_LABEL: Record<string, string> = { active: "使用中", revoked: "已吊销", expired: "已过期" };

export default function ApiKeysPanel({ onError, onNotice }: {
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}) {
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [scopeLabels, setScopeLabels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("Muse");
  const [scopes, setScopes] = useState<string[]>(["read", "papers:write", "questions:write"]);
  const [expiry, setExpiry] = useState("365");
  const [creating, setCreating] = useState(false);
  const [freshKey, setFreshKey] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await fetchApiKeys();
      setKeys(d.keys);
      setScopeLabels(d.scope_labels);
    } catch (e) {
      onError("API Key 列表加载失败：" + (e as Error).message);
    } finally { setLoading(false); }
  }, [onError]);
  useEffect(() => { load(); }, [load]);

  const toggleScope = (s: string) =>
    setScopes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const onCreate = async () => {
    if (!name.trim()) { onError("请给 key 起个名字（如 Muse）"); return; }
    if (!scopes.length) { onError("至少选一个权限范围"); return; }
    setCreating(true);
    try {
      const d = await createApiKey(name.trim(), scopes, expiry === "" ? null : +expiry);
      setFreshKey(d.api_key);
      onNotice(`已生成「${d.key.name}」的 API Key，明文只显示这一次，请立即复制保存。`);
      await load();
    } catch (e) {
      onError("生成失败：" + (e as Error).message);
    } finally { setCreating(false); }
  };

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(freshKey);
      onNotice("API Key 已复制。交给 Muse 时请走安全录入，不要把明文发在聊天里。");
    } catch {
      onError("复制失败，请手动选中框里的 key 复制。");
    }
  };

  const onRevoke = async (k: ApiKeyInfo) => {
    if (!confirm(`吊销「${k.name}」（${k.key_prefix}…）？吊销后立即失效、不可恢复，拿着它调接口的工具会马上被拒。`)) return;
    try {
      await revokeApiKey(k.id);
      onNotice(`已吊销「${k.name}」。`);
      await load();
    } catch (e) {
      onError("吊销失败：" + (e as Error).message);
    }
  };

  return (
    <div className="space-y-2.5">
      <Card className="px-3.5 py-3">
        <h2 className="text-[14px] font-semibold">API 接口</h2>
        <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted">
          给 Muse / 外部工具留的接口：拿着 api_key 就能调题库接口选题、出卷、录题，
          不用网页登录。key 等同题库钥匙（含答案），不要外发；泄露了在这里吊销即可。
          接口清单见 <code className="rounded bg-primary-soft px-1">GET /api/docs</code>，
          验 key 用 <code className="rounded bg-primary-soft px-1">GET /api/whoami</code>。
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-[13px]">
            <span className="mb-1 block text-muted">名称</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="如 Muse" className="w-40" aria-label="key 名称" />
          </label>
          <label className="text-[13px]">
            <span className="mb-1 block text-muted">有效期</span>
            <Select value={expiry} onChange={(e) => setExpiry(e.target.value)} aria-label="有效期">
              <option value="30">30 天</option>
              <option value="90">90 天</option>
              <option value="180">180 天</option>
              <option value="365">365 天</option>
              <option value="">永不过期</option>
            </Select>
          </label>
          <IconButton icon="key" label="生成 API Key" variant="primary" disabled={creating} onClick={onCreate} />
        </div>
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {Object.entries(scopeLabels).map(([s, label]) => (
            <label key={s} className="flex cursor-pointer items-center gap-1.5 text-[13px] select-none">
              <input type="checkbox" checked={s === "read" || scopes.includes(s)} disabled={s === "read"} title={s === "read" ? "只读为基础权限，生成 key 时必然带上" : undefined} onChange={() => toggleScope(s)} className="accent-[#2f6f6a]" />
              {label}
              <code className="text-[11px] text-muted">{s}</code>
            </label>
          ))}
        </div>
        {freshKey && (
          <div className="mt-3 rounded border border-cinnabar/40 bg-[#fdf0ed] px-3 py-2.5">
            <p className="text-[13px] font-medium text-cinnabar">明文只显示这一次，关掉就再也看不到了，请立即复制保存：</p>
            <div className="mt-1.5 flex items-center gap-1.5">
              <Input value={freshKey} readOnly onFocus={(e) => e.target.select()} className="min-w-0 flex-1 font-mono text-[12px]" aria-label="新生成的 API Key" />
              <IconButton icon="copy" label="复制 API Key" variant="primary" onClick={onCopy} />
              <IconButton icon="x" label="关闭（明文将不再显示）" variant="quiet" onClick={() => setFreshKey("")} />
            </div>
          </div>
        )}
      </Card>

      <Card className="px-3.5 py-3">
        <h3 className="text-[14px] font-semibold">已有 Key</h3>
        {loading ? (
          <p className="py-3 text-sm text-muted">加载中…</p>
        ) : keys.length === 0 ? (
          <p className="py-3 text-sm text-muted">还没有 key。上面生成一个给 Muse，之后选题、出卷就可以直接在对话里叫它做了。</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="py-1.5 pr-3 font-medium">名称</th>
                  <th className="py-1.5 pr-3 font-medium">前缀</th>
                  <th className="py-1.5 pr-3 font-medium">权限</th>
                  <th className="py-1.5 pr-3 font-medium">状态</th>
                  <th className="py-1.5 pr-3 font-medium">有效期至</th>
                  <th className="py-1.5 pr-3 font-medium">最近使用</th>
                  <th className="py-1.5 pr-3 font-medium">创建时间</th>
                  <th className="py-1.5 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} className={`border-b border-line/60 ${k.status !== "active" ? "text-muted" : ""}`}>
                    <td className="py-1.5 pr-3 font-medium">{k.name}</td>
                    <td className="py-1.5 pr-3 font-mono text-[12px]">{k.key_prefix}…</td>
                    <td className="py-1.5 pr-3">
                      <span className="flex flex-wrap gap-1">
                        {k.scopes.map((s) => <Tag key={s} title={scopeLabels[s] || s}>{s}</Tag>)}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3">
                      <Tag tone={k.status === "active" ? "soft" : "warn"}>{STATUS_LABEL[k.status] || k.status}</Tag>
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{k.expires_at ? fmt(k.expires_at) : "永不过期"}</td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{fmt(k.last_used_at)}</td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">{fmt(k.created_at)}</td>
                    <td className="py-1.5">
                      {k.status === "active" && (
                        <IconButton icon="ban" label={`吊销「${k.name}」`} variant="danger" onClick={() => onRevoke(k)} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[13px] leading-6 text-muted">
          调用方式：请求头带 <code className="rounded bg-primary-soft px-1">Authorization: Bearer &lt;api_key&gt;</code>，
          例如 <code className="rounded bg-primary-soft px-1">curl -H "Authorization: Bearer $QB_API_KEY" {typeof location !== "undefined" ? location.origin : ""}/api/whoami</code>。
          api_key 不能管理 key 本身，增发/吊销只能网页登录后在这里操作。
        </p>
      </Card>
    </div>
  );
}
