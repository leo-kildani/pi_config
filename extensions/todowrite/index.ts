/**
 * todowrite extension
 *
 * A single patch-style todo tool for live plan execution tracking.
 *
 * The whole list is the state. A call sends only the entries that change, plus
 * optional `remove` and `clear` fields, so one status flip is one short entry.
 *
 * State lives in tool-result details, so forking and branching keep the todo
 * list correct for each point in history. No files are written.
 *
 * The list is anchored in the prompt, restated after compaction, and guarded by
 * one drift nudge per run when an answer walks away from open work.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type, type Static } from "typebox";
import {
	TODO_STATUSES,
	type Todo,
	type TodoStatus,
	completedCount,
	describeTodos,
	hasOpenWork,
	resolveTodos,
	sanitizeTodos,
	shouldNudge,
} from "./resolve.ts";

interface TodoDetails {
	todos: Todo[];
}

// Status markers used in the transcript text, the /todos command, and the widget.
const STATUS_CHAR: Record<TodoStatus, string> = {
	pending: " ",
	in_progress: "~",
	completed: "x",
	cancelled: "-",
};

// Widget row colors per status, chosen so the block stands apart from the context above.
const STATUS_COLOR = {
	pending: "muted",
	in_progress: "accent",
	completed: "success",
	cancelled: "dim",
} as const;

const TodoParams = Type.Object({
	todos: Type.Optional(
		Type.Array(
			Type.Object({
				id: Type.String({ description: "Stable todo id. Example: todo-1" }),
				content: Type.Optional(
					Type.String({
						description:
							"Todo text. Required for a new id. For an existing id, omit to keep the current text.",
					}),
				),
				status: Type.Optional(Type.Unsafe<TodoStatus>(StringEnum(TODO_STATUSES))),
			}),
		),
	),
	remove: Type.Optional(
		Type.Array(Type.String(), { description: "Ids to drop from the list. Example: [\"todo-1\"]" }),
	),
	clear: Type.Optional(Type.Boolean({ description: "Start from an empty list before applying todos." })),
});

const TodoOutput = Type.Object({
	todos: Type.Array(
		Type.Object({
			id: Type.String(),
			content: Type.String(),
			status: Type.Unsafe<TodoStatus>(StringEnum(TODO_STATUSES)),
		}),
	),
});

function rowText(t: Todo): string {
	return `[${STATUS_CHAR[t.status]}] ${t.id}: ${t.content}`;
}

function formatList(list: Todo[]): string {
	if (list.length === 0) return "No todos.";
	const completed = completedCount(list);
	return `${completed}/${list.length} complete\n${list.map(rowText).join("\n")}`;
}

export default function (pi: ExtensionAPI): void {
	let todos: Todo[] = [];
	// Whether the todo list widget is currently shown.
	let widgetVisible = false;
	// Per-run drift-gate state. A run may nudge once, and only when it changed the list.
	let touchedThisRun = false;
	let nudgesLeft = 1;
	const NUDGES_PER_RUN = 1;

	/** Rebuild in-memory state from the session branch. Scans tool results for
	 * this tool and applies the last one found, so the list matches the current
	 * point in history.
	 */
	function reconstructState(ctx: ExtensionContext): void {
		todos = [];
		for (const entry of ctx.sessionManager.getBranch()) {
			if (entry.type !== "message") continue;
			const msg = entry.message;
			if (msg.role !== "toolResult" || msg.toolName !== "write-todos") continue;
			// Session details are external input; validate before trusting them.
			const details = msg.details as TodoDetails | undefined;
			const clean = sanitizeTodos(details?.todos);
			if (clean) {
				todos = clean;
			}
		}
	}

	function updateUI(ctx: ExtensionContext): void {
		const hasWork = hasOpenWork(todos);
		if (!hasWork) {
			ctx.ui.setStatus("todowrite", undefined);
			return;
		}

		const completed = completedCount(todos);
		ctx.ui.setStatus("todowrite", ctx.ui.theme.fg("accent", `Todos: ${completed}/${todos.length}`));
	}

	/** Widget lines, colored by status so the block stands apart from the context above the editor. */
	function widgetLines(ctx: ExtensionContext): string[] {
		const theme = ctx.ui.theme;
		if (todos.length === 0) return [theme.fg("accent", "No todos.")];
		const completed = completedCount(todos);
		const header = theme.fg("accent", `Todos: ${completed}/${todos.length} complete`);
		const rows = todos.map((t) => theme.fg(STATUS_COLOR[t.status], rowText(t)));
		return [header, ...rows];
	}

	/** Refresh the widget in place; hidden widgets stay hidden. */
	function syncWidget(ctx: ExtensionContext): void {
		if (!widgetVisible) return;
		ctx.ui.setWidget("todowrite", widgetLines(ctx));
	}

	pi.registerTool({
		name: "write-todos",
		label: "write-todos",
		description:
			"Create, update, or drop todos in the session's single todo list. " +
			"Each entry has id, content, and status. Statuses: pending, in_progress, completed, cancelled. " +
			"Every call returns the full current list.",
		promptSnippet: "Track multi-step work in the session todo list",
		promptGuidelines: [
			"Use write-todos to track multi-step work. Keep one todo in_progress while you work on it.",
			"Call write-todos in the same turn that finishes a step. Do not save status updates for the end.",
			"Send only the entries that change. write-todos keeps the todos you do not mention.",
			"Pass remove to drop finished todos, or clear to start a new list.",
		],
		parameters: TodoParams,
		outputSchema: TodoOutput,
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: true,
			openWorldHint: false,
		},

		async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
			// Patch semantics: resolve the change set against the old list, then swap.
			const result = resolveTodos(todos, params);
			if (!result.ok) {
				const structured: Static<typeof TodoOutput> = { todos };
				return {
					content: [{ type: "text", text: `Error: ${result.error}` }],
					details: { todos },
					structuredContent: structured,
					isError: true,
				};
			}
			todos = result.todos;
			touchedThisRun = true;

			const structured: Static<typeof TodoOutput> = { todos };
			return {
				content: [{ type: "text", text: formatList(todos) }],
				details: { todos },
				structuredContent: structured,
			};
		},
	});

	pi.registerCommand("todos", {
		description: "Toggle the todo list widget (show or hide)",
		handler: async (_args, ctx) => {
			widgetVisible = !widgetVisible;
			ctx.ui.setWidget("todowrite", widgetVisible ? widgetLines(ctx) : undefined);
		},
	});

	// Keep the status live: the execute handler mutated `todos` in place, so
	// re-render from memory after each write-todos call.
	pi.on("tool_execution_end", async (event, ctx) => {
		if (event.toolName !== "write-todos") return;
		updateUI(ctx);
		syncWidget(ctx);
	});

	// A run starts with a fresh nudge budget.
	pi.on("agent_start", async () => {
		touchedThisRun = false;
		nudgesLeft = NUDGES_PER_RUN;
	});

	// Catch the answer that walks away from open work. The budget bounds the
	// loop, because the nudged answer can end the same way.
	pi.on("turn_end", async (event) => {
		const nudge = shouldNudge({
			outcome: event.outcome,
			toolResults: event.toolResults.length,
			touched: touchedThisRun,
			nudgesLeft,
			todos,
		});
		if (!nudge) return;
		nudgesLeft -= 1;
		return {
			entries: [
				...event.entries,
				{
					type: "custom_message" as const,
					customType: "todowrite-drift",
					content: `The todo list still has open work: ${describeTodos(todos)} Update write-todos before you finish.`,
					display: false,
				},
			],
			continue: true,
		};
	});

	// Anchor the live list in the prompt. A patch call needs the ids, and this
	// keeps them in view after the tool result scrolls out of the window.
	pi.on("before_agent_start", async (event) => {
		const summary = describeTodos(todos);
		if (summary) event.systemPromptOptions.sections.todos = summary;
	});

	// Compaction summarizes old tool results, so the list can vanish from context
	// while the extension still holds it. Restate it once.
	pi.on("session_compact", async () => {
		const summary = describeTodos(todos);
		if (!summary) return;
		pi.sendMessage({ customType: "todowrite", content: `Todo list: ${summary}`, display: false });
	});

	// Rebuild state from the session branch on load, switch, and tree navigate,
	// so the status, widget, and /todos match the current point in history.
	const refreshFromSession = async (_event: unknown, ctx: ExtensionContext): Promise<void> => {
		reconstructState(ctx);
		updateUI(ctx);
		syncWidget(ctx);
	};
	pi.on("session_start", refreshFromSession);
	pi.on("session_tree", refreshFromSession);

	// An aborted run can drop the tool result of a write whose patch the cache
	// already applied, which leaves memory ahead of the branch. agent_settled
	// fires after every run, aborted or not, so the rebuild repairs it.
	pi.on("agent_settled", refreshFromSession);
}