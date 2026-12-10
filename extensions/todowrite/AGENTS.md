# todowrite Extension Agent Guide

## Overview

The todowrite extension registers one `write-todos` tool, one `/todos` command, and three hooks that keep the agent on the list. It uses TypeScript, ESM, and Node 22. The root `AGENTS.md` has the shared repository rules. The closest `AGENTS.md` wins.

## Commands

Run these commands from the repository root.

- Install dependencies: `pnpm install`
- Type-check: `pnpm typecheck`
- All tests: `pnpm test`
- Tests for this extension: `node --experimental-strip-types --test extensions/todowrite/*.test.ts`

## Testing

- `resolve.test.ts` covers the pure logic. No mock is needed.
- `index.test.ts` drives the real extension on a fake `pi` and a fake context. It covers the tool result, the prompt section, the compaction note, and the drift gate.
- Add a test for each behavior change. Write the test first and watch it fail.
- Run `pnpm typecheck` and `pnpm test` before a commit.

## Behavior rules

Keep these properties. They are the purpose of the extension.

- One list exists for each session. The list lives in the tool-result details of the session branch. `session_start` and `session_tree` rebuild it from the branch.
- A call patches the list. An unmentioned todo stays. `remove` drops ids and wins over `todos`. `clear` starts an empty list.
- A rejected call changes nothing and returns `isError: true`.
- `resolve.ts` stays pure: no pi import, no IO, no mutable state. All state lives in `index.ts`.
- `describeTodos` is the single source of the anchor line. The prompt section, the compaction note, and the nudge all use it.
- The prompt anchor is one line with the `in_progress` todo and the pending ids. It costs one cache miss per list change, so keep it short.
- The drift gate fires at most once per run, and only when the run changed the list. Keep the counter. An unbounded `continue: true` loops.
- The nudge is `display: false`. It goes to the model, not to the transcript.

## Code style

- Use TypeScript with ESM. Import a runtime file with the `.ts` extension.
- Send one entry per change. The tool contract is a patch, so a full-list call wastes tokens and can lose the list after a compaction.

```ts
// ✅ One changing entry.
await write-todos({ todos: [{ id: "todo-2", status: "completed" }] });

// ❌ The whole list for one status flip.
await write-todos({ todos: [/* five unchanged entries */] });
```

- Keep the rule text in `promptGuidelines`. Each guideline names `write-todos`, because the bullets sit flat in the prompt rules.
- Comment the why that the code cannot show, in one line.

## Boundaries

- ✅ **Always:** run `pnpm typecheck` and `pnpm test` before a commit. Add a test for a behavior change.
- ⚠️ **Ask first:** change the tool name `write-todos`, change the patch contract, or change the state storage.
- 🚫 **Never:** commit `node_modules/`, a `*.logs` file, or a session file. Keep the nudge budget out of the code path that answers the user.

## Git workflow

- Keep one logical change per commit.
- Use a one-line commit message that names the extension, such as `todowrite: add drift gate`.
- Run the verification commands before a commit.

## Formal model

`specs/PiTodoTree.tla` models the cache, the branch entries, `/tree` navigation, and the drift budget. TLC needs a JDK, which this repository does not install. Run it from the repository root:

```sh
java -XX:+UseParallelGC -cp /path/to/tla2tools.jar tlc2.TLC \
  -config extensions/todowrite/specs/PiTodoTree.cfg extensions/todowrite/specs/PiTodoTree.tla
```

- Keep `MaxNudges` in the config equal to `NUDGES_PER_RUN`.
- Add a case to `index.test.ts` for each violation the model finds.

## Structure

- `index.ts` registers the tool, the command, the status line, the widget, and the hooks.
- `resolve.ts` holds the pure logic: `resolveTodos`, `describeTodos`, `shouldNudge`, and the session-data sanitizer.
- `resolve.test.ts` and `index.test.ts` sit beside the code.
