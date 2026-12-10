/**
 * Unit tests for resolve.ts, the pure todo-list logic of the write-todos tool.
 * Runs with the Node built-in test runner, no dependencies:
 *   node --experimental-strip-types --test resolve.test.ts
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
	describeTodos,
	findDuplicateIds,
	resolveTodos,
	sanitizeTodos,
	shouldNudge,
	type Todo,
} from "./resolve.ts";

const old: Todo[] = [
	{ id: "todo-1", content: "first", status: "pending" },
	{ id: "todo-2", content: "second", status: "in_progress" },
];

describe("resolveTodos", () => {
	it("keeps the todos that the call does not mention", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-2", status: "completed" }] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos, [
				{ id: "todo-1", content: "first", status: "pending" },
				{ id: "todo-2", content: "second", status: "completed" },
			]);
		}
	});

	it("makes no change when the call passes nothing", () => {
		const res = resolveTodos(old, {});
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos, old);
		}
	});

	it("appends a new todo after the existing ones", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-3", content: "third" }] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(
				res.todos.map((t) => t.id),
				["todo-1", "todo-2", "todo-3"],
			);
		}
	});

	it("keeps omitted content and status on existing ids", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-1" }] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos[0], { id: "todo-1", content: "first", status: "pending" });
		}
	});

	it("updates only the fields that are given", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-2", status: "completed" }] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos[1], { id: "todo-2", content: "second", status: "completed" });
		}
	});

	it("treats blank content on an existing id as omitted", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-2", content: "   " }] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos[1], { id: "todo-2", content: "second", status: "in_progress" });
		}
	});

	it("rejects a new id without content", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-9" }] });
		assert.equal(res.ok, false);
		if (!res.ok) {
			assert.match(res.error, /todo-9/);
			assert.match(res.error, /content is required/);
		}
	});

	it("rejects a new id with blank content", () => {
		const res = resolveTodos(old, { todos: [{ id: "todo-9", content: "  " }] });
		assert.equal(res.ok, false);
	});

	it("rejects duplicate ids in one call", () => {
		const res = resolveTodos(old, {
			todos: [
				{ id: "todo-1", status: "completed" },
				{ id: "todo-1", status: "pending" },
			],
		});
		assert.equal(res.ok, false);
		if (!res.ok) {
			assert.match(res.error, /todo-1/);
		}
	});

	it("reports all duplicate ids, not just the first", () => {
		const res = resolveTodos(old, {
			todos: [{ id: "todo-1" }, { id: "todo-2" }, { id: "todo-1" }, { id: "todo-2" }],
		});
		assert.equal(res.ok, false);
		if (!res.ok) {
			assert.match(res.error, /todo-1/);
			assert.match(res.error, /todo-2/);
		}
	});

	it("defaults new ids to pending", () => {
		const res = resolveTodos(old, {
			todos: [
				{ id: "todo-1" },
				{ id: "todo-3", content: "third", status: "cancelled" },
			],
		});
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos[2], { id: "todo-3", content: "third", status: "cancelled" });
		}
	});

	it("drops the ids in remove", () => {
		const res = resolveTodos(old, { remove: ["todo-1"] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos, [{ id: "todo-2", content: "second", status: "in_progress" }]);
		}
	});

	it("drops a removed id that also appears in todos", () => {
		const res = resolveTodos(old, {
			todos: [{ id: "todo-1", status: "completed" }],
			remove: ["todo-1"],
		});
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(
				res.todos.map((t) => t.id),
				["todo-2"],
			);
		}
	});

	it("rejects an unknown id in remove", () => {
		const res = resolveTodos(old, { remove: ["todo-9"] });
		assert.equal(res.ok, false);
		if (!res.ok) {
			assert.match(res.error, /todo-9/);
		}
	});

	it("empties the list on clear", () => {
		const res = resolveTodos(old, { clear: true });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos, []);
		}
	});

	it("starts a new list from clear plus todos", () => {
		const res = resolveTodos(old, { clear: true, todos: [{ id: "todo-3", content: "third" }] });
		assert.equal(res.ok, true);
		if (res.ok) {
			assert.deepEqual(res.todos, [{ id: "todo-3", content: "third", status: "pending" }]);
		}
	});
});

describe("describeTodos", () => {
	it("returns undefined when no work remains", () => {
		assert.equal(describeTodos([]), undefined);
		assert.equal(describeTodos([{ id: "todo-1", content: "one", status: "completed" }]), undefined);
		assert.equal(describeTodos([{ id: "todo-1", content: "one", status: "cancelled" }]), undefined);
	});

	it("names the in-progress todo and the pending ids", () => {
		assert.equal(describeTodos(old), "0/2 complete. In progress: todo-2 second. Pending: todo-1.");
	});

	it("counts the completed todos in the header", () => {
		const list: Todo[] = [
			{ id: "todo-1", content: "one", status: "completed" },
			{ id: "todo-2", content: "two", status: "completed" },
			{ id: "todo-3", content: "three", status: "pending" },
		];
		assert.equal(describeTodos(list), "2/3 complete. Pending: todo-3.");
	});

	it("skips the in-progress part when no todo is in progress", () => {
		const list: Todo[] = [
			{ id: "todo-1", content: "first", status: "pending" },
			{ id: "todo-3", content: "third", status: "pending" },
		];
		assert.equal(describeTodos(list), "0/2 complete. Pending: todo-1, todo-3.");
	});

	it("caps the listed pending ids", () => {
		const list: Todo[] = Array.from({ length: 8 }, (_, i) => ({
			id: `todo-${i + 1}`,
			content: "step",
			status: "pending" as const,
		}));
		assert.equal(
			describeTodos(list),
			"0/8 complete. Pending: todo-1, todo-2, todo-3, todo-4, todo-5, todo-6 (+2 more).",
		);
	});
});

describe("shouldNudge", () => {
	const pending: Todo[] = [{ id: "todo-1", content: "one", status: "pending" }];
	const fire = {
		outcome: "completed" as const,
		toolResults: 0,
		touched: true,
		nudgesLeft: 1,
		todos: pending,
	};

	it("fires when a final answer leaves open work after a touched list", () => {
		assert.equal(shouldNudge(fire), true);
	});

	it("stays quiet when the run was not completed", () => {
		assert.equal(shouldNudge({ ...fire, outcome: "aborted" }), false);
		assert.equal(shouldNudge({ ...fire, outcome: "error" }), false);
	});

	it("stays quiet during a turn that called tools", () => {
		assert.equal(shouldNudge({ ...fire, toolResults: 1 }), false);
	});

	it("stays quiet when the run did not touch the list", () => {
		assert.equal(shouldNudge({ ...fire, touched: false }), false);
	});

	it("stays quiet when the nudge budget is spent", () => {
		assert.equal(shouldNudge({ ...fire, nudgesLeft: 0 }), false);
	});

	it("stays quiet when no work remains", () => {
		assert.equal(shouldNudge({ ...fire, todos: [] }), false);
		assert.equal(
			shouldNudge({ ...fire, todos: [{ id: "todo-1", content: "one", status: "completed" }] }),
			false,
		);
	});
});

describe("findDuplicateIds", () => {
	it("finds ids used twice or more, in first-seen order", () => {
		assert.deepEqual(findDuplicateIds([{ id: "a" }, { id: "b" }, { id: "a" }, { id: "c" }, { id: "b" }]), ["a", "b"]);
	});

	it("returns an empty array when all ids are unique", () => {
		assert.deepEqual(findDuplicateIds([{ id: "a" }, { id: "b" }, { id: "c" }]), []);
	});
});

describe("sanitizeTodos", () => {
	it("passes valid todos through", () => {
		assert.deepEqual(sanitizeTodos([{ id: "a", content: "x", status: "pending" }]), [
			{ id: "a", content: "x", status: "pending" },
		]);
	});

	it("returns undefined for non-arrays", () => {
		assert.equal(sanitizeTodos(undefined), undefined);
		assert.equal(sanitizeTodos({ todos: [] }), undefined);
		assert.equal(sanitizeTodos("nope"), undefined);
	});

	it("skips entries with missing or invalid fields", () => {
		const cleaned = sanitizeTodos([
			{ id: "a", content: "x", status: "pending" },
			{ id: "b", content: "x", status: "bogus" },
			{ id: "c", status: "pending" },
			null,
			"text",
			{ id: "d", content: "x", status: "completed" },
		]);
		assert.deepEqual(cleaned, [
			{ id: "a", content: "x", status: "pending" },
			{ id: "d", content: "x", status: "completed" },
		]);
	});

	it("returns an empty array for an empty array", () => {
		assert.deepEqual(sanitizeTodos([]), []);
	});
});