/**
 * Tests for the write-todos extension wiring: tool results, the prompt anchor,
 * and the drift gate. The extension registers its tools and hooks on a fake
 * `pi` and runs against a fake context, so no session or TUI is needed.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import todowrite from "./index.ts";

type Handler = (event: any, ctx: ExtensionContext) => unknown;
type ToolDefinition = {
	name: string;
	execute: (
		toolCallId: string,
		params: any,
		signal: unknown,
		onUpdate: unknown,
		ctx: ExtensionContext,
	) => Promise<{ content: { text: string }[]; isError?: boolean }>;
};

function createExtension() {
	const handlers = new Map<string, Handler>();
	const sentMessages: { customType: string; content: string; display: boolean }[] = [];
	let tool: ToolDefinition | undefined;
	const pi = {
		registerTool: (definition: ToolDefinition) => {
			tool = definition;
		},
		registerCommand: () => {},
		on: (event: string, handler: Handler) => {
			handlers.set(event, handler);
		},
		sendMessage: (message: { customType: string; content: string; display: boolean }) => {
			sentMessages.push(message);
		},
	} as unknown as ExtensionAPI;

	todowrite(pi);
	assert.ok(tool);
	return { tool, handlers, sentMessages };
}

/** A context whose branch holds one stored tool result, the way a resumed session does. */
function createContext(todos?: unknown[]) {
	const branch =
		todos === undefined
			? []
			: [
					{
						type: "message",
						message: { role: "toolResult", toolName: "write-todos", details: { todos } },
					},
				];
	const ctx = {
		sessionManager: { getBranch: () => branch },
		ui: {
			theme: { fg: (_color: string, text: string) => text },
			setStatus: () => {},
			setWidget: () => {},
		},
	} as unknown as ExtensionContext;
	return { ctx, branch };
}

/** Extension with its state loaded from a stored tool result, as on resume. */
async function seed(todos: unknown[]) {
	const extension = createExtension();
	const { ctx } = createContext(todos);
	await extension.handlers.get("session_start")!({ type: "session_start" }, ctx);
	return { ...extension, ctx };
}

const twoTodos = [
	{ id: "todo-1", content: "one", status: "pending" },
	{ id: "todo-2", content: "two", status: "in_progress" },
];

describe("write-todos tool", () => {
	it("marks a rejected call as an error result", async () => {
		const { tool } = createExtension();
		const { ctx } = createContext();

		const result = await tool.execute(
			"call-1",
			{ todos: [{ id: "todo-1", content: "one" }, { id: "todo-1", content: "again" }] },
			undefined,
			undefined,
			ctx,
		);

		assert.equal(result.isError, true);
		assert.match(result.content[0].text, /Duplicate todo id/);
	});

	it("drops a todo that the call passes in remove", async () => {
		const { tool } = createExtension();
		const { ctx } = createContext();
		await tool.execute(
			"call-1",
			{ todos: [{ id: "todo-1", content: "one" }, { id: "todo-2", content: "two" }] },
			undefined,
			undefined,
			ctx,
		);

		const result = await tool.execute("call-2", { remove: ["todo-1"] }, undefined, undefined, ctx);

		assert.equal(result.isError, undefined);
		assert.match(result.content[0].text, /todo-2: two/);
		assert.doesNotMatch(result.content[0].text, /todo-1/);
	});
});

