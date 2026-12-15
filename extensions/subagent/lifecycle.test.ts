/**
 * Tests for the child lifecycle rules.
 *
 * The anti-regression cases are the ones TLC found reachable:
 *   - an `error` message followed by a clean message used to report `completed`;
 *   - an abort whose `kill()` returned false used to report `completed`;
 *   - a failed setup used to throw out of `runSingleAgent`.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	type ChildResult,
	classifyChildStatus,
	createChildResult,
	emptyUsage,
	recordStopState,
	setupFailureResult,
} from "./lifecycle.ts";

/** Apply a message stream to a result the way `processLine` does. */
function replay(result: { stopReason?: string; errorMessage?: string }, reasons: [string, string?][]) {
	for (const [stopReason, errorMessage] of reasons) recordStopState(result, { stopReason, errorMessage });
	return result;
}

describe("classifyChildStatus", () => {
	it("reports failed when the child errored and then sent a normal message", () => {
		const state = replay({}, [
			["error", "rate limited"],
			["end"],
		]);
		assert.equal(state.stopReason, "error");
		assert.equal(state.errorMessage, "rate limited");
		assert.equal(
			classifyChildStatus({ abortRequested: false, exitCode: 0, stopReason: state.stopReason }),
			"failed",
		);
	});

	it("reports aborted when the child was aborted and then sent a normal message", () => {
		const state = replay({}, [
			["aborted"],
			["end"],
		]);
		assert.equal(
			classifyChildStatus({ abortRequested: false, exitCode: 0, stopReason: state.stopReason }),
			"aborted",
		);
	});

	it("reports aborted when an abort was requested but kill() failed and the exit code is 0", () => {
		assert.equal(
			classifyChildStatus({ abortRequested: true, exitCode: 0, stopReason: "end" }),
			"aborted",
		);
	});

	it("reports failed for a non-zero exit code", () => {
		assert.equal(classifyChildStatus({ abortRequested: false, exitCode: 1 }), "failed");
	});

	it("reports failed for a spawn error", () => {
		assert.equal(classifyChildStatus({ abortRequested: false, spawnError: true, exitCode: null }), "failed");
	});

	it("reports failed for a termination signal", () => {
		assert.equal(
			classifyChildStatus({ abortRequested: false, exitCode: null, terminationSignal: "SIGKILL" }),
			"failed",
		);
	});

	it("reports completed for a clean exit", () => {
		assert.equal(classifyChildStatus({ abortRequested: false, exitCode: 0, stopReason: "end" }), "completed");
	});
});

describe("recordStopState", () => {
	it("keeps the first error message when a later error arrives", () => {
		const state = replay({}, [
			["error", "first"],
			["error", "second"],
		]);
		assert.equal(state.stopReason, "error");
		assert.equal(state.errorMessage, "first");
	});

	it("does not clear the error message on a later normal message", () => {
		const state = replay({ errorMessage: "boom" }, [["end"]]);
		assert.equal(state.errorMessage, "boom");
	});

	it("lets a terminal reason replace a non-terminal one", () => {
		const state = replay({}, [
			["end"],
			["error", "late"],
		]);
		assert.equal(state.stopReason, "error");
		assert.equal(state.errorMessage, "late");
	});

	it("ignores a message without a stop reason", () => {
		const state = replay({}, [[undefined as unknown as string]]);
		assert.equal(state.stopReason, undefined);
	});
});

describe("createChildResult", () => {
	it("fills the defaults", () => {
		const result: ChildResult = createChildResult({ agent: "explorer", task: "find it", status: "pending" });
		assert.equal(result.agentSource, "unknown");
		assert.equal(result.exitCode, null);
		assert.deepEqual(result.usage, emptyUsage());
		assert.equal(result.step, undefined);
		assert.equal(result.errorMessage, undefined);
	});

	it("keeps the given source, step, and model", () => {
		const result = createChildResult({
			agent: "builder",
			agentSource: "project",
			task: "edit",
			status: "running",
			step: 2,
			model: "acme/model",
		});
		assert.equal(result.agentSource, "project");
		assert.equal(result.step, 2);
		assert.equal(result.model, "acme/model");
	});
});

describe("setupFailureResult", () => {
	it("maps an Error to a failed result with the message", () => {
		const result = setupFailureResult("explorer", "find it", 3, new Error("ENOSPC"), "user");
		assert.equal(result.status, "failed");
		assert.equal(result.agentSource, "user");
		assert.equal(result.step, 3);
		assert.match(result.errorMessage ?? "", /ENOSPC/);
	});

	it("maps a non-Error value", () => {
		const result = setupFailureResult("explorer", "find it", undefined, "plain string");
		assert.match(result.errorMessage ?? "", /plain string/);
	});
});

