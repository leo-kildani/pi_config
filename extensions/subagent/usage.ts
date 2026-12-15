/**
 * Usage record for the subagent tool.
 *
 * A child session reports its own usage, and the parent session does not see
 * those messages. `pi.appendUsage()` records them, so the footer cost and the
 * `/session` model breakdown count subagent spend.
 */

import type { Usage } from "@earendil-works/pi-ai";
import type { UsageRecord } from "@earendil-works/pi-coding-agent";

/** The fields of a child assistant message that a usage record needs. */
export interface ChildUsageMessage {
	provider?: string;
	model?: string;
	usage?: Usage;
}

/**
 * Build the usage record for one child assistant message.
 * Returns undefined when the message carries no usage or no provider.
 */
export function usageRecord(message: ChildUsageMessage, note?: string): UsageRecord | undefined {
	if (!message.usage || !message.provider) return undefined;
	return {
		kind: "subagent",
		provider: message.provider,
		model: message.model ?? "unknown",
		usage: message.usage,
		...(note ? { note } : {}),
	};
}
