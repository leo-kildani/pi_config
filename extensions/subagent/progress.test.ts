/**
 * Tests for the chain progress math.
 *
 * The anti-regression case is the four-step chain stopped at step two: it used
 * to render `1/2` because the total came from the executed results.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chainProgress } from "./progress.ts";

describe("chainProgress", () => {
	it("counts the requested steps, not the executed ones", () => {
		const progress = chainProgress(["completed"], 4);
		assert.equal(progress.label, "1/4 steps");
		assert.equal(progress.completed, 1);
		assert.equal(progress.executed, 1);
		assert.equal(progress.requested, 4);
		assert.equal(progress.icon, "cross");
		assert.equal(progress.done, true);
	});

	it("shows a check only when every requested step completed", () => {
		const progress = chainProgress(["completed", "completed"], 2);
		assert.equal(progress.label, "2/2 steps");
		assert.equal(progress.icon, "check");
		assert.equal(progress.done, true);
	});

	it("shows the active icon while a step runs, even after earlier passes", () => {
		const progress = chainProgress(["completed", "running"], 2);
		assert.equal(progress.icon, "active");
		assert.equal(progress.done, false);
	});

	it("shows the active icon while a step is still pending", () => {
		const progress = chainProgress(["completed", "pending"], 3);
		assert.equal(progress.label, "1/3 steps");
		assert.equal(progress.icon, "active");
	});

	it("never reports a total below the executed count", () => {
		const progress = chainProgress(["completed", "failed"], 0);
		assert.equal(progress.label, "1/2 steps");
		assert.equal(progress.requested, 2);
	});

	it("treats an aborted step as a cross, not a check", () => {
		const progress = chainProgress(["completed", "aborted"], 4);
		assert.equal(progress.label, "1/4 steps");
		assert.equal(progress.icon, "cross");
	});
});
