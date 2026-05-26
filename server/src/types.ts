export interface User {
  id: string;
  name: string;
  /** Display role/department, e.g. "审计部" */
  role: string;
  /** Default model id this user prefers */
  defaultModel: string;
  isAdmin: boolean;
  createdAt: number;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  /** badge label shown next to the project, e.g. "唯一" */
  badge?: string;
  createdAt: number;
}

export interface Conversation {
  id: string;
  projectId: string;
  ownerId: string;
  title: string;
  model: string;
  /** ids of skills enabled for this conversation */
  skillIds: string[];
  /** optional agent persona driving this conversation */
  agentId?: string;
  /** ids of plugins (extra tools) enabled for this conversation */
  pluginIds: string[];
  /** Agent SDK session id, for resuming multi-turn context */
  sessionId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StepBlock {
  kind: "text" | "tool";
  text?: string;
  toolName?: string;
  toolInput?: unknown;
}

export interface Message {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  /** intermediate reasoning / tool-use steps shown under "处理过程" */
  steps?: StepBlock[];
  /** seconds the assistant took, shown as "已处理 Ns" */
  durationSec?: number;
  createdAt: number;
}

/** A reusable agent/skill that can be attached to a conversation (the bottom chips). */
export interface Skill {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  /** tool names this skill is allowed to use */
  allowedTools: string[];
}

export interface ModelOption {
  id: string;
  label: string;
  description: string;
}

/** A higher-level persona: own system prompt + default model + a set of skills. */
export interface Agent {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  model: string;
  skillIds: string[];
  /** built-in agents shipped with the platform cannot be deleted */
  builtin?: boolean;
  createdAt: number;
}

/** A toggleable capability that maps to one or more Agent SDK tools. */
export interface Plugin {
  id: string;
  name: string;
  description: string;
  /** SDK tool names this plugin enables, e.g. ["WebSearch"] */
  tools: string[];
  /** plugins requiring network are off by default */
  enabledByDefault: boolean;
}

/** A predefined automation that runs an agent with a fixed prompt. */
export interface AutomationTemplate {
  id: string;
  group: string;
  name: string;
  description: string;
  prompt: string;
}
