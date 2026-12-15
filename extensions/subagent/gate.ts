/**
 * Project-agent permission decision for the subagent tool.
 *
 * Pure: no spawn, no fs, no TUI. `index.ts` used to wrap the whole confirmation
 * block in `ctx.hasUI`, so a session without a UI ran repo-controlled agents
 * without asking. The decision is now explicit and testable.
 */

import type { AgentScope } from "./agents.ts";

export type GateDecision =
	| { kind: "none" }
	| { kind: "ask" }
	| { kind: "refuse"; reason: string };

export interface GateInput {
	scope: AgentScope;
	/** The `confirmProjectAgents` parameter. */
	confirmEnabled: boolean;
	hasUI: boolean;
	/** Project agents that are not already trusted for this session. */
	unapprovedCount: number;
}

export const NO_UI_REFUSAL_REASON =
	'this session has no UI, so project-local agents cannot be approved. Retry with agentScope: "user", or pass confirmProjectAgents: false to accept repo-controlled agents.';

/**
 * Decide what to do before a project-local agent runs.
 *
 * - `none` — no project agent needs approval, or the caller opted out.
 * - `ask` — a UI exists, so prompt.
 * - `refuse` — a prompt is required but impossible. The caller must not run.
 */
export function gateProjectAgents(input: GateInput): GateDecision {
	const includesProject = input.scope === "project" || input.scope === "both";
	if (!includesProject) return { kind: "none" };
	if (input.unapprovedCount <= 0) return { kind: "none" };
	if (!input.confirmEnabled) return { kind: "none" };
	if (!input.hasUI) return { kind: "refuse", reason: NO_UI_REFUSAL_REASON };
	return { kind: "ask" };
}
