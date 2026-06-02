import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  User,
  Project,
  Conversation,
  Message,
  Skill,
  ModelOption,
  Agent,
  Plugin,
  AutomationTemplate,
} from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = resolve(__dirname, "../data");
const DB_FILE = resolve(DATA_DIR, "db.json");

// 使用别名 opus/sonnet/haiku，由 SDK 通过 ANTHROPIC_DEFAULT_*_MODEL 环境变量
// 解析为具体后端模型（兼容 Anthropic 官方 API、阿里灵积 DashScope-Anthropic 网关等）。
export const MODELS: ModelOption[] = [
  { id: "opus", label: "Opus", description: "最强能力，复杂分析任务" },
  { id: "sonnet", label: "Sonnet", description: "速度与质量平衡，默认推荐" },
  { id: "haiku", label: "Haiku", description: "轻量快速，简单问答" },
];

/** Built-in plugins map to real Agent SDK tools (network tools are safe across
 * workspaces — they don't touch the filesystem). */
export const PLUGINS: Plugin[] = [
  {
    id: "web-search",
    name: "联网搜索",
    description: "允许智能体使用 WebSearch 工具检索互联网信息",
    tools: ["WebSearch"],
    enabledByDefault: false,
  },
  {
    id: "web-fetch",
    name: "网页抓取",
    description: "允许智能体使用 WebFetch 工具抓取指定网页内容",
    tools: ["WebFetch"],
    enabledByDefault: false,
  },
];

export const AUTOMATIONS: AutomationTemplate[] = [
  {
    id: "standup",
    group: "Status reports",
    name: "Standup summary",
    description: "总结工作区内的近期变更，生成站会要点，陈述需锚定到具体文件。",
    prompt:
      "阅读当前项目工作区中的文件，为团队站会总结近期要点（每条锚定到具体文件名），不要臆测未来工作，保持简洁便于快速浏览。",
  },
  {
    id: "weekly",
    group: "Status reports",
    name: "Weekly status",
    description: "将工作区材料汇总成一份周报，数据缺失时如实说明。",
    prompt:
      "基于当前项目工作区中的文件，汇总成一份本周周报。不要虚构事件；数据缺失请简要说明；优先引用具体文件内容。",
  },
  {
    id: "release-notes",
    group: "Release prep",
    name: "Release notes",
    description: "根据工作区材料起草发布说明，严格限定在已有内容内。",
    prompt:
      "根据当前项目工作区中的文件起草一份发布说明，严格限定在工作区已有内容内，不要添加缺乏支撑的额外章节。",
  },
  {
    id: "pre-release",
    group: "Release prep",
    name: "Pre-release check",
    description: "核对工作区材料，列出发布前需确认的事项。",
    prompt:
      "审阅当前项目工作区中的文件，列出发布前应核对的清单（变更、迁移、开关、测试等），仅报告你能从工作区确认的内容。",
  },
  {
    id: "ci-triage",
    group: "Incidents & triage",
    name: "CI failure triage",
    description: "检查工作区中的日志/报告，按可能根因分组并给出最小修复建议。",
    prompt:
      "检查当前项目工作区中的日志或报告文件，按可能的根因分组，给出最小修复建议；引用具体证据，避免过度自信地断定根因。",
  },
];

interface DB {
  users: User[];
  projects: Project[];
  conversations: Conversation[];
  messages: Message[];
  skills: Skill[];
  agents: Agent[];
}

const empty: DB = {
  users: [],
  projects: [],
  conversations: [],
  messages: [],
  skills: [],
  agents: [],
};

let db: DB = empty;

export function loadDB(): DB {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (existsSync(DB_FILE)) {
    db = { ...structuredClone(empty), ...JSON.parse(readFileSync(DB_FILE, "utf8")) };
  } else {
    db = structuredClone(empty);
    persist();
  }
  return db;
}

export function persist(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

export function getDB(): DB {
  return db;
}

// load on import
loadDB();
