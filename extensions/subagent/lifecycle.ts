/**
 * Child lifecycle for the subagent tool.
 *
 * Pure: no spawn, no fs, no TUI. `index.ts` owns the process and the rendering.
 * This module owns the status rules, so a test can exercise them without a
 * child process.
 */

export type ChildStatus = "pending" | "running" | "completed" | "failed" | "aborted";

export interface ChildUsage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	cost: number;
	contextTokens: number;
	turns: number;
}

export interface ChildResult {
	agent: string;
	agentSource: "user" | "project" | "unknown";
	task: string;
	status: ChildStatus;
	exitCode: number | null;
	usage: ChildUsage;
	model?: string;
	stopReason?: string;
	errorMessage?: string;
	step?: number;
}

/** The field pair that the stop latch keeps. */
export interface StopState {
	stopReason?: string;
	errorMessage?: string;
}

export function emptyUsage(): ChildUsage {
	return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, contextTokens: 0, turns: 0 };
}

export interface NewChildResult {
	agent: string;
	task: string;
	status: ChildStatus;
	agentSource?: "user" | "project" | "unknown";
	step?: number;
	model?: string;
	errorMessage?: string;
	exitCode?: number | null;
}

/** The one constructor for a child result, so no call site keeps its own literal. */
export function createChildResult(input: NewChildResult): ChildResult {
	return {
		agent: input.agent,
		agentSource: input.agentSource ?? "unknown",
		task: input.task,
		status: input.status,
		exitCode: input.exitCode ?? null,
		usage: emptyUsage(),
		...(input.model ? { model: input.model } : {}),
		...(input.step === undefined ? {} : { step: input.step }),
		...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
	};
}

const TERMINAL_STOP_REASONS: ReadonlySet<string> = new Set(["error", "aborted"]);

export function isTerminalStopReason(reason: string | undefined): boolean {
	return reason !== undefined && TERMINAL_STOP_REASONS.has(reason);
}

/**
 * Set-only stop latch.
 *
 * `index.ts` used to assign `stopReason` and `errorMessage` from every assistant
 * message, so a later clean message erased an earlier error and the child was
 * reported `completed`. Here the first terminal reason wins, a terminal reason
 * may replace a non-terminal one, and nothing is ever cleared.
 */
export function recordStopState(target: StopState, message: StopState): void {
	const reason = message.stopReason;
	if (reason === undefined) return;

	if (!isTerminalStopReason(reason)) {
		if (target.stopReason === undefined) target.stopReason = reason;
		return;
	}

	if (!isTerminalStopReason(target.stopReason)) target.stopReason = reason;
	if (!target.errorMessage && message.errorMessage) target.errorMessage = message.errorMessage;
}

export interface ChildOutcomeInput {
	/** True as soon as the parent asks to abort, whatever `kill()` reports. */
	abortRequested: boolean;
	spawnError?: boolean;
	terminationSignal?: string | null;
	exitCode: number | null;
	stopReason?: string;
}

/**
 * The terminal status cascade.
 *
 * `abortRequested` comes first so that an abort is reported as `aborted` even
 * when `proc.kill()` returned false and the child exited with code 0.
 */
export function classifyChildStatus(input: ChildOutcomeInput): ChildStatus {
	if (input.abortRequested) return "aborted";
	if (input.spawnError) return "failed";
	if (input.terminationSignal) return "failed";
	if (input.exitCode !== 0) return "failed";
	if (input.stopReason === "aborted") return "aborted";
	if (input.stopReason === "error") return "failed";
	return "completed";
}

/**
 * Map a failure to a failed result. The caller uses it for a setup failure
 * (for example a prompt write that cannot create its file) and as the
 * catch-all for anything else that throws before the result is built. The
 * caller returns this instead of throwing, so a parallel batch keeps its other
 * tasks and still reports details.
 */
export function setupFailureResult(
	agent: string,
	task: string,
	step: number | undefined,
	error: unknown,
	agentSource: "user" | "project" | "unknown" = "unknown",
): ChildResult {
	const message = error instanceof Error ? error.message : String(error);
	return createChildResult({
		agent,
		agentSource,
		task,
		step,
		status: "failed",
		errorMessage: `Subagent failed: ${message}`,
	});
}
