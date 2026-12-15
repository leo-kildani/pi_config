/**
 * Tests for the usage record that the subagent reports with `pi.appendUsage()`.
 * The helper is pure, so no child process and no session are needed.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Usage } from "@earendil-works/pi-ai";
import { usageRecord } from "./usage.ts";

const usage: Usage = {
	input: 10,
	output: 20,
	cacheRead: 1,
	cacheWrite: 2,
	totalTokens: 33,
	cost: { input: 0.01, output: 0.02, cacheRead: 0.001, cacheWrite: 0.002, total: 0.033 },
};

describe("usageRecord", () => {
	it("maps a child assistant message to a subagent usage record", () => {
		assert.deepEqual(usageRecord({ provider: "anthropic", model: "claude-x", usage }, "explorer"), {
			kind: "subagent",
			provider: "anthropic",
			model: "claude-x",
			usage,
			note: "explorer",
		});
	});

	it("omits an absent note", () => {
		const record = usageRecord({ provider: "anthropic", model: "claude-x", usage });
		assert.equal(record?.note, undefined);
		assert.equal(record?.kind, "subagent");
	});

	it("returns undefined without usage", () => {
		assert.equal(usageRecord({ provider: "anthropic", model: "claude-x" }), undefined);
	});

	it("returns undefined without a provider", () => {
		assert.equal(usageRecord({ model: "claude-x", usage }), undefined);
	});
});
