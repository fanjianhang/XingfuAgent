import { useState } from "react";
import type { Meta } from "../api";

export function AutomationView(props: {
  meta: Meta;
  projectName?: string;
  canRun: boolean;
  onRun: (templateId: string) => Promise<void>;
}) {
  const [running, setRunning] = useState<string>();
  const groups = Array.from(new Set(props.meta.automations.map((a) => a.group)));

  async function run(id: string) {
    if (!props.canRun || running) return;
    setRunning(id);
    try { await props.onRun(id); } finally { setRunning(undefined); }
  }

  return (
    <div className="page">
      <h2>自动化</h2>
      <p style={{ color: "#9a9ca1" }}>
        {props.canRun
          ? <>点击卡片，将在当前项目「{props.projectName}」工作区内运行该自动化并打开结果会话。</>
          : "请先在左侧选择一个项目。"}
      </p>
      {groups.map((g) => (
        <div key={g} style={{ marginTop: 24 }}>
          <h4>{g}</h4>
          <div className="card-grid">
            {props.meta.automations.filter((a) => a.group === g).map((a) => (
              <button
                key={a.id}
                className="card auto-card"
                disabled={!props.canRun || !!running}
                onClick={() => run(a.id)}
              >
                <h4>{a.name}</h4>
                <p style={{ color: "#aeb0b5" }}>{a.description}</p>
                <div className="run-hint">{running === a.id ? "运行中…" : "▶ 运行"}</div>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
