import express from "express";
import cors from "cors";
import multer from "multer";
import { nanoid } from "nanoid";
import { getDB, persist, MODELS, PLUGINS, AUTOMATIONS } from "./store.js";
import {
  isolationMode,
  listFiles,
  readFileSafe,
  saveUpload,
  deleteFile,
  renameFile,
} from "./workspace.js";
import { runAgent } from "./agent.js";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { existsSync } from "node:fs";
import type {
  Agent,
  Conversation,
  Message,
  Project,
  Skill,
  StepBlock,
  User,
} from "./types.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const db = getDB();

/** Resolve the acting user from the X-User-Id header (demo auth). */
function currentUser(req: express.Request): User | undefined {
  const id = req.header("x-user-id");
  return db.users.find((u) => u.id === id);
}

function requireUser(req: express.Request, res: express.Response): User | null {
  const u = currentUser(req);
  if (!u) {
    res.status(401).json({ error: "未指定用户（缺少 X-User-Id）" });
    return null;
  }
  return u;
}

/** A user may access a project only if they own it. */
function ownProject(user: User, projectId: string): Project | undefined {
  return db.projects.find((p) => p.id === projectId && p.ownerId === user.id);
}

// --- meta ---
app.get("/api/meta", (_req, res) => {
  res.json({
    models: MODELS,
    skills: db.skills,
    agents: db.agents,
    plugins: PLUGINS,
    automations: AUTOMATIONS,
    isolation: isolationMode(),
  });
});

// --- skills CRUD ---
app.get("/api/skills", (_req, res) => res.json(db.skills));

app.post("/api/skills", (req, res) => {
  const { name, description, systemPrompt, allowedTools } = req.body ?? {};
  if (!name) return res.status(400).json({ error: "name 必填" });
  const s: Skill = {
    id: nanoid(8),
    name,
    description: description ?? "",
    systemPrompt: systemPrompt ?? "",
    allowedTools: Array.isArray(allowedTools) ? allowedTools : ["Read", "Glob", "Grep"],
  };
  db.skills.push(s);
  persist();
  res.json(s);
});

app.patch("/api/skills/:id", (req, res) => {
  const s = db.skills.find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: "未找到技能" });
  for (const k of ["name", "description", "systemPrompt"] as const)
    if (typeof req.body?.[k] === "string") s[k] = req.body[k];
  if (Array.isArray(req.body?.allowedTools)) s.allowedTools = req.body.allowedTools;
  persist();
  res.json(s);
});

app.delete("/api/skills/:id", (req, res) => {
  db.skills = db.skills.filter((x) => x.id !== req.params.id);
  db.conversations.forEach((c) => (c.skillIds = c.skillIds.filter((id) => id !== req.params.id)));
  persist();
  res.json({ ok: true });
});

// --- agents CRUD ---
app.get("/api/agents", (_req, res) => res.json(db.agents));

app.post("/api/agents", (req, res) => {
  const { name, description, systemPrompt, model, skillIds } = req.body ?? {};
  if (!name) return res.status(400).json({ error: "name 必填" });
  const a: Agent = {
    id: nanoid(8),
    name,
    description: description ?? "",
    systemPrompt: systemPrompt ?? "",
    model: model ?? MODELS[1].id,
    skillIds: Array.isArray(skillIds) ? skillIds : [],
    createdAt: Date.now(),
  };
  db.agents.push(a);
  persist();
  res.json(a);
});

app.patch("/api/agents/:id", (req, res) => {
  const a = db.agents.find((x) => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: "未找到智能体" });
  for (const k of ["name", "description", "systemPrompt", "model"] as const)
    if (typeof req.body?.[k] === "string") a[k] = req.body[k];
  if (Array.isArray(req.body?.skillIds)) a.skillIds = req.body.skillIds;
  persist();
  res.json(a);
});

app.delete("/api/agents/:id", (req, res) => {
  const a = db.agents.find((x) => x.id === req.params.id);
  if (a?.builtin) return res.status(400).json({ error: "内置智能体不可删除" });
  db.agents = db.agents.filter((x) => x.id !== req.params.id);
  persist();
  res.json({ ok: true });
});

