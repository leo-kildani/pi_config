/**
 * Tests for the project-agent permission decision.
 *
 * The anti-regression case is `hasUI: false` with confirmation enabled: it used
 * to skip the prompt entirely and run repo-controlled agents.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gateProjectAgents, NO_UI_REFUSAL_REASON } from "./gate.ts";

describe("gateProjectAgents", () => {
	it("asks when a UI exists", () => {
		assert.deepEqual(
			gateProjectAgents({ scope: "project", confirmEnabled: true, hasUI: true, unapprovedCount: 2 }),
			{ kind: "ask" },
		);
	});

	it("refuses when confirmation is enabled but no UI exists", () => {
		const decision = gateProjectAgents({
			scope: "both",
			confirmEnabled: true,
			hasUI: false,
			unapprovedCount: 1,
		});
		assert.equal(decision.kind, "refuse");
		assert.equal(decision.kind === "refuse" ? decision.reason : "", NO_UI_REFUSAL_REASON);
	});

	it("does not run without asking when the opt-out is set", () => {
		assert.deepEqual(
			gateProjectAgents({ scope: "both", confirmEnabled: false, hasUI: false, unapprovedCount: 3 }),
			{ kind: "none" },
		);
	});

	it("does nothing when every project agent is already trusted", () => {
		assert.deepEqual(
			gateProjectAgents({ scope: "project", confirmEnabled: true, hasUI: true, unapprovedCount: 0 }),
			{ kind: "none" },
		);
	});

	it("does nothing for the user scope", () => {
		assert.deepEqual(
			gateProjectAgents({ scope: "user", confirmEnabled: true, hasUI: true, unapprovedCount: 0 }),
			{ kind: "none" },
		);
	});
});
