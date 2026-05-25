export interface User {
  id: string;
  name: string;
  role: string;
  defaultModel: string;
  isAdmin: boolean;
}
export interface ModelOption { id: string; label: string; description: string }
export interface Skill { id: string; name: string; description: string }
export interface Project { id: string; ownerId: string; name: string; badge?: string }
export interface Conversation {
  id: string; projectId: string; title: string; model: string;
  skillIds: string[]; updatedAt: number;
}
export interface StepBlock { kind: "text" | "tool"; text?: string; toolName?: string; toolInput?: unknown }
export interface Message {
  id: string; conversationId: string; role: "user" | "assistant";
  content: string; steps?: StepBlock[]; durationSec?: number; createdAt: number;
}
export interface FileEntry { name: string; path: string; size: number; isDir: boolean; updatedAt: number }
export interface Meta { models: ModelOption[]; skills: Skill[]; isolation: "bwrap" | "path-guard" }

let userId = localStorage.getItem("coagent.userId") ?? "";
export function setUserId(id: string) { userId = id; localStorage.setItem("coagent.userId", id); }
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
