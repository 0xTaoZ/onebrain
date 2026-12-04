import type { Message } from "../types";

export interface ComparableReplyGroup {
  sourceMessageId: string;
  replies: Message[];
}

/**
 * Group non-thinking agent replies by their triggering user message (`sourceMessageId`).
 * Only groups with at least two distinct agent senders qualify for side-by-side comparison.
 */
export function buildCompareReplyGroups(
  messages: Message[],
): Map<string, ComparableReplyGroup> {
  const bySource = new Map<string, Map<string, Message>>();

  for (const msg of messages) {
    if (!msg.isAgent || msg.isThinking || !msg.sourceMessageId) {
      continue;
    }
    const senderKey = (msg.sessionAgentId ?? msg.sender).trim().toLowerCase();
    if (!senderKey) continue;

    let senderMap = bySource.get(msg.sourceMessageId);
    if (!senderMap) {
      senderMap = new Map<string, Message>();
      bySource.set(msg.sourceMessageId, senderMap);
    }
    const existing = senderMap.get(senderKey);
    if (!existing || msg.text.trim().length > 0) {
      senderMap.set(senderKey, msg);
    }
  }

  const result = new Map<string, ComparableReplyGroup>();
  for (const [sourceMessageId, senderMap] of bySource.entries()) {
    const replies = [...senderMap.values()];
    if (replies.length >= 2) {
      result.set(sourceMessageId, { sourceMessageId, replies });
    }
  }
  return result;
}