// --- users (admin / switcher) ---
app.get("/api/users", (_req, res) => res.json(db.users));

app.post("/api/users", (req, res) => {
  const { name, role, defaultModel, isAdmin } = req.body ?? {};
  if (!name) return res.status(400).json({ error: "name 必填" });
  const u: User = {
    id: nanoid(8),
    name,
    role: role ?? "",
    defaultModel: defaultModel ?? MODELS[1].id,
    isAdmin: !!isAdmin,
    createdAt: Date.now(),
  };
  db.users.push(u);
  persist();
  res.json(u);
});

// --- projects (scoped to user) ---
app.get("/api/projects", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  res.json(db.projects.filter((p) => p.ownerId === u.id));
});

app.post("/api/projects", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  const p: Project = {
    id: nanoid(8),
    ownerId: u.id,
    name: req.body?.name ?? "新项目",
    createdAt: Date.now(),
  };
  db.projects.push(p);
  persist();
  res.json(p);
});

// --- conversations ---
app.get("/api/projects/:projectId/conversations", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  res.json(
    db.conversations
      .filter((c) => c.projectId === req.params.projectId)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  );
});

app.post("/api/projects/:projectId/conversations", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  const c: Conversation = {
    id: nanoid(8),
    projectId: req.params.projectId,
    ownerId: u.id,
    title: req.body?.title ?? "新会话",
    model: req.body?.model ?? u.defaultModel,
    skillIds: req.body?.skillIds ?? db.skills.map((s) => s.id),
    agentId: req.body?.agentId,
    pluginIds: req.body?.pluginIds ?? PLUGINS.filter((p) => p.enabledByDefault).map((p) => p.id),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  db.conversations.push(c);
  persist();
  res.json(c);
});

app.patch("/api/conversations/:id", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  const c = db.conversations.find((x) => x.id === req.params.id);
  if (!c || c.ownerId !== u.id) return res.status(404).json({ error: "未找到会话" });
  if (typeof req.body?.model === "string") c.model = req.body.model;
  if (Array.isArray(req.body?.skillIds)) c.skillIds = req.body.skillIds;
  if (Array.isArray(req.body?.pluginIds)) c.pluginIds = req.body.pluginIds;
  if ("agentId" in (req.body ?? {})) {
    c.agentId = req.body.agentId || undefined;
    // adopting an agent applies its model + skills as a starting point
    const ag = db.agents.find((a) => a.id === c.agentId);
    if (ag) { c.model = ag.model; c.skillIds = [...ag.skillIds]; }
  }
  if (typeof req.body?.title === "string") c.title = req.body.title;
  persist();
  res.json(c);
});

app.get("/api/conversations/:id/messages", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  const c = db.conversations.find((x) => x.id === req.params.id);
  if (!c || c.ownerId !== u.id) return res.status(404).json({ error: "未找到会话" });
  res.json(db.messages.filter((m) => m.conversationId === c.id));
});

// --- files (scoped to project workspace) ---
app.get("/api/projects/:projectId/files", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  res.json(listFiles(req.params.projectId));
});

