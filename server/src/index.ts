import express from "express";
import cors from "cors";
import { nanoid } from "nanoid";
import { getDB, persist, MODELS } from "./store.js";
import { isolationMode, listFiles, readFileSafe } from "./workspace.js";
import { runAgent } from "./agent.js";
import type { Conversation, Message, Project, StepBlock, User } from "./types.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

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
  res.json({ models: MODELS, skills: db.skills, isolation: isolationMode() });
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
  const steps: StepBlock[] = [];
  let text = "";

  try {
    for await (const ev of runAgent({
      projectId: c.projectId,
      model: c.model,
      prompt,
      skills,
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

const PORT = Number(process.env.PORT ?? 8787);
app.listen(PORT, () => {
  console.log(`XingfuAgent server on http://localhost:${PORT}  (isolation: ${isolationMode()})`);
});
