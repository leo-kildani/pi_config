/**
 * Tests for the `runSingleAgent` setup path.
 *
 * `writePrompt` is injected, so the failing write throws before any process
 * starts. The anti-regression behaviour: the error used to escape the
 * `try/finally`, which rejected the parallel batch and dropped every result.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { discoverAgents } from "./agents.ts";
import { runSingleAgent } from "./index.ts";

const agent = {
	name: "explorer",
	description: "test agent",
	systemPrompt: "be useful",
	source: "user" as const,
	filePath: "/tmp/explorer.md",
};

describe("runSingleAgent model configuration", () => {
	it("passes frontmatter thinking with an agent model override", async () => {
		const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "pi-subagent-thinking-"));
		const originalArgv1 = process.argv[1];
		const originalPath = process.env.PATH;
		const originalCapturePath = process.env.PI_SUBAGENT_TEST_ARGS;
		try {
			const agentsDir = path.join(tmpDir, ".pi", "agents");
			const binDir = path.join(tmpDir, "bin");
			await fs.promises.mkdir(agentsDir, { recursive: true });
			await fs.promises.mkdir(binDir);
			await fs.promises.writeFile(
				path.join(agentsDir, "thinker.md"),
				"---\nname: thinker\ndescription: test agent\nmodel: acme/model\nthinking: high\n---\nbe useful\n",
			);
			const capturePath = path.join(tmpDir, "args.json");
			const fakePi = path.join(binDir, "pi");
			await fs.promises.writeFile(
				fakePi,
				'#!/usr/bin/env node\nconst fs = require("node:fs");\nfs.writeFileSync(process.env.PI_SUBAGENT_TEST_ARGS, JSON.stringify(process.argv.slice(2)));\n',
				{ mode: 0o755 },
			);
			process.argv[1] = path.join(tmpDir, "missing-pi-entry.js");
			process.env.PATH = `${binDir}:${originalPath ?? ""}`;
			process.env.PI_SUBAGENT_TEST_ARGS = capturePath;

			const discovered = discoverAgents(tmpDir, "project").agents[0];
			assert.ok(discovered);
			const result = await runSingleAgent(
				{ model: "parent/model", thinkingLevel: "low" },
				{ cwd: tmpDir, available: [discovered], agent: discovered },
				"thinker",
				"find it",
				undefined,
				undefined,
				undefined,
				(results) => ({ mode: "single", results, requestedSteps: 0, isError: false }),
				() => {},
			);

			assert.equal(result.status, "completed");
			const args = JSON.parse(await fs.promises.readFile(capturePath, "utf8"));
			assert.deepEqual(args.slice(0, 8), [
				"--mode",
				"json",
				"-p",
				"--no-session",
				"--model",
				"acme/model",
				"--thinking",
				"high",
			]);
		} finally {
			process.argv[1] = originalArgv1;
			if (originalPath === undefined) delete process.env.PATH;
			else process.env.PATH = originalPath;
			if (originalCapturePath === undefined) delete process.env.PI_SUBAGENT_TEST_ARGS;
			else process.env.PI_SUBAGENT_TEST_ARGS = originalCapturePath;
			await fs.promises.rm(tmpDir, { recursive: true, force: true });
		}
	});
});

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
