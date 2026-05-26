import type { Meta } from "../api";

export function PluginsView({ meta }: { meta: Meta }) {
  return (
    <div className="page">
      <h2>插件</h2>
      <p style={{ color: "#6b6e74" }}>
        插件为智能体提供额外工具。可在每个会话底部按需开关；开启后对应工具会注入到该会话的智能体。
        {meta.isolation === "path-guard" && "（网络类工具不触碰文件系统，跨工作区安全。）"}
      </p>
      <div className="card-grid" style={{ marginTop: 16 }}>
        {meta.plugins.map((p) => (
          <div className="card" key={p.id}>
            <h4>{p.name}</h4>
            <p>{p.description}</p>
            <div style={{ marginTop: 8 }}>
              {p.tools.map((t) => <span key={t} className="chip" style={{ marginRight: 6 }}>{t}</span>)}
            </div>
            <div style={{ marginTop: 8, fontSize: 12, color: "#9a9ca1" }}>
              默认 {p.enabledByDefault ? "开启" : "关闭"} · 在会话中开关
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
