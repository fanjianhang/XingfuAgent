import { query, type PermissionResult } from "@anthropic-ai/claude-agent-sdk";
import { projectDir, assertInside, bwrapAvailable, bwrapPrefix } from "./workspace.js";
import type { Skill, StepBlock } from "./types.js";

export interface RunOptions {
  projectId: string;
  model: string;
  prompt: string;
  skills: Skill[];
  /** extra agent-level system prompt (from the selected Agent persona) */
  agentPrompt?: string;
  /** SDK tool names enabled by conversation plugins, e.g. ["WebSearch"] */
  pluginTools?: string[];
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

function buildSystemPrompt(skills: Skill[], agentPrompt?: string): string {
  const base =
    "你是 XingfuAgent 智能体平台的助理。你只能访问当前项目工作区内的文件，" +
    "请用简洁的中文回答，必要时使用工具读取或检索工作区文件后再下结论。";
  const parts = [base];
  if (agentPrompt && agentPrompt.trim()) parts.push(`## 智能体设定\n${agentPrompt.trim()}`);
  if (skills.length > 0) {
    const skillText = skills
      .map((s) => `## 技能：${s.name}\n${s.systemPrompt}`)
      .join("\n\n");
    parts.push(`以下技能已启用，请在合适时运用：\n\n${skillText}`);
  }
  return parts.join("\n\n");
}

/**
 * Run one assistant turn, yielding streaming events. The caller relays these
 * to the browser over SSE.
 */
export async function* runAgent(opts: RunOptions): AsyncGenerator<AgentEvent> {
  const cwd = projectDir(opts.projectId);
  const start = Date.now();

  // Tool gating, two SDK levers that behave differently:
  //  - `allowedTools` is an AUTO-APPROVE allowlist: listed tools run WITHOUT
  //    calling `canUseTool`. File tools are kept OUT of it so every file
  //    access is routed through our path guard.
  //  - `disallowedTools` actually REMOVES a tool.
  //
  // Bash takes an opaque `command` string the per-call path guard cannot
  // inspect (e.g. `cat ../../db.json`), so it is only safe when the OS sandbox
  // (bwrap) confines the process. In the portable path-guard fallback we
  // DISALLOW Bash and let the guarded structured file tools (Read/Write/Edit/
  // Glob/Grep) do the work — their paths ARE validated.
  //
  // Plugin tools (WebSearch/WebFetch) are network tools that never touch the
  // filesystem, so they're safe across workspaces and auto-approved when the
  // conversation enables the corresponding plugin.
  const sandboxed = bwrapAvailable();
  const pluginTools = opts.pluginTools ?? [];
  const allowedTools = [...(sandboxed ? ["Bash"] : []), ...pluginTools];
  const networkTools = ["WebFetch", "WebSearch"];
  const disallowedTools = [
    ...(sandboxed ? [] : ["Bash"]),
    ...networkTools.filter((t) => !pluginTools.includes(t)),
  ];

  const response = query({
    prompt: opts.prompt,
    options: {
      model: opts.model,
      cwd,
      allowedTools,
      disallowedTools,
      systemPrompt: buildSystemPrompt(opts.skills, opts.agentPrompt),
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
