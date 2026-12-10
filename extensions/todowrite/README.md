# todowrite

One todo list per session, for live plan execution tracking.

The extension gives the agent one `write-todos` tool, one prompt anchor, and one drift gate. It writes no files.

## Install

From a checkout of this repository:

```bash
pi install ./extensions/todowrite
```

The package needs pi (`@earendil-works/pi-coding-agent`), `@earendil-works/pi-ai`, and `typebox` as peer dependencies.

## What you see

- The status line shows `Todos: 2/5` while the list has open work.
- `/todos` shows or hides the list widget.
- A nudge stays out of the transcript. It goes to the model only.

## Tool contract

`write-todos` is a patch tool. A call sends only what changes.

| Field | Meaning |
| --- | --- |
| `todos` | Entries to add or change. Each entry has `id`, optional `content`, optional `status`. |
| `remove` | Ids to drop. |
| `clear` | Start from an empty list before `todos` applies. |

Statuses are `pending`, `in_progress`, `completed`, and `cancelled`.

Rules:

- An unmentioned todo stays as it is.
- An existing id keeps its content and status when you omit them.
- A new id needs `content`. Its status defaults to `pending`.
- `remove` wins when an id is also in `todos`.
- A duplicate id, a new id without content, or an unknown id in `remove` rejects the whole call. The list does not change.

One status flip is one short entry:

```json
{ "todos": [{ "id": "todo-2", "status": "completed" }] }
```

## How the agent stays on the list

1. **Anchor.** Each run starts with a `todos` prompt section: `2/5 complete. In progress: todo-3 fix ids. Pending: todo-1, todo-4.` The line carries the ids that a patch call needs.
2. **Compaction.** Compaction summarizes old tool results. The extension restates the line once after a compaction, so the list survives in context.
3. **Drift gate.** When a run that changed the list ends with a text answer and open work remains, the extension appends one reminder and asks for one more request. The budget is one nudge per run, so a stale list never nags.

## State

The list lives in the tool-result details of the session branch, not in memory or on disk. A resume, a fork, and a `/tree` move each rebuild the list from the branch. History that leaves the tree leaves the list.

## Files

- `index.ts` registers the tool, the `/todos` command, the status line, the widget, and the hooks.
- `resolve.ts` holds the pure logic: patch resolution, the anchor line, and the drift-gate predicate.
- `*.test.ts` files sit beside the code.
