![Agent Flow: live canvas of your Orca agents](plugin/assets/banner.png)

# Agent Flow for Orca

![Agent Flow: an agent's chat next to the live canvas (test data)](plugin/assets/screenshots/chat.webp)

A live, n8n-style canvas of everything your agents are doing in [Orca](https://github.com/stablyai/orca):
lead orchestrators, workers, Claude subagents, tasks and their dependencies, handoffs between agents,
worktrees, reviews, tests, failures and retries, with controls to act on them.

Everything on the canvas comes from Orca's real runtime. Nothing is simulated: a node only shows as
running while Orca reports live activity for it, values Orca does not expose are marked
"Not available from Orca", and inferred values (such as a task's kind) are labelled as inferred.

## Active by default

The canvas opens on **Active**: only agents Orca reports as working, waiting for input or blocked
right now, plus whatever connects them (their lead, team, parent agent) and their live subagents.
Switch to **All** in the toolbar to see finished runs and history.

Every agent node shows the real logo of the AI it runs (Claude, OpenAI/Codex, Gemini/Antigravity,
Cursor, GitHub Copilot, and others); agents without a published mark get a monogram. The marks are
trademarks of their owners and are used only to identify which AI an agent runs (path data from
[Simple Icons](https://simpleicons.org), CC0).

## Project boxes

By default every agent sits in a box for the project it works in, n8n-style: each box shows the
project name and path, how many agents are live, and the logos of the AIs inside. Boxes can be
moved, resized and collapsed, and the toolbar's project picker shows one project at a time
(**Flat** turns the boxes off).

An agent's project is decided in this order:

1. **Your path rules** (**⋯** in the toolbar): a folder or glob (`~`, `*`, `**`) → box name,
   e.g. `~/Code/acme/** → Acme`. Rules win over everything below.
2. The project Orca names for the agent (orchestration dispatches carry it).
3. The worktree's own `.git` pointer (exact repository).
4. Orca's project for that worktree, or the project's root folder. A project rooted at your home
   folder only matches agents working directly in it, so it never swallows everything.
5. Orca's worktree layout (`<workspaces>/<project>/<worktree>`), so removed worktrees still land in
   the right box.
6. Otherwise **Other**.

A run's lead sits in the project where most of its workers are; a worker in another project stays
in that project's box and the edge crosses between boxes. Boxes can be renamed and colored in the
same dialog.

## Two views, one state

- **Hierarchy**: who works for whom. Lead orchestrator → teams (by account) → workers → subagents.
  An open task or decision marks the card of the agent that has it.
  Agents outside an orchestration run are grouped by worktree. Finished agents fold into one
  "Finished (N)" card: select it for a list you can search, or press **+N** to put them on the board.
- **Workflow**: how work flows. Run → tasks as a dependency DAG → worktrees, with open decisions as
  blocker nodes. Finished tasks that nothing waits on fold away.

A run that ended more than 2 hours ago leaves both views once none of its agents work. Pick it in the
toolbar's run list to see it again.

Switching views never touches your agents.

Edges are coloured by status and animate only with verified activity:

| Status | Edge |
| --- | --- |
| Running | blue, moving particles |
| Review / testing | purple, moving particles |
| Ready | neutral line |
| Blocked | amber |
| Failed | red |
| Done | green |
| Cancelled | muted dashed |

Agent-to-agent messages (handoffs, `worker_done`, questions) appear as animated message edges for a
minute after they are sent. Animation respects `prefers-reduced-motion`. The moving
particles stop when more than 60 edges are active or the board is zoomed out below 50%; the colours stay.

## Sidebar

The left sidebar lists every agent by how it stands: **Needs you** (blocked agents, open decisions,
recent failures), **Working**, **Waiting** and **Finished**. A failed task and the worker that failed at
it are one item there. An agent's subagents are behind the arrow on its row. The search box covers all
four groups. Under them are projects, runs, tasks, accounts and models.

**Finished** is newest first, by day, with filters for time and result. The subagents of one agent
share a row; in a search each one says whose it was. Finished subagents are kept for 3 days, other
agents for 7.

## Where to open it

| Surface | How |
| --- | --- |
| Sidebar panel | The **Agent Flow** icon in Orca's right sidebar, or the command **Agent Flow: Show panel**. It opens on the list of agents; **Board** shows the canvas, and **Activity** the timeline, messages, errors and history. |
| Full board (browser) | Click **Agent Flow** in the status bar, the ↗ button in the sidebar panel, or run **Agent Flow: Open full board**. It opens `http://127.0.0.1:<port>/#token=…` in your default browser. The browser tab shows how many things need you. **Agent Flow: Show browser dashboard link** shows the link instead. |
| Canvas in an Orca tab | Tab bar **+** → **New Agent Flow canvas** (or open any `.agentflow` file). Layout and node positions are saved in that file. |

Keyboard (`?` lists the shortcuts, and can turn off those of a single key): `1` hierarchy, `2` workflow, `f` fit, `l` auto-layout (with Undo), `/` find an agent (`Enter` opens the first match), `n` next thing that needs you, `Enter` inspect,
`Esc` clear selection. Right-click a node for its actions. Drag on the empty board to select several, or Shift-click them one by one.
Scroll, or drag with the middle or right button, to move the board.
While an agent's question shows, a number goes to that choice and `Enter` answers.

## Subagents

Claude subagents appear under the agent that spawned them, for **every** Claude session (chat
tabs and terminals), live while they run, with their own conversation in the Chat tab. Agent
Flow reads the files Claude Code itself writes
(`~/.claude/projects/<project>/<session>/subagents/*.meta.json` and `.jsonl`, also inside each
Orca-managed account profile), locally and read-only. Orca's tool hooks add instant detection for
agents in terminals, and both sources merge into one node (same tool-call id).

**Workflow runs** (Claude's multi-phase workflows, e.g. Review → Verify) group under one
"Workflow *wf_…*" node per run, with the phase counts as its subtitle ("Review 4 · Verify 2").
A running workflow is expanded; a finished one folds to one card. The Info tab of a workflow
subagent shows its workflow, phase and spawn depth, and a **Jump to parent** button.

**Codex subagents** (`spawn_agent`) appear the same way, read from the rollout files Codex writes
(`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, newest 7 days): a spawned agent's first line
names its parent thread, which is the session id Orca reports for the parent. Codex encrypts the
task text, so the card shows the task name and nickname only.

## Chat view

**Send images**: paste (Ctrl+V), drop, or use 📎 in the message box (PNG, JPEG, WebP, GIF; up to 10 MB
each, 5 per message). Claude in a terminal reads them as attached files; other agents get the file
path. Images are saved in Agent Flow's own state folder (`attachments/<id>/`), never inside Orca's
data folder, and only files Agent Flow saved itself can be sent.

The inspector's **Chat** tab shows the agent's conversation as a chat, built on
[assistant-ui](https://www.assistant-ui.com): your messages and the agent's replies as bubbles,
markdown and code, collapsible thinking and tool-call cards (each tool's input and output), the
model and effort of each reply, and images inline: screenshots tools returned and images you
pasted show as thumbnails and open full size on click (loaded on demand). The composer at the
bottom sends to the agent:

| Agent | How the message is delivered |
| --- | --- |
| Terminal agent | Typed into its terminal and submitted (`terminal.sendText`) |
| Chat session (no terminal) | Not possible: Orca's plugin API cannot message chat sessions, so the box says so. Type in the chat in Orca. A proposed official API is in [`upstream/`](upstream/). |
| Terminal-less orchestration worker | Orchestration message (`orca orchestration send`); coordinator rules apply |
| Subagent | Not possible (it only takes its brief from its parent) |

Model and effort come from the agent's own session files (Claude: each reply's `model` and
`effort`; Codex: each `turn_context`), so they are real values, updated when they change.

## Answer agents from the chat

When an agent is blocked on you, selecting it opens its Chat tab, with a **Needs your answer** card
above the message box: the question in the words of its terminal, with the command or the file it is
about, and a button per choice. When the start of a very long question is not on the screen, the card says so.

- **Terminal agents**: the numbered menu on the agent's screen (e.g. `1. Yes  2. Yes, and don't ask
  again  3. No`) becomes buttons; a button re-reads the screen and presses that key only if the same
  question is still there, then checks it went away.
- Choices that keep allowing things ("don't ask again", "always") ask you to confirm first.
- **Decisions** (Orca's decision gates): picking one under **Needs you** opens the question in the Info
  tab, with a field for your answer. The task it belongs to offers **Answer decision…** too. Answering is
  a coordinator-only action (below).
- **Chat sessions** (no terminal): the question is shown, but Orca's plugin API cannot answer it, so
  the card says to answer it in the chat in Orca.

## Prompt actions and agent teams

Above the message toolbar: **Parallel subagents** (Claude) adds instructions to split the prompt and
run its parts as parallel subagents; you can read the exact text before sending. **Agent team…**, or
**Start a run** in the toolbar, picks agents (Claude, Codex, Antigravity, any with an Orca account or
an installed CLI) and a **primary**: the primary is launched as the lead of a real Orca orchestration
run, starts the others as parallel workers in their own worktrees, and merges their results. Every
team launch asks for confirmation first; if Orca refuses it, the reason from Orca's log is shown.

## Inspector

For the selected node: **Info** (status, task, model, effort, duration, tokens, account and branch, then
the task's result, files modified, spec and acceptance criteria; worktree, session, dispatch, attempts, how
the account was identified and what Orca does not report are under "IDs and other details"), **Chat** (the agent's recorded conversation with
collapsible tool calls: from Orca's orchestration transcript for workers, from Claude Code's own
session file for Claude sessions and subagents, otherwise terminal output) with a **prompt
composer**, **Log**
(state changes, tool calls and messages in one list, newest first), **Git** (read-only: branch, changed files, diff stat, recent commits,
conflicts) and **Actions**.

The bottom panel starts closed, as a bar with its tabs: **Timeline**, **Messages**, **Errors** and
**History**. The timeline puts an agent's status changes in one row and stands still while you read.
Errors also lists what failed before Agent Flow started, as long as it still needs you.
In History every orchestration run is saved, can be **replayed** step by step (purely visual, nothing
re-runs) and **exported** as a Markdown summary.

## Controls, and what each one really does

Every control calls a documented Orca operation, is validated again in the worker, runs at most once
per click, and reports Orca's real answer. Destructive ones ask for confirmation first.

| Control | Backend | Notes |
| --- | --- | --- |
| Open terminal | host `terminal.focus` | |
| Send a prompt to an agent | host `terminal.sendText` (terminal agents); `orchestration send` (workers) | Enter sends, Shift+Enter is a new line. Chat sessions and subagents: no Orca API, so the box says why and stays disabled |
| Launch agent in a worktree | host `agent.launch` | Uses your normal Orca settings and selected account |
| Resume a past session | host `agent.resume` | |
| Create / open worktree | host `workspace.create` / `workspace.open` | |
| Stop worker | `orca orchestration worker-stop` | Confirmed; closes the worker's terminal, keeps the worktree |
| Stop a plain agent | host `terminal.close` | Only terminals Agent Flow opened, as Orca allows |
| Cancel task | `worker-stop`, then `task-update failed/cancelled` | Second step needs the coordinator (below) |
| Retry / dispatch task (pick agent, model, effort) | `orca orchestration worker-start [--retry-of]` | Coordinator only |
| New task, dependencies | `orca orchestration task-create` | Coordinator only |
| Answer a decision, message an agent | `gate-resolve`, `send` | Coordinator only |
| Change a running agent's model/effort | none | **Not supported by Orca**: shown disabled. Choose the model when retrying or dispatching instead. |
| Pause / resume an agent | none | **Not supported by Orca** |

**Coordinator-only actions.** Orca only lets a Run's coordinator change its tasks. By default Agent
Flow shows the exact `orca orchestration …` command to run in the coordinator (with a Copy button).
If you turn on **Act as the Run coordinator** in settings and the Run's coordinator is a terminal,
Agent Flow runs it with that coordinator's handle after you confirm. Runs coordinated from a chat
session have no terminal handle, so they always use the copy-the-command path.

## Where the data comes from

| Data | Source |
| --- | --- |
| Live agent status | host event `agent.status.changed`, `agents.list`, `workspace.list` |
| Claude subagents | Claude Code's subagent files (all Claude sessions) + hooks `agent.tool.before/after` (terminal agents) |
| Codex subagents | Codex's rollout files (`session_meta.parent_thread_id`), read-only |
| Cost | Not reported by Orca. **Estimated** from the token total at a blended public list price for the model (80% input / 20% output), always labelled "est."; unknown models get no estimate |
| Conversations of Claude sessions | Claude Code's session transcript (`<session>.jsonl`), tail only |
| Runs, tasks, dependencies, workers, model/effort, retries | `orca orchestration run-list / run-show / task-list / worker-list / worker-show` |
| Messages and handoffs | `orca orchestration inbox` |
| Decision gates | `orca orchestration gate-list` |
| Conversations | `orca orchestration worker-read` |
| Accounts | `orca account list` |
| Which account a session uses | the agent CLI's own session file in that account's profile; fallback: the profile an agent was launched with (`agent.launch.before`) |
| Tokens, message counts | host `agent.listSessions` |

## Settings

Under **Settings → Plugins → Agent Flow**:

Everything is **on by default**, so after you approve the plugin it works fully with no setup;
turn anything off here:

- **Browser dashboard** (on), **Dashboard port** (4790; the next free one is used),
  **Allow controls from the browser dashboard** (on; turn off to make the dashboard view-only).
- **Act as the Run coordinator** (on; each action still asks you to confirm).
- **Check for updates** (on): every 6 hours Agent Flow asks GitHub for its newest release (one public
  request; nothing about you is sent). When a newer version is out, a banner under the toolbar offers
  **Update** (runs `orca plugin update`; if the new version needs more access, it shows Orca's
  approve command to copy instead), **What's new** and **Later**. Development folders never check.
- **Orca CLI path**: leave empty. On many Linux desktops `/usr/bin/orca` is the GNOME *screen
  reader*; Agent Flow detects it and never runs it.

Optional **team and role labels** (**⋯** in the toolbar): name accounts ("Team A") and models or agents
("Plan reviewer"). They are stored only in this plugin's local storage, never in the code.

## Security

Account addresses are masked before they reach any view (`ais*****@k****.a**`).

- The dashboard listens on `127.0.0.1` only and needs a random 256-bit token. The token is kept in
  Orca's encrypted plugin secrets, or in a `0600` file when no OS keyring is available, and a new
  one is issued every time the dashboard is turned on, so old links stop working. It travels
  in the URL fragment (never sent to the server) and then in an `Authorization` header.
- Requests with a non-loopback `Host` (DNS rebinding) or a foreign `Origin` are refused. Bodies
  must be JSON, and the dashboard can never toggle itself.
- Every command is validated strictly (unknown fields refused) in the worker. CLI arguments go
  straight to `execFile`, never a shell, and every value travels as one `--flag=value` argument,
  so free text can never be read as another flag.
- Terminal output, transcripts, specs and messages are redacted for API keys, tokens, JWTs,
  passwords and private keys before they reach any view, history file or the dashboard.
- Git inspection is read-only and limited to worktrees Orca knows about. The plugin never merges,
  pushes or force-pushes.
- Hooks only observe. They return immediately, so Claude Code never waits on Agent Flow.

## Install

From GitHub (pinned to the newest `vX.Y.Z` tag; Orca lists the access it asks for and the exact
command to approve it):

```sh
orca plugin install sokpisethnhoeun/agent-flow
```

From a local checkout (development, live reload):

```sh
npm install && npm run build
orca plugin dev load .          # approve the access it lists
orca plugin open local.agent-flow
```

Requires Orca **1.4.259** or later.

## Development

**Releasing:** raise `version` in `plugin/orca-plugin.json` and `package.json`, run `npm run check`,
commit, then `node scripts/release-commit.mjs`. It makes a commit on the `release` branch whose root
is `plugin/` and tags it `v<version>`; push `main`, `release` and the tag. Orca installs and updates
from the newest version tag, so users get only the plugin folder.

```sh
npm install
npm run build       # dist/worker.mjs + dist/ui/* (committed, so Git installs need no build)
npm run build:local # .local/plugin/ for this machine only: adds the chat-session driver (see Known limitations)
npm run watch       # rebuild on change; Orca reloads the dev plugin
npm test            # 650 unit and integration tests (node:test via tsx)
npm run test:ui:fixture  # real clicks in Orca's browser against test data, a screenshot per step
                         # includes a performance budget step: after 85 subagents appear at once,
                         # graph build p95 < 120 ms and layout p95 < 250 ms (`window.__afPerf.summary()`)
npm run test:ui     # read-only click-through of your live dashboard
npm run check:all   # all of the above
npm run typecheck
orca plugin validate plugin
```

Layout: `src/shared` (contracts, validation, redaction), `src/worker` (adapters, store, commands,
dashboard, persistence), `src/ui` (React Flow canvas, nodes, edges, panels), `test/`. See
[PLAN.md](PLAN.md) for the architecture.

## Known limitations

- Orca's host API 1.9 (Orca 1.4.259) lists agents only for the focused workspace. Other
  workspaces' agents appear as soon as they change status, or right away when their agent CLI writes
  a session file (Claude).
- Subagents are drawn for Claude and Codex (from their own session files). Other agents do not
  record subagent identity in a way Agent Flow can read, so none are drawn for them.
- Orca's plugin API cannot message or answer chat sessions, so the published Agent Flow only shows
  them. It uses only Orca's public plugin API and `orca` CLI, never Orca's private runtime
  connection. For your own machine, `npm run build:local` builds `.local/plugin/` **with** a
  chat-session driver (`src/worker/local-chat/`, Orca's private local runtime: send, answer
  questions and approvals, real image attachments). Load it with
  `orca plugin dev load <repo>/.local/plugin`. It may break on an Orca update and must not be
  published: the community directory rejects it.
- Orca caps a panel's data at 1 MiB. With a very long history, the panel leaves out the oldest
  finished subagents first (live agents always stay); the browser dashboard shows everything.
- No API to change a running agent's model or effort, or to pause it.
- Cost is not reported by Orca. The "est." figures are token totals times public list prices in
  `src/shared/pricing.ts`; they ignore caching, long-context tiers and discounts.
- Task kind (review, test, merge, plan) is inferred from the title and labelled as inferred.
- Merges are left to Orca's source-control view; Agent Flow shows conflicts and changes only.

## License

MIT