describe("drift gate", () => {
	/** Start a run, then mark the list as touched the way a real write-todos call does. */
	async function touchedRun() {
		const { handlers, ctx, tool } = await seed(twoTodos);
		await handlers.get("agent_start")!({ type: "agent_start" }, ctx);
		await tool.execute("call-1", { todos: [{ id: "todo-1", status: "in_progress" }] }, undefined, undefined, ctx);
		return { handlers, ctx, tool };
	}

	const answerEnded = () => ({ outcome: "completed", toolResults: [] as unknown[], entries: [] as unknown[] });

	it("claims the open work when the answer leaves it untouched", async () => {
		const { handlers, ctx } = await touchedRun();
		const event = answerEnded();

		const result = (await handlers.get("turn_end")!(event, ctx)) as {
			continue?: boolean;
			entries: { content: string }[];
		};

		assert.equal(result.continue, true);
		assert.equal(result.entries.length, 1);
		assert.match(result.entries[0].content, /todo-1/);
	});

	it("nudges only once in the same run", async () => {
		const { handlers, ctx } = await touchedRun();
		await handlers.get("turn_end")!(answerEnded(), ctx);

		const second = await handlers.get("turn_end")!(answerEnded(), ctx);

		assert.equal(second, undefined);
	});

	it("nudges again in a later run", async () => {
		const { handlers, ctx, tool } = await touchedRun();
		await handlers.get("turn_end")!(answerEnded(), ctx);

		await handlers.get("agent_start")!({ type: "agent_start" }, ctx);
		await tool.execute("call-2", { todos: [{ id: "todo-2" }] }, undefined, undefined, ctx);
		const later = (await handlers.get("turn_end")!(answerEnded(), ctx)) as { continue?: boolean };

		assert.equal(later?.continue, true);
	});

	it("stays quiet when the run never touched the list", async () => {
		const { handlers, ctx } = await seed(twoTodos);
		await handlers.get("agent_start")!({ type: "agent_start" }, ctx);

		const result = await handlers.get("turn_end")!(answerEnded(), ctx);

		assert.equal(result, undefined);
	});

	it("stays quiet when the run finished the list", async () => {
		const { handlers, ctx, tool } = await seed(twoTodos);
		await handlers.get("agent_start")!({ type: "agent_start" }, ctx);
		await tool.execute(
			"call-1",
			{ todos: [{ id: "todo-1", status: "completed" }, { id: "todo-2", status: "completed" }] },
			undefined,
			undefined,
			ctx,
		);

		const result = await handlers.get("turn_end")!(answerEnded(), ctx);

		assert.equal(result, undefined);
	});

	it("stays quiet on a turn that calls tools", async () => {
		const { handlers, ctx } = await touchedRun();

		const result = await handlers.get("turn_end")!({ ...answerEnded(), toolResults: [{}] }, ctx);

		assert.equal(result, undefined);
	});
});

describe("prompt anchor", () => {
	it("puts the live list in the todos prompt section", async () => {
		const { handlers, ctx } = await seed(twoTodos);
		const event = { systemPromptOptions: { sections: {} as Record<string, string> } };

		await handlers.get("before_agent_start")!(event, ctx);

		assert.equal(
			event.systemPromptOptions.sections.todos,
			"0/2 complete. In progress: todo-2 two. Pending: todo-1.",
		);
	});

	it("adds no section when the list has no open work", async () => {
		const { handlers, ctx } = await seed([
			{ id: "todo-1", content: "one", status: "completed" },
		]);
		const event = { systemPromptOptions: { sections: {} as Record<string, string> } };

		await handlers.get("before_agent_start")!(event, ctx);

		assert.deepEqual(event.systemPromptOptions.sections, {});
	});

	it("restates the list after a compaction drops the tool results", async () => {
		const { handlers, ctx, sentMessages } = await seed(twoTodos);

		await handlers.get("session_compact")!({ type: "session_compact", reason: "threshold" }, ctx);

		assert.equal(sentMessages.length, 1);
		assert.equal(sentMessages[0].display, false);
		assert.match(sentMessages[0].content, /In progress: todo-2 two\. Pending: todo-1\./);
	});

	it("sends nothing after a compaction when no work remains", async () => {
		const { handlers, ctx, sentMessages } = await seed([]);

		await handlers.get("session_compact")!({ type: "session_compact", reason: "threshold" }, ctx);

		assert.equal(sentMessages.length, 0);
	});
});
