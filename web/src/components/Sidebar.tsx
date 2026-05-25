import { useEffect, useState } from "react";
import { api, type Conversation, type Project } from "../api";
import type { View } from "../App";

function ago(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return "刚刚";
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}小时`;
  return `${Math.floor(h / 24)}天`;
}

export function Sidebar(props: {
  view: View;
  setView: (v: View) => void;
  projects: Project[];
  activeProject?: string;
  setActiveProject: (id: string) => void;
  activeConv?: string;
  setActiveConv: (id?: string) => void;
  onNewProject: () => void;
  reloadKey: string;
}) {
  const [convs, setConvs] = useState<Conversation[]>([]);

  useEffect(() => {
    if (props.activeProject) api.conversations(props.activeProject).then(setConvs);
    else setConvs([]);
  }, [props.activeProject, props.reloadKey, props.activeConv]);

  const nav = (icon: string, label: string, v?: View, disabled?: boolean) => (
    <button
      className={`nav-item ${v && props.view === v ? "active" : ""} ${disabled ? "disabled" : ""}`}
      onClick={() => v && !disabled && props.setView(v)}
    >
      <span className="nav-icon">{icon}</span>{label}
    </button>
  );

  return (
    <div className="sidebar">
      <div className="logo">
        <img
          className="logo-img"
          src="/logo.png"
          alt="XingfuAgent"
          onError={(e) => {
            const img = e.currentTarget;
            img.style.display = "none";
            (img.nextElementSibling as HTMLElement | null)?.style.removeProperty("display");
          }}
        />
        <span className="mark" style={{ display: "none" }}>◎</span>
        XingfuAgent
      </div>
      <button className="nav-item" onClick={() => { props.setActiveConv(undefined); props.setView("chat"); }}>
        <span className="nav-icon">✎</span>新建聊天
      </button>
      {nav("◈", "智能体", "agents")}
      {nav("▤", "技能", "agents")}
      {nav("⊕", "插件", undefined, true)}
      {nav("◷", "自动化", "automation")}
      {nav("⚇", "用户管理", "admin")}

      <div className="section-label">项目</div>
      {props.projects.map((p) => (
        <div key={p.id}>
          <button className="proj-head" onClick={() => props.setActiveProject(p.id)} style={{ width: "100%", background: "none", border: "none" }}>
            <span className="nav-icon">▸</span>
            <span>{p.name}</span>
            {p.badge && <span className="badge">{p.badge}</span>}
            <span style={{ flex: 1 }} />
            <span
              title="新建会话"
              onClick={(e) => { e.stopPropagation(); props.setActiveProject(p.id); props.setActiveConv(undefined); }}
            >＋</span>
          </button>
          {props.activeProject === p.id && convs.map((c) => (
            <button
              key={c.id}
              className={`conv ${props.activeConv === c.id ? "active" : ""}`}
              onClick={() => props.setActiveConv(c.id)}
            >
              <span className="title">{c.title}</span>
              <span className="time">{ago(c.updatedAt)}</span>
            </button>
          ))}
        </div>
      ))}
      <button className="nav-item" style={{ color: "#9a9ca1", fontSize: 13 }} onClick={props.onNewProject}>
        <span className="nav-icon">＋</span>新建项目
      </button>
    </div>
  );
}
