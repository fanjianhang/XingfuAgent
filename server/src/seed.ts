import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { nanoid } from "nanoid";
import { getDB, persist, MODELS } from "./store.js";
import { projectDir } from "./workspace.js";
import type { User, Project, Conversation, Skill, Agent } from "./types.js";

const now = Date.now();

function user(name: string, role: string, isAdmin = false): User {
  return { id: nanoid(8), name, role, defaultModel: MODELS[1].id, isAdmin, createdAt: now };
}

const db = getDB();
db.users = [];
db.projects = [];
db.conversations = [];
db.messages = [];
db.agents = [];

const xingfu = user("兴福龙", "审计部", true);
const lisi = user("李四", "风控部");
db.users.push(xingfu, lisi);

const skills: Skill[] = [
  {
    id: "xingfu-assistant",
    name: "XingfuAgent 小助理",
    description: "平台通用助理，回答关于平台与工作区文件的问题",
    systemPrompt: "作为通用助理，优先阅读工作区文件后再回答，回答务必基于证据。",
    allowedTools: ["Read", "Glob", "Grep"],
  },
  {
    id: "audit-knowledge",
    name: "审计知识检索",
    description: "在工作区的审计知识库中检索相关条目",
    systemPrompt:
      "你是审计知识检索专家。先用 Glob/Grep 在工作区检索相关文件，引用具体文件名与片段，找不到时明确说明。",
    allowedTools: ["Read", "Glob", "Grep"],
  },
  {
    id: "audit-analysis",
    name: "审计经营分析",
    description: "对工作区中的经营数据做审计分析",
    systemPrompt:
      "你是审计经营分析师。读取工作区中的表格/数据文件，做客观分析，列出关键指标与异常项，不要虚构数据。",
    allowedTools: ["Read", "Glob", "Grep", "Bash"],
  },
];
db.skills = skills;

const agents: Agent[] = [
  {
    id: "audit-agent",
    name: "审计智能体",
    description: "面向审计场景：先检索工作区证据再给结论",
    systemPrompt:
      "你是资深审计智能体。任何结论都必须先在工作区检索证据并引用具体文件，给出客观、可追溯的分析。",
    model: MODELS[1].id,
    skillIds: ["audit-knowledge", "audit-analysis"],
    builtin: true,
    createdAt: now,
  },
  {
    id: "general-agent",
    name: "通用助理",
    description: "通用问答与文件处理",
    systemPrompt: "你是通用助理，基于工作区文件作答，简洁务实。",
    model: MODELS[1].id,
    skillIds: ["xingfu-assistant"],
    builtin: true,
    createdAt: now,
  },
];
db.agents = agents;

const proj: Project = {
  id: nanoid(8),
  ownerId: xingfu.id,
  name: "兴福龙",
  badge: "唯一",
  createdAt: now,
};
db.projects.push(proj);

//李四 gets his own isolated project to demonstrate isolation
const projLi: Project = {
  id: nanoid(8),
  ownerId: lisi.id,
  name: "风控专项",
  createdAt: now,
};
db.projects.push(projLi);

const conv: Conversation = {
  id: nanoid(8),
  projectId: proj.id,
  ownerId: xingfu.id,
  title: "帮我看下我开通了 ercp 吗",
  model: MODELS[1].id,
  skillIds: ["xingfu-assistant", "audit-knowledge", "audit-analysis"],
  pluginIds: [],
  createdAt: now,
  updatedAt: now,
};
db.conversations.push(conv);

persist();

// --- workspace files ---
const dir = projectDir(proj.id);
writeFileSync(
  join(dir, "XingfuAgent平台介绍.md"),
  `# XingfuAgent 平台介绍

XingfuAgent 是基于 Claude Agent SDK 构建的企业智能体平台。

## 能力
- 多项目工作区，文件权限按项目隔离（生产环境使用 bwrap 沙箱）
- 可配置模型（Opus / Sonnet / Haiku）
- 技能与智能体编排（审计知识检索、审计经营分析等）

## 工作区隔离
每个项目拥有独立目录，智能体的所有文件操作均被限制在本项目内，
无法访问其他用户或项目的数据。
`,
  "utf8"
);

writeFileSync(
  join(dir, "负载均衡申请-容器云负载均衡.csv"),
  `系统名称,系统编号,类型,端口,说明
企业知识服务平台,J06300,F5负载均衡,20034,生产环境
企业知识服务平台,J06300,F5负载均衡,20035,生产环境
企业知识服务平台,J06300,F5负载均衡,20036,灰度环境
企业知识服务平台,J06300,F5负载均衡,20037,灰度环境
企业知识服务平台,J06300,F5负载均衡,20038,测试环境
`,
  "utf8"
);

// 李四 workspace: a different, isolated file set
const dirLi = projectDir(projLi.id);
writeFileSync(
  join(dirLi, "风控月报.md"),
  `# 风控月报\n\n本项目仅 李四 可见，演示跨用户/项目的文件隔离。\n`,
  "utf8"
);

console.log("Seeded:");
console.log("  users:", db.users.map((u) => `${u.name}(${u.id})`).join(", "));
console.log("  projects:", db.projects.map((p) => `${p.name}(${p.id})`).join(", "));
console.log("  workspace:", dir);
