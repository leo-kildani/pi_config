/**
 * Pure todo-list logic for the write-todos tool.
 *
 * No external imports and no IO, so the module is safe to unit-test in
 * isolation. All mutable state lives in index.ts; this module only transforms
 * input into output.
 */

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled";

export const TODO_STATUSES: readonly TodoStatus[] = ["pending", "in_progress", "completed", "cancelled"];

export interface Todo {
	id: string;
	content: string;
	status: TodoStatus;
}

/** One entry as passed to the tool. Omitted content/status means keep for existing ids. */
export interface TodoEntry {
	id: string;
	content?: string;
	status?: TodoStatus;
}

/** One change set. Unmentioned todos are kept, so a call can flip one status. */
export interface TodoChanges {
	todos?: TodoEntry[];
	remove?: string[];
	clear?: boolean;
}

export function isTodoStatus(v: unknown): v is TodoStatus {
	return v === "pending" || v === "in_progress" || v === "completed" || v === "cancelled";
}

export function completedCount(list: Todo[]): number {
	return list.filter((t) => t.status === "completed").length;
}

/** Whether the list still holds work. */
export function hasOpenWork(list: Todo[]): boolean {
	return list.some((t) => t.status === "pending" || t.status === "in_progress");
}

/**
 * One compact line of list state, for the prompt anchor and the compaction note.
 * The pending ids are the part that survives compaction; the cap keeps the line short.
 */
export function describeTodos(list: Todo[], maxIds = 6): string | undefined {
	if (!hasOpenWork(list)) return undefined;
	const parts = [`${completedCount(list)}/${list.length} complete.`];
	const doing = list.find((t) => t.status === "in_progress");
	if (doing) parts.push(`In progress: ${doing.id} ${doing.content}.`);
	const pending = list.filter((t) => t.status === "pending");
	if (pending.length > 0) {
		const shown = pending.slice(0, maxIds).map((t) => t.id);
		const rest = pending.length - shown.length;
		parts.push(`Pending: ${shown.join(", ")}${rest > 0 ? ` (+${rest} more)` : ""}.`);
	}
	return parts.join(" ");
}

/** Ids that appear more than once in one call, in first-seen order. */
export function findDuplicateIds(entries: TodoEntry[]): string[] {
	const seen = new Set<string>();
	const dupes: string[] = [];
	for (const entry of entries) {
		if (seen.has(entry.id) && !dupes.includes(entry.id)) {
			dupes.push(entry.id);
		}
		seen.add(entry.id);
	}
	return dupes;
}

export type ResolveResult = { ok: true; todos: Todo[] } | { ok: false; error: string };

/**
 * Apply a change set to the old list.
 *
 * - Unmentioned ids are kept.
 * - Existing id: keeps current content and status when omitted. An explicitly
 *   blank content counts as omitted.
 * - New id: needs non-blank content; status defaults to pending.
 * - `remove` drops ids and wins over `todos`. An unknown id is an error.
 * - `clear` starts from an empty list.
 * - Duplicate ids in one call: whole call rejected, state unchanged.
 */
export function resolveTodos(oldTodos: Todo[], changes: TodoChanges): ResolveResult {
	const entries = changes.todos ?? [];
	const dupes = findDuplicateIds(entries);
	if (dupes.length > 0) {
		return {
			ok: false,
			error:
				`Duplicate todo id${dupes.length > 1 ? "s" : ""} in one call: ${dupes.join(", ")}. ` +
				"Each id may appear only once.",
		};
	}

	const next: Todo[] = (changes.clear ? [] : oldTodos).map((t) => ({ ...t }));
	for (const entry of entries) {
		const existing = next.find((t) => t.id === entry.id);
		if (existing) {
			if (entry.content?.trim()) existing.content = entry.content;
			if (entry.status) existing.status = entry.status;
			continue;
		}
		if (!entry.content?.trim()) {
			return { ok: false, error: `Todo ${entry.id} is new; content is required.` };
		}
		next.push({
			id: entry.id,
			content: entry.content,
			status: entry.status ?? "pending",
		});
	}

	const remove = new Set(changes.remove ?? []);
	const unknown = [...remove].filter((id) => !next.some((t) => t.id === id));
	if (unknown.length > 0) {
		return { ok: false, error: `Cannot remove unknown todo id(s): ${unknown.join(", ")}.` };
	}
	return { ok: true, todos: next.filter((t) => !remove.has(t.id)) };
}

/** What the drift gate needs to know about one finished turn. */
export interface DriftGate {
	outcome: "completed" | "aborted" | "error";
	/** Tool results in this turn. Zero means the turn was a text answer. */
	toolResults: number;
	/** Whether the run changed the list. A stale list never nags. */
	touched: boolean;
	nudgesLeft: number;
	todos: Todo[];
}

/**
 * True when the model has just answered the user while the list still has work.
 * The nudge budget bounds the loop: the nudged answer can qualify again.
 */
export function shouldNudge(gate: DriftGate): boolean {
	return (
		gate.outcome === "completed" &&
		gate.toolResults === 0 &&
		gate.touched &&
		gate.nudgesLeft > 0 &&
		hasOpenWork(gate.todos)
	);
}

/**
 * Validate an untrusted todos value. Tool-result details come from the session
 * file, which is external input. Returns a clean list, or undefined when the
 * value is not an array. Entries without valid id, content, and status are
 * skipped.
 */
export function sanitizeTodos(value: unknown): Todo[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const clean: Todo[] = [];
	for (const item of value) {
		if (typeof item !== "object" || item === null) continue;
		const record = item as Record<string, unknown>;
		if (typeof record.id !== "string" || typeof record.content !== "string") continue;
		if (!isTodoStatus(record.status)) continue;
		clean.push({ id: record.id, content: record.content, status: record.status });
	}
	return clean;
}