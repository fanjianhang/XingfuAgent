import { useEffect, useMemo, useRef, useState } from "react";
import {
  api, streamChat, type Conversation, type FileEntry, type Meta, type Message, type StepBlock, type User,
} from "../api";
import { FilePanel } from "./FilePanel";

/** Slash-command shortcuts: selecting one replaces the input with its prompt. */
const COMMANDS = [
  { cmd: "/列出文件", prompt: "列出当前工作区里的所有文件。" },
  { cmd: "/总结", prompt: "请阅读工作区文件并总结要点。" },
  { cmd: "/检索", prompt: "在工作区检索：" },
];

export function ChatView(props: {
  meta: Meta;
  user: User;
  projectId: string;
  convId?: string;
  autoPrompt?: string;
  onAutoPromptConsumed?: () => void;
  onConvCreated: (id: string) => void;
}) {
  const [conv, setConv] = useState<Conversation>();
  const [convId, setConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveSteps, setLiveSteps] = useState<StepBlock[]>([]);
  const [liveText, setLiveText] = useState("");
  const [filesKey, setFilesKey] = useState(0);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (props.convId === convId) return;
    setConvId(props.convId);
    if (props.convId) {
      api.conversations(props.projectId).then((cs) => setConv(cs.find((x) => x.id === props.convId)));
      api.messages(props.convId).then(setMessages);
    } else {
      setConv(undefined);
      setMessages([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.convId, props.projectId]);

  // load workspace files for @ mentions
  useEffect(() => { api.files(props.projectId).then(setFiles); }, [props.projectId, filesKey]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, liveText, liveSteps]);

  // auto-run a prompt handed in by the Automation page
  const autoFired = useRef(false);
  useEffect(() => {
    if (props.autoPrompt && convId && !autoFired.current && !streaming) {
      autoFired.current = true;
      sendPrompt(props.autoPrompt);
      props.onAutoPromptConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.autoPrompt, convId]);

  async function ensureConv(): Promise<Conversation> {
    if (conv) return conv;
    const c = await api.createConversation(props.projectId, {
      title: "新会话",
      model: props.user.defaultModel,
      skillIds: props.meta.skills.map((s) => s.id),
    });
    setConv(c);
    setConvId(c.id);
    props.onConvCreated(c.id);
    return c;
  }

  async function sendPrompt(prompt: string) {
    if (!prompt.trim() || streaming) return;
    const c = await ensureConv();
    setMessages((m) => [...m, { id: "u" + Date.now(), conversationId: c.id, role: "user", content: prompt, createdAt: Date.now() }]);
    setStreaming(true); setLiveSteps([]); setLiveText("");
    await streamChat(c.id, prompt, {
      onStep: (s) => setLiveSteps((x) => [...x, s]),
      onDelta: (t) => setLiveText((x) => x + t),
      onDone: (msg) => { setMessages((m) => [...m, msg]); setStreaming(false); setLiveText(""); setLiveSteps([]); setFilesKey((k) => k + 1); },
      onError: (e) => { setMessages((m) => [...m, { id: "e" + Date.now(), conversationId: c.id, role: "assistant", content: "⚠️ " + e, createdAt: Date.now() }]); setStreaming(false); setLiveText(""); setLiveSteps([]); },
    });
  }

  function send() { const p = input.trim(); if (!p) return; setInput(""); sendPrompt(p); }

  function regenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) sendPrompt(lastUser.content);
  }

  async function patch(b: Partial<Conversation>) {
    const c = await ensureConv();
    setConv(await api.patchConversation(c.id, b));
  }
  const toggleIn = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  async function onUpload(file: File) {
    await api.uploadFile(props.projectId, file);
    setFilesKey((k) => k + 1);
  }

  // --- @ / $ menu derived from current input ---
  const trigger = useMemo(() => {
    const m = /(^|\s)([@/$])([^\s]*)$/.exec(input);
    if (!m) return null;
    return { kind: m[2] as "@" | "/" | "$", query: m[3], start: m.index + m[1].length };
  }, [input]);

  function applyToken(text: string) {
    if (!trigger) return;
    setInput(input.slice(0, trigger.start) + text + " ");
  }

  const model = conv?.model ?? props.user.defaultModel;
  const enabledSkills = conv?.skillIds ?? props.meta.skills.map((s) => s.id);
  const enabledPlugins = conv?.pluginIds ?? [];
  const empty = messages.length === 0 && !streaming;

  const menuItems = (() => {
    if (!trigger) return [];
    if (trigger.kind === "@")
      return files.filter((f) => !f.isDir && f.path.includes(trigger.query)).slice(0, 8)
        .map((f) => ({ label: "📄 " + f.path, run: () => applyToken("@" + f.path) }));
    if (trigger.kind === "/")
      return COMMANDS.filter((c) => c.cmd.includes(trigger.query))
        .map((c) => ({ label: c.cmd, run: () => setInput(c.prompt) }));
    return props.meta.skills.filter((s) => s.name.includes(trigger.query))
      .map((s) => ({ label: (enabledSkills.includes(s.id) ? "✓ " : "") + s.name, run: () => { applyToken(""); patch({ skillIds: toggleIn(enabledSkills, s.id) }); } }));
  })();

  return (
    <div className="content">
      <div className="chat-col">
        {empty ? (
          <div className="center-hint"><h1>接下来要做什么?</h1></div>
        ) : (
          <div className="messages" ref={scrollRef}>
            {messages.map((m) => (
              <MessageItem key={m.id} m={m} onRegenerate={regenerate} disabled={streaming} />
            ))}
            {streaming && <LiveMessage steps={liveSteps} text={liveText} />}
          </div>
        )}

        <div className="composer">
          <div className="composer-inner">
            {menuItems.length > 0 && (
              <div className="trigger-menu">
                <div className="trigger-hint">
                  {trigger?.kind === "@" ? "添加文件引用" : trigger?.kind === "/" ? "命令" : "切换技能"}
                </div>
                {menuItems.map((it, i) => (
                  <button key={i} className="trigger-item" onMouseDown={(e) => { e.preventDefault(); it.run(); }}>
                    {it.label}
                  </button>
                ))}
              </div>
            )}
            <textarea
              placeholder="提问，@ 添加文件，/ 输入命令，$ 使用技能"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (menuItems.length > 0) menuItems[0].run();
                  else send();
                }
              }}
            />
            <div className="composer-bar">
              <input ref={fileInputRef} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
              <button className="round-btn" title="上传文件到工作区" onClick={() => fileInputRef.current?.click()}>＋</button>

              <select className="model-select" title="选择智能体"
                value={conv?.agentId ?? ""}
                onChange={(e) => patch({ agentId: e.target.value || undefined })}>
                <option value="">无智能体</option>
                {props.meta.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>

              {props.meta.skills.map((s) => (
                <button key={s.id} className={`chip ${enabledSkills.includes(s.id) ? "" : "off"}`} title={s.description}
                  onClick={() => patch({ skillIds: toggleIn(enabledSkills, s.id) })}>
                  {s.name} <span className="x">{enabledSkills.includes(s.id) ? "×" : "+"}</span>
                </button>
              ))}
              {props.meta.plugins.map((p) => (
                <button key={p.id} className={`chip plugin ${enabledPlugins.includes(p.id) ? "" : "off"}`} title={p.description}
                  onClick={() => patch({ pluginIds: toggleIn(enabledPlugins, p.id) })}>
                  🔌 {p.name}
                </button>
              ))}

              <span className="spacer" />
              <select className="model-select" value={model} onChange={(e) => patch({ model: e.target.value })}>
                {props.meta.models.map((mo) => <option key={mo.id} value={mo.id}>{mo.label}</option>)}
              </select>
              <button className="send" disabled={!input.trim() || streaming} onClick={send}>➤</button>
            </div>
          </div>
        </div>
      </div>
      <FilePanel projectId={props.projectId} reloadKey={filesKey} onChanged={() => setFilesKey((k) => k + 1)} />
    </div>
  );
}

