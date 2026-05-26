export interface User {
  id: string;
  name: string;
  role: string;
  defaultModel: string;
  isAdmin: boolean;
}
export interface ModelOption { id: string; label: string; description: string }
export interface Skill {
  id: string; name: string; description: string;
  systemPrompt: string; allowedTools: string[];
}
export interface Agent {
  id: string; name: string; description: string; systemPrompt: string;
  model: string; skillIds: string[]; builtin?: boolean;
}
export interface Plugin {
  id: string; name: string; description: string; tools: string[]; enabledByDefault: boolean;
}
export interface AutomationTemplate {
  id: string; group: string; name: string; description: string; prompt: string;
}
export interface Project { id: string; ownerId: string; name: string; badge?: string }
export interface Conversation {
  id: string; projectId: string; title: string; model: string;
  skillIds: string[]; pluginIds: string[]; agentId?: string; updatedAt: number;
}
export interface StepBlock { kind: "text" | "tool"; text?: string; toolName?: string; toolInput?: unknown }
export interface Message {
  id: string; conversationId: string; role: "user" | "assistant";
  content: string; steps?: StepBlock[]; durationSec?: number; createdAt: number;
}
export interface FileEntry { name: string; path: string; size: number; isDir: boolean; updatedAt: number }
export interface Meta {
  models: ModelOption[]; skills: Skill[]; agents: Agent[];
  plugins: Plugin[]; automations: AutomationTemplate[];
  isolation: "bwrap" | "path-guard";
}

let userId = localStorage.getItem("xingfu.userId") ?? "";
export function setUserId(id: string) { userId = id; localStorage.setItem("xingfu.userId", id); }
export function getUserId() { return userId; }

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", "X-User-Id": userId, ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.statusText);
  return res.json();
}

export const api = {
  meta: () => req<Meta>("/api/meta"),
  users: () => req<User[]>("/api/users"),
  createUser: (b: Partial<User>) => req<User>("/api/users", { method: "POST", body: JSON.stringify(b) }),
  projects: () => req<Project[]>("/api/projects"),
  createProject: (name: string) => req<Project>("/api/projects", { method: "POST", body: JSON.stringify({ name }) }),
  conversations: (pid: string) => req<Conversation[]>(`/api/projects/${pid}/conversations`),
  createConversation: (pid: string, b: Partial<Conversation>) =>
    req<Conversation>(`/api/projects/${pid}/conversations`, { method: "POST", body: JSON.stringify(b) }),
  patchConversation: (id: string, b: Partial<Conversation>) =>
    req<Conversation>(`/api/conversations/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  messages: (id: string) => req<Message[]>(`/api/conversations/${id}/messages`),
  files: (pid: string) => req<FileEntry[]>(`/api/projects/${pid}/files`),
  file: (pid: string, path: string) =>
    req<{ type: "text" | "binary"; content?: string; size: number }>(
      `/api/projects/${pid}/file?path=${encodeURIComponent(path)}`
    ),
  deleteFile: (pid: string, path: string) =>
    req<{ ok: true }>(`/api/projects/${pid}/file?path=${encodeURIComponent(path)}`, { method: "DELETE" }),
  renameFile: (pid: string, from: string, to: string) =>
    req<FileEntry>(`/api/projects/${pid}/file/rename`, { method: "POST", body: JSON.stringify({ from, to }) }),
  uploadFile: async (pid: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/projects/${pid}/files`, {
      method: "POST", headers: { "X-User-Id": userId }, body: fd,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.statusText);
    return res.json() as Promise<FileEntry>;
  },
  // skills CRUD
  createSkill: (b: Partial<Skill>) => req<Skill>("/api/skills", { method: "POST", body: JSON.stringify(b) }),
  updateSkill: (id: string, b: Partial<Skill>) => req<Skill>(`/api/skills/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteSkill: (id: string) => req<{ ok: true }>(`/api/skills/${id}`, { method: "DELETE" }),
  // agents CRUD
  createAgent: (b: Partial<Agent>) => req<Agent>("/api/agents", { method: "POST", body: JSON.stringify(b) }),
  updateAgent: (id: string, b: Partial<Agent>) => req<Agent>(`/api/agents/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteAgent: (id: string) => req<{ ok: true }>(`/api/agents/${id}`, { method: "DELETE" }),
  // automation
  runAutomation: (pid: string, templateId: string) =>
    req<{ conversation: Conversation; prompt: string }>(
      `/api/projects/${pid}/automations/${templateId}`, { method: "POST" }
    ),
};

export interface ChatHandlers {
  onStep?: (s: StepBlock) => void;
  onDelta?: (t: string) => void;
  onDone?: (m: Message) => void;
  onError?: (e: string) => void;
}

/** Stream a chat turn over SSE (parsed manually from fetch body). */
export async function streamChat(convId: string, prompt: string, h: ChatHandlers) {
  const res = await fetch(`/api/conversations/${convId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-User-Id": userId },
    body: JSON.stringify({ prompt }),
  });
  if (!res.body) { h.onError?.("无响应流"); return; }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const chunks = buf.split("\n\n");
    buf = chunks.pop() ?? "";
    for (const chunk of chunks) {
      const ev = /event: (.*)/.exec(chunk)?.[1];
      const data = /data: (.*)/.exec(chunk)?.[1];
      if (!ev || !data) continue;
      const payload = JSON.parse(data);
      if (ev === "step") h.onStep?.(payload);
      else if (ev === "delta") h.onDelta?.(payload.text);
      else if (ev === "done") h.onDone?.(payload.message);
      else if (ev === "error") h.onError?.(payload.error);
    }
  }
}
