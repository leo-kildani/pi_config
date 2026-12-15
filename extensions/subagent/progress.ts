/**
 * Chain presentation math for the subagent tool.
 *
 * Pure: no spawn, no fs, no TUI. The chain renderer used to count against
 * `details.results.length`, so a stopped chain looked complete. The total now
 * comes from the requested step count, which the caller passes in.
 */

import type { ChildStatus } from "./lifecycle.ts";

export type ChainIcon = "check" | "cross" | "active";

export interface ChainProgress {
	/** Steps that finished successfully. */
	completed: number;
	/** Steps that ran, including the failed or aborted one. */
	executed: number;
	/** Steps the caller asked for. Never less than `executed`. */
	requested: number;
	/** No step is pending or running. */
	done: boolean;
	/** Display label, for example "1/4 steps". */
	label: string;
	icon: ChainIcon;
}

/**
 * Compute the chain header values.
 *
 * `requested` wins over the executed count, so a four-step chain stopped at
 * step two reports `1/4`, not `1/2`. A `check` icon needs every requested step
 * to succeed.
 */
export function chainProgress(statuses: readonly ChildStatus[], requested: number): ChainProgress {
	const completed = statuses.filter((status) => status === "completed").length;
	const executed = statuses.length;
	const total = Math.max(requested, executed);
	const active = statuses.some((status) => status === "pending" || status === "running");

	let icon: ChainIcon = "cross";
	if (active) icon = "active";
	else if (completed === total) icon = "check";

	return {
		completed,
		executed,
		requested: total,
		done: !active,
		label: `${completed}/${total} steps`,
		icon,
	};
}
