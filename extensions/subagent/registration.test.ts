/**
 * Tests for the subagent tool registration.
 *
 * Anti-regression: a model following pi's discovery flow (visible <tools> list,
 * then tool_search) could not find the subagent tool. The tool lands in the
 * visible list only through promptSnippet, and tool_search indexes only
 * codemode and deferred tools, so a direct tool must announce itself.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import registerExtension from "./index.ts";

interface CapturedTool {
	name: string;
	description: string;
	promptSnippet?: string;
	promptGuidelines?: string[];
	prepareLoadout?: () => { descriptions?: Record<string, string> };
}

function captureRegistration(): CapturedTool[] {
	const tools: CapturedTool[] = [];
	const pi = {
		on: () => () => {},
		registerTool: (definition: CapturedTool) => tools.push(definition),
		appendUsage: () => {},
	};
	registerExtension(pi as never);
	return tools;
}

describe("subagent tool registration", () => {
	it("registers exactly one tool named subagent", () => {
		const tools = captureRegistration();
		assert.equal(tools.length, 1);
		assert.equal(tools[0].name, "subagent");
	});

	it("has a promptSnippet so the tool appears in the visible tools list", () => {
		const [tool] = captureRegistration();
		assert.ok(tool.promptSnippet && tool.promptSnippet.length > 0, "promptSnippet must be set");
	});

	it("has a guideline that steers models away from tool_search", () => {
		const [tool] = captureRegistration();
		assert.ok(
			tool.promptGuidelines?.some((rule) => rule.includes("subagent") && rule.includes("tool_search")),
			"a guideline must name the subagent tool and address tool_search",
		);
	});

	it("rebuilds the roster description through prepareLoadout", () => {
		const [tool] = captureRegistration();
		const changes = tool.prepareLoadout?.();
		const description = changes?.descriptions?.subagent;
		assert.ok(description, "prepareLoadout must replace the subagent description");
		assert.match(description, /Available agents:|No agents installed\./);
	});
});
