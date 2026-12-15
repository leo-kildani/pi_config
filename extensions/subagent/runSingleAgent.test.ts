/**
 * Tests for the `runSingleAgent` setup path.
 *
 * `writePrompt` is injected, so the failing write throws before any process
 * starts. The anti-regression behaviour: the error used to escape the
 * `try/finally`, which rejected the parallel batch and dropped every result.
 */

import assert from "node:assert/strict";
import * as os from "node:os";
import { describe, it } from "node:test";
import { runSingleAgent } from "./index.ts";

const agent = {
	name: "explorer",
	description: "test agent",
	systemPrompt: "be useful",
	source: "user" as const,
	filePath: "/tmp/explorer.md",
};

describe("runSingleAgent setup failure", () => {
	it("returns a failed result instead of throwing", async () => {
		const result = await runSingleAgent(
			{},
			{ cwd: os.tmpdir(), available: [agent], agent },
			"explorer",
			"find it",
			1,
			undefined,
			undefined,
			(results) => ({
				mode: "chain",
				results,
				requestedSteps: 1,
				isError: results.some((entry) => entry.status === "failed"),
			}),
			() => {},
			{
				writePrompt: async () => {
					throw new Error("prompt write failed");
				},
			},
		);

		assert.equal(result.status, "failed");
		assert.match(result.errorMessage ?? "", /prompt write failed/);
		assert.equal(result.agent, "explorer");
		assert.equal(result.agentSource, "user");
		assert.equal(result.step, 1);
	});

	it("reports a failed result for an unknown agent", async () => {
		const result = await runSingleAgent(
			{},
			{ cwd: os.tmpdir(), available: [agent], agent: undefined },
			"missing",
			"find it",
			undefined,
			undefined,
			undefined,
			(results) => ({ mode: "single", results, requestedSteps: 0, isError: true }),
			() => {},
		);

		assert.equal(result.status, "failed");
		assert.match(result.errorMessage ?? "", /Unknown agent/);
	});
});
