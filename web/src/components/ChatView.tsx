import { useEffect, useRef, useState } from "react";
import {
  api, streamChat, type Conversation, type Meta, type Message, type StepBlock, type User,
} from "../api";
import { FilePanel } from "./FilePanel";

export function ChatView(props: {
  meta: Meta;
  user: User;
  projectId: string;
  convId?: string;
  onConvCreated: (id: string) => void;
}) {
  const [conv, setConv] = useState<Conversation>();
  // internal active conversation id — lets us create a conversation mid-stream
  // without the parent remounting this component (which would abort the SSE).
  const [convId, setConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveSteps, setLiveSteps] = useState<StepBlock[]>([]);
  const [liveText, setLiveText] = useState("");
  const [filesKey, setFilesKey] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Sync to parent-driven conversation changes (sidebar click / 新建聊天).
  // Ignore when parent's convId already matches what we created locally, so an
  // in-flight stream is never interrupted.
  useEffect(() => {
    if (props.convId === convId) return;
    setConvId(props.convId);
    if (props.convId) {
      api.conversations(props.projectId).then((cs) =>
        setConv(cs.find((x) => x.id === props.convId))
      );
      api.messages(props.convId).then(setMessages);
    } else {
      setConv(undefined);
      setMessages([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.convId, props.projectId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, liveText, liveSteps]);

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

  async function send() {
    const prompt = input.trim();
    if (!prompt || streaming) return;
    const c = await ensureConv();
    setInput("");
    setMessages((m) => [...m, { id: "u" + Date.now(), conversationId: c.id, role: "user", content: prompt, createdAt: Date.now() }]);
    setStreaming(true);
    setLiveSteps([]); setLiveText("");
    await streamChat(c.id, prompt, {
      onStep: (s) => setLiveSteps((x) => [...x, s]),
      onDelta: (t) => setLiveText((x) => x + t),
      onDone: (msg) => {
        setMessages((m) => [...m, msg]);
        setStreaming(false); setLiveText(""); setLiveSteps([]);
        setFilesKey((k) => k + 1); // agent may have written files
      },
      onError: (e) => {
        setMessages((m) => [...m, { id: "e" + Date.now(), conversationId: c.id, role: "assistant", content: "⚠️ " + e, createdAt: Date.now() }]);
        setStreaming(false); setLiveText(""); setLiveSteps([]);
      },
    });
  }

  async function updateModel(model: string) {
    const c = await ensureConv();
    setConv(await api.patchConversation(c.id, { model }));
  }
  async function toggleSkill(id: string) {
    const c = await ensureConv();
    const ids = c.skillIds.includes(id) ? c.skillIds.filter((x) => x !== id) : [...c.skillIds, id];
    setConv(await api.patchConversation(c.id, { skillIds: ids }));
  }

  const model = conv?.model ?? props.user.defaultModel;
  const enabledSkills = conv?.skillIds ?? props.meta.skills.map((s) => s.id);
  const empty = messages.length === 0 && !streaming;

  return (
    <div className="content">
      <div className="chat-col">
        {empty ? (
          <div className="center-hint"><h1>接下来要做什么?</h1></div>
        ) : (
          <div className="messages" ref={scrollRef}>
            {messages.map((m) => <MessageItem key={m.id} m={m} />)}
            {streaming && <LiveMessage steps={liveSteps} text={liveText} />}
          </div>
        )}

        <div className="composer">
          <div className="composer-inner">
            <textarea
              placeholder="提问，@ 添加文件，/ 输入命令，$ 使用技能"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            />
            <div className="composer-bar">
              <button className="round-btn">＋</button>
              {props.meta.skills.map((s) => (
                <button
                  key={s.id}
                  className={`chip ${enabledSkills.includes(s.id) ? "" : "off"}`}
                  title={s.description}
                  onClick={() => toggleSkill(s.id)}
                >
                  {s.name} <span className="x">{enabledSkills.includes(s.id) ? "×" : "+"}</span>
                </button>
              ))}
              <span className="spacer" />
              <select className="model-select" value={model} onChange={(e) => updateModel(e.target.value)}>
                {props.meta.models.map((mo) => <option key={mo.id} value={mo.id}>{mo.label}</option>)}
              </select>
              <button className="send" disabled={!input.trim() || streaming} onClick={send}>➤</button>
            </div>
          </div>
        </div>
      </div>
      <FilePanel projectId={props.projectId} reloadKey={filesKey} />
    </div>
  );
}

function renderText(t: string) {
  // minimal inline code rendering for `...`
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

function MessageItem({ m }: { m: Message }) {
  const [open, setOpen] = useState(false);
  if (m.role === "user") return <div className="msg user"><div className="bubble">{m.content}</div></div>;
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
