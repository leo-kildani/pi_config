import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLineRange } from "./index.ts";

test("formatLineRange formats a read range like the built-in tool", () => {
	assert.equal(formatLineRange(undefined, undefined), "");
	assert.equal(formatLineRange(10, undefined), ":10");
	assert.equal(formatLineRange(10, 5), ":10-14");
	assert.equal(formatLineRange(undefined, 5), ":1-5");
});

test("formatLineRange drops values that are not numbers", () => {
	assert.equal(formatLineRange("x", 5), "");
});
