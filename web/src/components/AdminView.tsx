import { useState } from "react";
import { api, type Meta, type User } from "../api";

export function AdminView(props: { meta: Meta; users: User[]; onChange: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [model, setModel] = useState(props.meta.models[1]?.id ?? "");
  const [isAdmin, setIsAdmin] = useState(false);

  async function add() {
    if (!name.trim()) return;
    await api.createUser({ name, role, defaultModel: model, isAdmin });
    setName(""); setRole(""); setIsAdmin(false);
    props.onChange();
  }

  return (
    <div className="page">
      <h2>用户管理</h2>
      <p style={{ color: "#6b6e74" }}>
        每个用户拥有独立的项目与工作区目录，彼此的文件互不可见（工作区隔离）。新建用户后可在右上角切换演示。
      </p>

      <div className="card" style={{ maxWidth: 720, marginTop: 12 }}>
        <h4>新建用户</h4>
        <div className="form-row">
          <input placeholder="姓名" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="部门/角色" value={role} onChange={(e) => setRole(e.target.value)} />
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {props.meta.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <label style={{ fontSize: 13 }}>
            <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} /> 管理员
          </label>
          <button className="btn primary" onClick={add}>添加</button>
        </div>
      </div>

      <table className="table" style={{ marginTop: 20, maxWidth: 720 }}>
        <thead><tr><th>姓名</th><th>角色</th><th>默认模型</th><th>权限</th></tr></thead>
        <tbody>
          {props.users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td>
              <td>{u.role || "—"}</td>
              <td>{props.meta.models.find((m) => m.id === u.defaultModel)?.label ?? u.defaultModel}</td>
              <td>{u.isAdmin ? "管理员" : "成员"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
