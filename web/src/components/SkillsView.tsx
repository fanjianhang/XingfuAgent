import { useState } from "react";
import { api, type Meta, type Skill } from "../api";

const ALL_TOOLS = ["Read", "Glob", "Grep", "Write", "Edit", "WebSearch", "WebFetch"];

const blank = (): Partial<Skill> => ({
  name: "", description: "", systemPrompt: "", allowedTools: ["Read", "Glob", "Grep"],
});

export function SkillsView({ meta, reloadMeta }: { meta: Meta; reloadMeta: () => Promise<void> }) {
  const [editing, setEditing] = useState<Partial<Skill> | null>(null);

  async function save() {
    if (!editing?.name?.trim()) return;
    if (editing.id) await api.updateSkill(editing.id, editing);
    else await api.createSkill(editing);
    setEditing(null);
    await reloadMeta();
  }
  async function remove(id: string) {
    if (!confirm("删除该技能？已启用它的会话会自动移除。")) return;
    await api.deleteSkill(id);
    await reloadMeta();
  }

  return (
    <div className="page">
      <div style={{ display: "flex", alignItems: "center" }}>
        <h2 style={{ flex: 1 }}>技能</h2>
        <button className="btn primary" onClick={() => setEditing(blank())}>＋ 新建技能</button>
      </div>
      <p style={{ color: "#6b6e74" }}>技能是会话底部的能力 chip：包含一段系统提示词与允许使用的工具。</p>

      <div className="card-grid" style={{ marginTop: 16 }}>
        {meta.skills.map((s) => (
          <div className="card" key={s.id}>
            <div style={{ display: "flex", gap: 8 }}>
              <h4 style={{ flex: 1 }}>{s.name}</h4>
              <button className="btn" onClick={() => setEditing({ ...s })}>编辑</button>
              <button className="btn" onClick={() => remove(s.id)}>删除</button>
            </div>
            <p>{s.description}</p>
            <div style={{ marginTop: 8 }}>
              {s.allowedTools.map((t) => <span key={t} className="chip" style={{ marginRight: 6 }}>{t}</span>)}
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <SkillEditor
          value={editing}
          onChange={setEditing}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SkillEditor(props: {
  value: Partial<Skill>;
  onChange: (s: Partial<Skill>) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const v = props.value;
  const tools = v.allowedTools ?? [];
  const toggle = (t: string) =>
    props.onChange({ ...v, allowedTools: tools.includes(t) ? tools.filter((x) => x !== t) : [...tools, t] });
  return (
    <div className="modal-backdrop" onClick={props.onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{v.id ? "编辑技能" : "新建技能"}</h3>
        <label className="field">名称<input value={v.name ?? ""} onChange={(e) => props.onChange({ ...v, name: e.target.value })} /></label>
        <label className="field">描述<input value={v.description ?? ""} onChange={(e) => props.onChange({ ...v, description: e.target.value })} /></label>
        <label className="field">系统提示词
          <textarea rows={4} value={v.systemPrompt ?? ""} onChange={(e) => props.onChange({ ...v, systemPrompt: e.target.value })} />
        </label>
        <div className="field">允许工具
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {ALL_TOOLS.map((t) => (
              <button key={t} className={`chip ${tools.includes(t) ? "" : "off"}`} onClick={() => toggle(t)}>{t}</button>
            ))}
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={props.onCancel}>取消</button>
          <button className="btn primary" onClick={props.onSave}>保存</button>
        </div>
      </div>
    </div>
  );
}