app.get("/api/projects/:projectId/file", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  try {
    res.json(readFileSafe(req.params.projectId, String(req.query.path ?? "")));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/projects/:projectId/files", upload.single("file"), (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  const f = (req as express.Request & { file?: Express.Multer.File }).file;
  if (!f) return res.status(400).json({ error: "缺少文件" });
  // multer decodes originalname as latin1; restore UTF-8 for non-ASCII names
  const name = Buffer.from(f.originalname, "latin1").toString("utf8");
  try {
    res.json(saveUpload(req.params.projectId, name, f.buffer));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.delete("/api/projects/:projectId/file", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  try {
    deleteFile(req.params.projectId, String(req.query.path ?? ""));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

app.post("/api/projects/:projectId/file/rename", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  try {
    res.json(renameFile(req.params.projectId, req.body?.from, req.body?.to));
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

// --- automation: create a conversation seeded to run a template ---
app.post("/api/projects/:projectId/automations/:templateId", (req, res) => {
  const u = requireUser(req, res);
  if (!u) return;
  if (!ownProject(u, req.params.projectId))
    return res.status(403).json({ error: "无权访问该项目" });
  const tpl = AUTOMATIONS.find((t) => t.id === req.params.templateId);
  if (!tpl) return res.status(404).json({ error: "未找到自动化模板" });
  const c: Conversation = {
    id: nanoid(8),
    projectId: req.params.projectId,
    ownerId: u.id,
    title: tpl.name,
    model: u.defaultModel,
    skillIds: db.skills.map((s) => s.id),
    pluginIds: PLUGINS.filter((p) => p.enabledByDefault).map((p) => p.id),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  db.conversations.push(c);
  persist();
  // the client navigates to this conversation and streams `prompt`
  res.json({ conversation: c, prompt: tpl.prompt });
});

// --- chat (SSE streaming) ---
app.post("/api/conversations/:id/chat", async (req, res) => {
  const u = currentUser(req);
  const c = db.conversations.find((x) => x.id === req.params.id);
  if (!u || !c || c.ownerId !== u.id) {
    res.status(403).json({ error: "无权访问该会话" });
    return;
  }
  const project = ownProject(u, c.projectId);
  if (!project) {
    res.status(403).json({ error: "无权访问该项目" });
    return;
  }
  const prompt = String(req.body?.prompt ?? "").trim();
  if (!prompt) {
    res.status(400).json({ error: "prompt 必填" });
    return;
  }

  // persist the user message
  const userMsg: Message = {
    id: nanoid(8),
    conversationId: c.id,
    role: "user",
    content: prompt,
    createdAt: Date.now(),
  };
  db.messages.push(userMsg);
  if (c.title === "新会话") c.title = prompt.slice(0, 20);
  persist();

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (event: string, data: unknown) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  const skills = db.skills.filter((s) => c.skillIds.includes(s.id));
  const agent = c.agentId ? db.agents.find((a) => a.id === c.agentId) : undefined;
  const pluginTools = PLUGINS.filter((p) => (c.pluginIds ?? []).includes(p.id)).flatMap(
    (p) => p.tools
  );
  const steps: StepBlock[] = [];
  let text = "";

  try {
    for await (const ev of runAgent({
      projectId: c.projectId,
      model: c.model,
      prompt,
      skills,
      agentPrompt: agent?.systemPrompt,
      pluginTools,
      resumeSessionId: c.sessionId,
    })) {
      if (ev.type === "delta") {
        text += ev.text;
        send("delta", { text: ev.text });
      } else if (ev.type === "step") {
        steps.push(ev.step);
        send("step", ev.step);
      } else if (ev.type === "done") {
        const msg: Message = {
          id: nanoid(8),
          conversationId: c.id,
          role: "assistant",
          content: text,
          steps,
          durationSec: ev.durationSec,
          createdAt: Date.now(),
        };
        db.messages.push(msg);
        if (ev.sessionId) c.sessionId = ev.sessionId;
        c.updatedAt = Date.now();
        persist();
        send("done", { message: msg });
      }
    }
  } catch (e) {
    send("error", { error: (e as Error).message });
  }
  res.end();
});

// --- serve built frontend (production single-container) ---
// server/dist/index.js -> ../../web/dist
const WEB_DIST = resolve(dirname(fileURLToPath(import.meta.url)), "../../web/dist");
if (existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST));
  // SPA fallback for any non-/api route
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(WEB_DIST, "index.html")));
  console.log(`Serving frontend from ${WEB_DIST}`);
}

const PORT = Number(process.env.PORT ?? 8787);
app.listen(PORT, () => {
  console.log(`XingfuAgent server on http://localhost:${PORT}  (isolation: ${isolationMode()})`);
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    console.warn(
      "⚠️  未检测到 ANTHROPIC_API_KEY —— 界面可正常浏览，但对话会报 “Not logged in”。\n" +
      "    请用 -e ANTHROPIC_API_KEY=sk-... 启动容器（如需自定义网关再加 ANTHROPIC_BASE_URL）。"
    );
  }
});
