import { useEffect, useState } from "react";
import { api, getUserId, setUserId, type Meta, type Project, type User } from "./api";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { ChatView } from "./components/ChatView";
import { AgentsView } from "./components/AgentsView";
import { SkillsView } from "./components/SkillsView";
import { PluginsView } from "./components/PluginsView";
import { AutomationView } from "./components/AutomationView";
import { AdminView } from "./components/AdminView";

export type View = "chat" | "agents" | "skills" | "plugins" | "admin" | "automation";

const TITLES: Record<View, string> = {
  chat: "新聊天",
  agents: "智能体",
  skills: "技能",
  plugins: "插件",
  admin: "用户管理",
  automation: "自动化",
};

export function App() {
  const [meta, setMeta] = useState<Meta>();
  const [users, setUsers] = useState<User[]>([]);
  const [user, setUser] = useState<User>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<string>();
  const [view, setView] = useState<View>("chat");
  const [activeConv, setActiveConv] = useState<string>();
  const [autoPrompt, setAutoPrompt] = useState<string>();

  useEffect(() => {
    api.meta().then(setMeta);
    api.users().then((us) => {
      setUsers(us);
      const saved = us.find((u) => u.id === getUserId()) ?? us[0];
      if (saved) { setUserId(saved.id); setUser(saved); }
    });
  }, []);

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
  function reloadMeta() { return api.meta().then(setMeta); }

  // triggered from the Automation page
  async function runAutomation(templateId: string) {
    if (!activeProject) return;
    const { conversation, prompt } = await api.runAutomation(activeProject, templateId);
    setActiveConv(conversation.id);
    setAutoPrompt(prompt);
    setView("chat");
  }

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
          title={TITLES[view]}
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
            autoPrompt={autoPrompt}
            onAutoPromptConsumed={() => setAutoPrompt(undefined)}
            onConvCreated={(id) => setActiveConv(id)}
          />
        )}
        {view === "agents" && <AgentsView meta={meta} reloadMeta={reloadMeta} />}
        {view === "skills" && <SkillsView meta={meta} reloadMeta={reloadMeta} />}
        {view === "plugins" && <PluginsView meta={meta} />}
        {view === "automation" && (
          <AutomationView
            meta={meta}
            projectName={projects.find((p) => p.id === activeProject)?.name}
            canRun={!!activeProject}
            onRun={runAutomation}
          />
        )}
        {view === "admin" && <AdminView meta={meta} users={users} onChange={refreshUsers} />}
      </div>
    </div>
  );
}
