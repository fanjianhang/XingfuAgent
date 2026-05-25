import type { Meta } from "../api";

export function AgentsView({ meta }: { meta: Meta }) {
  return (
    <div className="page">
      <h2>智能体 / 技能</h2>
      <p style={{ color: "#6b6e74" }}>
        可在会话底部以 chip 形式启用这些技能。每个技能拥有独立的系统提示词与允许使用的工具集合。
      </p>
      <div className="card-grid" style={{ marginTop: 16 }}>
        {meta.skills.map((s) => (
          <div className="card" key={s.id}>
            <h4>{s.name}</h4>
            <p>{s.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