function renderText(t: string) {
  const parts = t.split(/(`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith("`") && p.endsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : <span key={i}>{p}</span>
  );
}

function StepList({ steps }: { steps: StepBlock[] }) {
  if (!steps.length) return null;
  return (
    <div className="steps">
      {steps.map((s, i) => (
        <div className="step" key={i}>
          {s.kind === "tool"
            ? <><b>{s.toolName}</b> {JSON.stringify(s.toolInput).slice(0, 160)}</>
            : s.text}
        </div>
      ))}
    </div>
  );
}

function MessageItem({ m, onRegenerate, disabled }: { m: Message; onRegenerate: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  if (m.role === "user") return <div className="msg user"><div className="bubble">{m.content}</div></div>;
  function copy() { navigator.clipboard.writeText(m.content); setCopied(true); setTimeout(() => setCopied(false), 1200); }
  return (
    <div className="msg">
      {m.steps && m.steps.length > 0 && (
        <>
          <div className="proc" onClick={() => setOpen((o) => !o)}>
            {open ? "▾" : "▸"} 已处理 {m.durationSec ?? 0}s
          </div>
          {open && <StepList steps={m.steps} />}
        </>
      )}
      <div className="answer">{renderText(m.content)}</div>
      <div className="msg-actions">
        <button onClick={copy}>{copied ? "已复制" : "复制"}</button>
        <button onClick={onRegenerate} disabled={disabled}>重新回答</button>
      </div>
    </div>
  );
}

function LiveMessage({ steps, text }: { steps: StepBlock[]; text: string }) {
  return (
    <div className="msg">
      <div className="proc">⏳ 处理过程 ▸</div>
      <StepList steps={steps} />
      <div className="answer">{renderText(text)}{!text && <span style={{ color: "#9a9ca1" }}>思考中…</span>}</div>
    </div>
  );
}
