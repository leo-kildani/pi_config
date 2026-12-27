/**
 * Tests for the model-facing agent roster embedded in the tool description.
 *
 * The roster is what lets a calling model spawn an agent in one call, without
 * first listing and reading agent files to discover what exists.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatAgentRoster, type AgentConfig } from "./agents.ts";

const base = { systemPrompt: "", filePath: "/tmp/agent.md" };

describe("formatAgentRoster", () => {
	it("lists each agent with name, source, and description", () => {
		const agents: AgentConfig[] = [
			{ ...base, name: "explorer", description: "explores", source: "user" },
			{ ...base, name: "builder", description: "builds", source: "project" },
		];
		const roster = formatAgentRoster(agents);
		assert.match(roster, /- explorer \[user\]: explores/);
		assert.match(roster, /- builder \[project\]: builds/);
	});

	it("tells the model which agents need agentScope both", () => {
		const roster = formatAgentRoster([{ ...base, name: "builder", description: "builds", source: "project" }]);
		assert.match(roster, /Agents marked \[project\] need agentScope: "both"/);
	});

	it("describes the agent file format and directories", () => {
		const roster = formatAgentRoster([{ ...base, name: "explorer", description: "explores", source: "user" }]);
		assert.match(roster, /frontmatter name, description, tools, model, thinking/);
		assert.match(roster, /agents \(user\) or .*agents \(project\)/);
	});

	it("says where to add agents when none exist", () => {
		assert.match(formatAgentRoster([]), /No agents installed\./);
	});
});
