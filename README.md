# Pixel Hub

**A local-first desktop workspace for multi-agent engineering teams.** Organize a project, give each agent its own pixel-office presence and CLI terminal, pass work between agents, and keep team chat and a task board in the same native desktop app.

Pixel Hub is an original implementation inspired by the features identified during research into XToken. It does not contain or redistribute XToken executable files, extracted application assets, copied source, or original branding.

## What you get

- A Windows desktop application with an optional in-memory web preview for development.
- A new, hand-drawn pixel office with work desks, agent avatars, activity indicators, and an original warm studio theme.
- Project chat, configurable agent teams, group handoffs, direct `@handle` delivery, reply threads, and per-agent delivery receipts.
- A shared task board with four stages, assignees, and task editing.
- One persistent PowerShell terminal per agent. Launch the installed Codex CLI, Claude Code, Kiro CLI, OpenCode, or a plain PowerShell session in the selected project folder.
- A project inbox for each agent, plus a one-click “Run next” action that runs queued tasks with Codex and posts a reply into the project room.
- Chinese and English UI, light and dark themes, keyboard-friendly dialogs, and responsive layouts.
- SQLite storage in the operating system's application-data folder.

Every workspace is local to this computer. The desktop server binds only to `127.0.0.1`, uses a random session credential, and starts no cloud relay or shared internet service.

## Windows desktop quick start

Install Node.js 24.12 or later and the CLI tools you want to use, then run:

```powershell
git clone https://github.com/superman2003/pixel-hub.git
cd pixel-hub
npm ci
npm start
```

The first window uses an empty local workspace. Select a project folder when creating a workspace. Install your chosen model CLI separately. Pixel Hub launches the CLI already installed on your machine and does not obtain, configure, or retain its model credentials.

For a built-in tour, run `npm run demo`. It starts an isolated demo database, prefilled with example room activity, board cards, and agent roles. The simulator uses local replies. Demo mode does not start agents or touch the workspace database.

Build installable Windows releases with:

```powershell
npm run dist
```

The release command creates a standard per-user NSIS setup program and a portable app. Windows builds include their native node-pty binding. The CI workflow runs the tests and produces a Windows artifact.

## Use the app

1. Add a workspace and pick a local project folder.
2. Add agents with a handle, role, and installed CLI backend.
3. Use a direct message or `@handle` to queue work.
4. Select an agent and choose **Run next** to run the queued task using Codex, or open that agent's terminal and start the selected CLI yourself.
5. Reply to the room or hand the next step to another agent. The room records delivery and reply state, while the board tracks project work.
6. Switch between the office, task board, and the selected agent's persistent local terminal.

Teams belong to a local project and contain up to 18 configured agents. A team handoff creates one room message and one durable inbox delivery per other team member, with delivery and reply progress tracked independently. Members can reply in the original thread or hand the work to another agent.

Each agent has an independent terminal and process. If the process is closed, opening it again starts a new CLI process. The one-click task runner currently requires the Codex CLI. Other installed backends can still be started as interactive terminals.

## Development and tests

```powershell
npm test
npm start:web
```

The web development server listens only on `127.0.0.1`. Set `PIXEL_HUB_PORT=0` to select an operating-system-assigned port, `PIXEL_HUB_DATA` to choose a local data folder, `PIXEL_HUB_DB` to use a specific SQLite file, and `PIXEL_HUB_SHELL` to select a different PowerShell executable.

## API map

Every API route binds to one project ID.

- `GET /api/projects` lists local projects.
- `POST /api/projects` creates a project with a name, description, and optional absolute project path.
- `GET /api/projects/:project/state` returns agents, recent room messages, task cards, and local agent terminals.
- `GET /api/projects/:project/events` streams content-free change notifications to the app window.
- `GET /api/projects/:project/agents/:agent/inbox` reads the selected agent's durable queue.
- `POST /api/projects/:project/agents/:agent/ack` acknowledges a delivered message.
- `POST /api/projects/:project/agents/:agent/status` updates presence to `working`, `idle`, `blocked`, or `offline`.
- `POST /api/projects/:project/agents/:agent/run` starts the next queued Codex task.
- `POST /api/projects/:project/agents/:agent/terminal/start` opens a PowerShell/CLI PTY session.
- `POST /api/projects/:project/agents/:agent/terminal/stop` stops that session.
- `WS /api/projects/:project/agents/:agent/terminal` carries local terminal input, output, and resize events.
- `POST /api/projects/:project/messages` stores a chat post, reply, or direct agent handoff.
- `POST /api/projects/:project/agents` adds or updates a project agent profile.
- `POST /api/projects/:project/teams` creates a project team. `PATCH /api/projects/:project/teams/:team` updates its name, purpose, and member list.
- `POST /api/projects/:project/tasks` and `PATCH /api/projects/:project/tasks/:task` create and update task cards.

A direct message and its inbox entry are inserted in a single SQLite transaction. Hand-offs link the sender's reply to the received item. Agents see only their own project's un-replied deliveries. Live events do not contain message text.

## Scope and limitations

Pixel Hub implements a local desktop multi-agent workflow based on the documented command-line and component evidence. Static strings in `tmux-mobile.exe` mention `Agents > Teams`, a Files page, project messages, and mobile pairing. These strings identify feature vocabulary, but do not recover the exact screens or prove the corresponding runtime paths. Its Pixel Plaza screens, visual assets, and interaction flow remain unverified. Pixel Hub's office map and visual system are independent design choices informed by that limited evidence. Current implementation covers local projects and teams, room messages, task tracking, per-agent terminals, and Codex queued-task execution. Production identity, cloud and mobile workflows, updater behavior, and protocol compatibility remain unverified. Presence animations are visual status cues. The app has no public relay or remote mobile access.

CLI processes are launched only after a user opens an agent terminal or selects **Run next** for a queued task. Codex's `--full-auto` mode runs a task in the selected project folder, so treat the message and the folder as trusted input. Claude Code, Kiro, and OpenCode are available as interactive terminal profiles.

The one-click Codex runner writes its output and final reply to the local project database. Messages, task cards, project paths, terminal scrollback in the current session, and CLI output are stored locally and excluded from Git.

## 中文简介

Pixel Hub 是一款**本机多 Agent 桌面协作工作台**，包含 Agent 团队、项目房间、群组与单人任务交接、任务看板、像素办公室以及独立终端。群组交接会为团队内每位成员分别建立收件箱记录，并显示送达和回复进度。可以给每个 Agent 设置 Codex、Claude Code、Kiro CLI 或 OpenCode；使用 Codex 时，可从收件箱里直接启动下一条待办任务，并把运行摘要回写到房间。

运行 `npm start` 打开桌面窗口。新建项目时选择本机工作目录，再创建 Agent 团队和任务。通过 `npm run dist` 可生成 Windows 安装程序和便携版。现有静态研究在 `tmux-mobile.exe` 中发现 `Agents > Teams`、Files 页面、项目消息及移动配对等字符串，但没有还原对应页面。Pixel Plaza 的原版画面、素材与交互仍未核实。Pixel Hub 的办公室地图与 UI 是基于有限证据独立设计的实现，项目从零实现，不带入 XToken 的二进制、素材或源码。

所有数据均保存在本机 SQLite 数据库，程序只监听回环地址。Pixel Hub 不会替你安装或认证各种模型 CLI。
