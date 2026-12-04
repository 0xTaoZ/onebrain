import assert from "node:assert/strict";
import type { Message } from "../types";
import { buildCompareReplyGroups } from "./compareReplies";

const baseUser: Message = {
  id: "u1",
  avatar: "U",
  sender: "you",
  time: "12:00",
  text: "@all Which caching layer fits best?",
  isUser: true,
};

const messages: Message[] = [
  baseUser,
  {
    id: "a1",
    avatar: "C",
    sender: "@claude",
    sessionAgentId: "sa-claude",
    time: "12:01",
    text: "Initial draft",
    isAgent: true,
    sourceMessageId: "u1",
  },
  {
    id: "a1-final",
    avatar: "C",
    sender: "@claude",
    sessionAgentId: "sa-claude",
    time: "12:02",
    text: "Use in-memory LRU with SQLite persistence.",
    isAgent: true,
    sourceMessageId: "u1",
  },
  {
    id: "a2",
    avatar: "X",
    sender: "@codex",
    sessionAgentId: "sa-codex",
    time: "12:02",
    text: "SQLite WAL + short TTL avoids external dependencies.",
    isAgent: true,
    sourceMessageId: "u1",
  },
  {
    id: "a3-thinking",
    avatar: "G",
    sender: "@gemini",
    sessionAgentId: "sa-gemini",
    time: "12:02",
    text: "Thinking...",
    isAgent: true,
    isThinking: true,
    sourceMessageId: "u1",
  },
  {
    id: "u2",
    avatar: "U",
    sender: "you",
    time: "12:05",
    text: "@claude summarize",
    isUser: true,
  },
  {
    id: "a4",
    avatar: "C",
    sender: "@claude",
    sessionAgentId: "sa-claude",
    time: "12:06",
    text: "Single agent answer should not trigger compare.",
    isAgent: true,
    sourceMessageId: "u2",
  },
];

const groups = buildCompareReplyGroups(messages);
assert.equal(groups.size, 1);
const u1Group = groups.get("u1");
assert.ok(u1Group);
assert.equal(u1Group.replies.length, 2);
assert.equal(u1Group.replies[0].id, "a1-final");
assert.equal(u1Group.replies[1].id, "a2");
assert.equal(groups.has("u2"), false);

// eslint-disable-next-line no-console
console.log("compareReplies.test.ts passed");
