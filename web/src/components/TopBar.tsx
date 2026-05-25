import { useState } from "react";
import type { User } from "../api";

export function TopBar(props: {
  title: string;
  projectName?: string;
  user: User;
  users: User[];
  isolation: "bwrap" | "path-guard";
  onSwitch: (u: User) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="topbar">
      <span className="title">{props.title}</span>
      {props.projectName && <><span className="sep">|</span><span style={{ color: "#6b6e74" }}>{props.projectName}</span></>}
      <span className="spacer" />
      <span className="iso-pill" title="工作区隔离方式">
        🔒 隔离: {props.isolation === "bwrap" ? "bwrap 沙箱" : "目录隔离(MVP)"}
      </span>
      <div className="user-switch">
        <button className="user-btn" onClick={() => setOpen((o) => !o)}>
          <span className="avatar">{props.user.name[0]}</span>
          {props.user.name}
          <span style={{ color: "#9a9ca1" }}>▾</span>
        </button>
        {open && (
          <div className="dropdown" onMouseLeave={() => setOpen(false)}>
            <div style={{ fontSize: 12, color: "#9a9ca1", padding: "4px 8px" }}>切换演示用户</div>
            {props.users.map((u) => (
              <div
                key={u.id}
                className={`row ${u.id === props.user.id ? "active" : ""}`}
                onClick={() => { props.onSwitch(u); setOpen(false); }}
              >
                <span className="avatar" style={{ background: u.isAdmin ? "#7c5cff" : "#2f6fed" }}>{u.name[0]}</span>
                <div>
                  <div>{u.name}{u.isAdmin && " · 管理员"}</div>
                  <div style={{ fontSize: 12, color: "#9a9ca1" }}>{u.role}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
