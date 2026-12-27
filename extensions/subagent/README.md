# Subagent Example

Delegate tasks to specialized subagents with isolated context windows.

## Features

- **Isolated context**: Each subagent runs in a separate `pi` process
- **Streaming output**: See tool calls and progress as they happen
- **Parallel streaming**: All parallel tasks stream updates simultaneously
- **Markdown rendering**: Final output rendered with proper formatting (expanded view)
- **Usage display**: Shows turns, tokens, cost, and context usage inside each subagent result
- **Abort support**: Ctrl+C propagates to kill subagent processes
- **Session accounting**: Reports subagent usage to the session footer and `/session` with `pi.appendUsage()`
- **Zero-discovery roster**: The tool description lists every available agent (name, source, description) via `prepareLoadout`, so a model can pick the right agent — with the right `agentScope` — in one call, without first listing and reading agent files
- **Visible in the tools list**: A `promptSnippet` puts the tool in the system prompt's visible `<tools>` section, and a guideline steers models away from `tool_search` (which indexes only codemode and deferred tools, never this direct tool)

## Structure

```
subagent/
├── README.md            # This file
├── index.ts             # The extension (entry point)
├── agents.ts            # Agent discovery logic
├── usage.ts             # Usage record for pi.appendUsage()
├── usage.test.ts        # Tests for usage.ts
└── agents/              # Sample agent definitions
    ├── explorer.md      # Read-only search and scoping
    └── builder.md       # Edits existing files
```

## Installation

Copied from the Pi repository (`packages/coding-agent/examples/extensions/subagent`). Install the package from this repository root:

```bash
pi install ./extensions/subagent
```

Agents are discovered only from `~/.pi/agent/agents` and `.pi/agents`, never from a package. To use the sample agents, symlink them:

```bash
mkdir -p ~/.pi/agent/agents
for f in "$(pwd)"/extensions/subagent/agents/*.md; do
  ln -sf "$f" ~/.pi/agent/agents/$(basename "$f")
done
```

The sample agents omit `model` and `thinking`, so they inherit the dispatching session's model and thinking level.

## Security Model

This tool executes a separate `pi` subprocess with a delegated system prompt and tool/model configuration.

**Project-local agents** (`.pi/agents/*.md`) are repo-controlled prompts that can instruct the model to read files, run bash commands, etc.

**Default behavior:** Only loads **user-level agents** from `~/.pi/agent/agents`.

To enable project-local agents, pass `agentScope: "both"` (or `"project"`). Only do this for repositories you trust.

When running interactively, the tool prompts for confirmation before running project-local agents unless the session trust context reports trusted and the agents come from that session project's `.pi/agents` directory. Agents loaded from another task `cwd` still require confirmation. Set `confirmProjectAgents: false` to disable confirmation.

A session with no UI cannot show that prompt. In that case the tool refuses to run project-local agents. It does not run them silently. The call returns a canceled result.

## Usage

### Single agent
```
Use explorer to find all authentication code
```

### Parallel execution
```
Run 2 explorers in parallel: one to find models, one to find providers
```

### Chained workflow
```
Use a chain: first have explorer find the session store, then have builder add the cache
```

## Tool Modes

| Mode | Parameter | Description |
|------|-----------|-------------|
| Single | `{ agent, task }` | One agent, one task |
| Parallel | `{ tasks: [...] }` | Multiple agents run concurrently (max 8, 4 concurrent) |
| Chain | `{ chain: [...] }` | Sequential with `{previous}` placeholder |

## Output Display

**Collapsed view** (default):
- Status icon (✓/✗/⏳) and agent name
- Last 5-10 items (tool calls and text)
- Usage stats: `3 turns ↑input ↓output RcacheRead WcacheWrite $cost ctx:contextTokens model`

**Expanded view** (Ctrl+O):
- Full task text
- All tool calls with formatted arguments
- Final output rendered as Markdown
- Per-task usage (for chain/parallel)

**Chain progress**:
- The header counts completed steps against the number of steps you asked for, for example `1/4 steps`
- A stopped chain keeps the full total, so a partial run never looks complete
- The ✓ icon needs every requested step to succeed

**Parallel mode streaming**:
- Shows all tasks with live status (⏳ running, ✓ done, ✗ failed)
- Updates as each task makes progress
- Distinguishes pending, running, completed, failed, and aborted tasks
- Returns each completed task summary to the parent model with its own 50 KB limit
- Returns failure diagnostics from stderr/error messages when a child exits before producing output

**Tool call formatting** (mimics built-in tools):
- `$ command` for bash
- `read ~/path:1-10` for read
- `grep /pattern/ in ~/path` for grep
- etc.

## Agent Definitions

Agents are markdown files with YAML frontmatter:

```markdown
---
name: my-agent
description: What this agent does
tools: read, grep, find, ls
model: claude-haiku-4-5
thinking: high
---

System prompt for the agent goes here.
```

`thinking` accepts `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, or `max`.

The subagent inherits the session model when `model` is omitted. It inherits the session thinking level only when both `model` and `thinking` are omitted.

**Locations:**
- `~/.pi/agent/agents/*.md` - User-level (with `agentScope: "user"` or `"both"`)
- `.pi/agents/*.md` - Project-level (only with `agentScope: "project"` or `"both"`)

Project agents override user agents with the same name when `agentScope: "both"`.

## Sample Agents

| Agent | Purpose | Model | Tools |
|-------|---------|-------|-------|
| `explorer` | Read-only search and scoping | inherited | read, fffind, ffgrep |
| `builder` | Edits existing files | inherited | read, fffind, ffgrep, edit |

## Error Handling

- **Exit code != 0 or signal termination**: Tool returns an error with preserved stderr/output
- **Spawn errors**: Tool returns the spawn diagnostic
- **stopReason "error"**: LLM error is propagated with its error message
- **Abort**: Ctrl+C sends SIGTERM, escalates to SIGKILL after five seconds if needed, and preserves partial details/usage
- **Chain mode**: Stops at the first failing step and reports which step failed, for example `Chain stopped at step 2 of 4`
- **First error wins**: a child that reports an error and then sends a normal message stays failed, and its error message is kept
- **Abort**: the status is `aborted` as soon as the abort is requested, even when the child exits on its own
- **Setup failure**: a failed prompt write reports that one task as failed; the other parallel tasks still run and report
- **Canceled prompt**: a declined or refused project-agent confirmation returns a canceled result with `isError`, so the calling model sees a non-success

## Limitations

- Output truncated to last 10 items in collapsed view (expand to see all)
- Single and chain output is capped at 50 KB/2,000 lines; full results remain in tool details
- Parallel output keeps a separate 50 KB budget per task, allowing up to roughly 400 KB across eight tasks
- Child usage is displayed in tool details but is not added to the calling session's usage totals
- Agents are snapshotted from each task's effective cwd when the tool invocation starts; relative task cwd values resolve from the session cwd
- Parallel mode limited to 8 tasks, 4 concurrent
