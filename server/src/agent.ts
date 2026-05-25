import { query, type PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import { projectDir, assertInside, bwrapAvailable, bwrapPrefix } from "./workspace.js";
import type { Skill, StepBlock } from "./types.js";

export interface RunOptions {
  projectId: string;
  model: string;
  prompt: string;
  skills: Skill[];
  /** resume an existing SDK session for multi-turn memory */
  resumeSessionId?: string;
}

export type AgentEvent =
  | { type: "step"; step: StepBlock }
  | { type: "delta"; text: string }
  | { type: "done"; sessionId?: string; durationSec: number };

const FILE_PATH_KEYS = ["file_path", "path", "notebook_path"];

/**
 * Guard every tool call to the project's workspace root. Returns a denial for
 * any file path that escapes the sandbox; allows everything else unchanged.
 */
function makePermissionGuard(projectId: string) {
  return async (toolName: string, input: Record<string, unknown>): Promise<PermissionResult> => {
    try {
      for (const key of FILE_PATH_KEYS) {
        const v = input[key];
        if (typeof v === "string") assertInside(projectId, v);
      }
      return { behavior: "allow", updatedInput: input };
    } catch (e) {
      return {
        behavior: "deny",
        message: `已拦截越界文件访问（工作区隔离）：${(e as Error).message}`,
      };
    }
  };
}

function buildSystemPrompt(skills: Skill[]): string {
  const base =
    "你是 XingfuAgent 智能体平台的助理。你只能访问当前项目工作区内的文件，" +
    "请用简洁的中文回答，必要时使用工具读取或检索工作区文件后再下结论。";
  if (skills.length === 0) return base;
  const skillText = skills
    .map((s) => `## 技能：${s.name}\n${s.systemPrompt}`)
    .join("\n\n");
  return `${base}\n\n以下技能已启用，请在合适时运用：\n\n${skillText}`;
}

/**
 * Run one assistant turn, yielding streaming events. The caller relays these
 * to the browser over SSE.
 */
export async function* runAgent(opts: RunOptions): AsyncGenerator<AgentEvent> {
  const cwd = projectDir(opts.projectId);
  const start = Date.now();

  // Bash takes an opaque `command` string the per-call path guard cannot
  // inspect (e.g. `cat ../../secret`). It is only safe when the OS sandbox
  // (bwrap) confines the process. In the portable path-guard fallback we drop
  // Bash entirely and rely on the structured file tools, whose paths ARE
  // validated by makePermissionGuard — keeping every workspace fully isolated.
  // Tool gating, two SDK levers that behave differently:
  //  - `allowedTools` is an AUTO-APPROVE allowlist: listed tools run WITHOUT
  //    calling `canUseTool`. We deliberately leave it empty so every file tool
  //    is routed through our path guard.
  //  - `disallowedTools` actually REMOVES a tool.
  //
  // Bash takes an opaque `command` string the per-call path guard cannot
  // inspect (e.g. `cat ../../db.json`), so it is only safe when the OS sandbox
  // (bwrap) confines the process. In the portable path-guard fallback we
  // DISALLOW Bash (and network tools) and let the guarded structured file
  // tools (Read/Write/Edit/Glob/Grep) do the work — their paths ARE validated.
  const sandboxed = bwrapAvailable();
  const allowedTools = sandboxed ? ["Bash"] : [];
  const disallowedTools = sandboxed ? [] : ["Bash", "WebFetch", "WebSearch"];

  const response = query({
    prompt: opts.prompt,
    options: {
      model: opts.model,
      cwd,
      allowedTools,
      disallowedTools,
      systemPrompt: buildSystemPrompt(opts.skills),
      // "default" ensures our canUseTool guard is consulted for every tool
      // call (bypassPermissions would auto-approve and skip the guard).
      permissionMode: "default",
      canUseTool: makePermissionGuard(opts.projectId),
      includePartialMessages: true,
      settingSources: [],
      resume: opts.resumeSessionId,
      // On Linux, confine Bash to the project dir via bubblewrap.
      ...(bwrapAvailable()
        ? { env: { ...process.env, XINGFU_BWRAP_PREFIX: bwrapPrefix(opts.projectId) } }
        : {}),
    },
  });

  let sessionId: string | undefined = opts.resumeSessionId;

  for await (const message of response) {
    if (message.type === "system" && message.subtype === "init") {
      sessionId = message.session_id;
    } else if (message.type === "stream_event") {
      const ev = message.event;
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
        yield { type: "delta", text: ev.delta.text };
      }
    } else if (message.type === "assistant") {
      for (const block of message.message.content) {
        if (block.type === "tool_use") {
          yield {
            type: "step",
            step: { kind: "tool", toolName: block.name, toolInput: block.input },
          };
        }
      }
    } else if (message.type === "result") {
      sessionId = message.session_id ?? sessionId;
    }
  }

  yield {
    type: "done",
    sessionId,
    durationSec: Math.max(1, Math.round((Date.now() - start) / 1000)),
  };
}
