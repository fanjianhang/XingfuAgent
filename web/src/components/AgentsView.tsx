import { useState } from "react";
import { api, type Agent, type Meta } from "../api";

const blank = (model: string): Partial<Agent> => ({
  name: "", description: "", systemPrompt: "", model, skillIds: [],
});

export function AgentsView({ meta, reloadMeta }: { meta: Meta; reloadMeta: () => Promise<void> }) {
  const [editing, setEditing] = useState<Partial<Agent> | null>(null);

  async function save() {
    if (!editing?.name?.trim()) return;
    if (editing.id) await api.updateAgent(editing.id, editing);
    else await api.createAgent(editing);
    setEditing(null);
    await reloadMeta();
  }
  async function remove(id: string) {
    if (!confirm("删除该智能体？")) return;
    try { await api.deleteAgent(id); await reloadMeta(); }
    catch (e) { alert((e as Error).message); }
  }

  return (
    <div className="page">
      <div style={{ display: "flex", alignItems: "center" }}>
        <h2 style={{ flex: 1 }}>智能体</h2>
        <button className="btn primary" onClick={() => setEditing(blank(meta.models[1]?.id ?? ""))}>＋ 新建智能体</button>
      </div>
      <p style={{ color: "#6b6e74" }}>智能体是一种“人设”：自带系统提示词、默认模型与一组技能，可在会话中一键选用。</p>

      <div className="card-grid" style={{ marginTop: 16 }}>
        {meta.agents.map((a) => (
          <div className="card" key={a.id}>
            <div style={{ display: "flex", gap: 8 }}>
              <h4 style={{ flex: 1 }}>{a.name}{a.builtin && <span className="badge" style={{ marginLeft: 6 }}>内置</span>}</h4>
              <button className="btn" onClick={() => setEditing({ ...a })}>编辑</button>
              {!a.builtin && <button className="btn" onClick={() => remove(a.id)}>删除</button>}
            </div>
            <p>{a.description}</p>
            <div style={{ marginTop: 8, fontSize: 12, color: "#9a9ca1" }}>
              模型：{meta.models.find((m) => m.id === a.model)?.label ?? a.model}　·
              技能：{a.skillIds.map((id) => meta.skills.find((s) => s.id === id)?.name).filter(Boolean).join("、") || "无"}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{editing.id ? "编辑智能体" : "新建智能体"}</h3>
            <label className="field">名称<input value={editing.name ?? ""} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
            <label className="field">描述<input value={editing.description ?? ""} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></label>
            <label className="field">系统提示词
              <textarea rows={4} value={editing.systemPrompt ?? ""} onChange={(e) => setEditing({ ...editing, systemPrompt: e.target.value })} />
            </label>
            <label className="field">默认模型
              <select value={editing.model} onChange={(e) => setEditing({ ...editing, model: e.target.value })}>
                {meta.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <div className="field">包含技能
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                {meta.skills.map((s) => {
                  const on = (editing.skillIds ?? []).includes(s.id);
                  return (
                    <button key={s.id} className={`chip ${on ? "" : "off"}`}
                      onClick={() => setEditing({
                        ...editing,
                        skillIds: on ? (editing.skillIds ?? []).filter((x) => x !== s.id) : [...(editing.skillIds ?? []), s.id],
                      })}>{s.name}</button>
                  );
                })}
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn" onClick={() => setEditing(null)}>取消</button>
              <button className="btn primary" onClick={save}>保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
