# XingfuAgent 原型

基于 **Claude Agent SDK** 的多用户智能体平台原型，参考截图复刻。聚焦三件事：

1. **Claude Agent SDK 集成** —— 真实调用 `query()`，流式输出 + 工具调用过程展示
2. **项目级工作区隔离** —— 每个项目独立目录，智能体的文件操作被限制在本项目内
3. **可配置模型** —— 每个会话可切换 Opus / Sonnet / Haiku

## 技术栈

- 后端：Node + TypeScript + Express，`@anthropic-ai/claude-agent-sdk`，SSE 流式
- 前端：React + Vite + TypeScript（零 UI 库，纯 CSS 复刻 XingfuAgent 界面）
- 存储：单文件 JSON（`server/data/db.json`），原型够用

## 快速开始

```bash
npm install          # 安装 server + web 依赖（npm workspaces）
export ANTHROPIC_API_KEY=...   # 已在环境中则跳过
npm run seed         # 写入演示用户/项目/工作区文件
npm run dev          # 同时启动后端(8787) 与前端(5173)
```

打开 http://localhost:5173 。右上角下拉可切换演示用户（**兴福龙** / **李四**），
观察两者的项目与文件互不可见。

## 工作区隔离设计（重点）

参考平台使用 `bwrap`(bubblewrap) 做 OS 级沙箱。本原型实现两层、按环境自适应：

| 层 | 机制 | 生效环境 |
|---|---|---|
| OS 沙箱 | `bwrap --unshare-all --bind <projectDir>` 限制进程仅能看到本项目目录，Bash 工具在沙箱内运行 | Linux 且安装了 `bwrap` |
| 路径守卫 | `canUseTool` 回调对每次文件工具调用做路径校验，拒绝任何越出项目根目录的路径；并 **禁用 Bash** | 无 bwrap 时（如 macOS 演示） |

> 顶栏的 🔒 标签会显示当前生效的隔离模式（`bwrap 沙箱` 或 `目录隔离(MVP)`）。

关键实现：
- `server/src/workspace.ts` —— 项目目录管理、`assertInside()` 路径守卫、`bwrapPrefix()`
- `server/src/agent.ts` —— SDK 集成。`allowedTools` 为空（不自动放行），强制每次工具调用经过 `canUseTool` 守卫；非沙箱环境 `disallowedTools` 移除 Bash/网络工具

### 为什么非沙箱环境要禁用 Bash？

`canUseTool` 只能检查结构化文件工具（Read/Write/Edit/Glob/Grep）的路径参数。
Bash 的 `command` 是不透明字符串（`cat ../../db.json` 无法事前校验），
因此仅在 OS 沙箱能约束进程时才开放，否则禁用，所有文件操作走受守卫的结构化工具。

## 目录结构

```
server/src/
  agent.ts        Agent SDK 封装 + 工具守卫 + 流式事件
  workspace.ts    工作区隔离（bwrap / 路径守卫）
  index.ts        Express 路由（用户/项目/会话/文件/SSE 聊天）
  store.ts        JSON 存储 + 模型列表
  seed.ts         演示数据
web/src/
  components/     Sidebar / TopBar / ChatView / FilePanel / AgentsView / AdminView
  api.ts          API 客户端 + SSE 解析
```

## 模型配置

`server/src/store.ts` 的 `MODELS` 列出可选模型，会话级别在底部下拉切换，
通过 `query({ options: { model } })` 传入 SDK。
