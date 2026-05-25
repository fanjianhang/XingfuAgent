import { useEffect, useState } from "react";
import { api, getUserId, setUserId, type Meta, type Project, type User } from "./api";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { ChatView } from "./components/ChatView";
import { AgentsView } from "./components/AgentsView";
import { AdminView } from "./components/AdminView";

export type View = "chat" | "agents" | "admin" | "automation";

export function App() {
  const [meta, setMeta] = useState<Meta>();
  const [users, setUsers] = useState<User[]>([]);
  const [user, setUser] = useState<User>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<string>();
  const [view, setView] = useState<View>("chat");
  const [activeConv, setActiveConv] = useState<string>();

  // bootstrap meta + users
  useEffect(() => {
    api.meta().then(setMeta);
    api.users().then((us) => {
      setUsers(us);
      const saved = us.find((u) => u.id === getUserId()) ?? us[0];
      if (saved) { setUserId(saved.id); setUser(saved); }
    });
  }, []);

  // load this user's projects on switch
  useEffect(() => {
    if (!user) return;
    setActiveConv(undefined);
    api.projects().then((ps) => {
      setProjects(ps);
      setActiveProject(ps[0]?.id);
    });
  }, [user]);

  function switchUser(u: User) { setUserId(u.id); setUser(u); setView("chat"); }
  function refreshUsers() { api.users().then(setUsers); }

  if (!meta || !user) return <div className="center-hint"><h1>加载中…</h1></div>;

  return (
    <div className="app">
      <Sidebar
        view={view}
        setView={setView}
        projects={projects}
        activeProject={activeProject}
        setActiveProject={setActiveProject}
        activeConv={activeConv}
        setActiveConv={(c) => { setActiveConv(c); setView("chat"); }}
        onNewProject={async () => {
          const p = await api.createProject("新项目");
          setProjects((ps) => [...ps, p]);
          setActiveProject(p.id);
        }}
        reloadKey={user.id}
      />
      <div className="main">
        <TopBar
          title={view === "chat" ? "新聊天" : view === "agents" ? "智能体" : view === "admin" ? "用户管理" : "自动化"}
          projectName={projects.find((p) => p.id === activeProject)?.name}
          user={user}
          users={users}
          isolation={meta.isolation}
          onSwitch={switchUser}
        />
        {view === "chat" && activeProject && (
          <ChatView
            key={activeProject}
            meta={meta}
            user={user}
            projectId={activeProject}
            convId={activeConv}
            onConvCreated={(id) => setActiveConv(id)}
          />
        )}
        {view === "agents" && <AgentsView meta={meta} />}
        {view === "admin" && <AdminView meta={meta} users={users} onChange={refreshUsers} />}
        {view === "automation" && <AutomationView />}
      </div>
    </div>
  );
}

function AutomationView() {
  const groups: { label: string; cards: { name: string; desc: string }[] }[] = [
    { label: "Status reports", cards: [
      { name: "Standup summary", desc: "为站会总结昨天的 git 活动，陈述需锚定到提交/PR/文件，保持便于快速浏览。" },
      { name: "Weekly status", desc: "将本周的 PR、发布、事故和评审汇总成周报，不要虚构事件。" },
    ]},
    { label: "Release prep", cards: [
      { name: "Release notes", desc: "根据已合并的 PR 起草每周发布说明，严格限定在该仓库本周历史记录内。" },
      { name: "Pre-release check", desc: "打标签前核对变更日志、迁移、功能开关和测试。" },
    ]},
    { label: "Incidents & triage", cards: [
      { name: "CI failure triage", desc: "检查 CI 失败，按可能的根因分组，并建议最小修复。" },
    ]},
  ];
  return (
    <div className="page">
      <h2>自动化</h2>
      <p style={{ color: "#9a9ca1" }}>当前 · 暂无自动化功能（原型展示）</p>
      {groups.map((g) => (
        <div key={g.label} style={{ marginTop: 24 }}>
          <h4>{g.label}</h4>
          <div className="card-grid">
            {g.cards.map((c) => (
              <div className="card" key={c.name} style={{ background: "#222428", color: "#e7e7e9", borderColor: "#33363b" }}>
                <h4>{c.name}</h4>
                <p style={{ color: "#aeb0b5" }}>{c.desc}</p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
