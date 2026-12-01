import assert from "node:assert/strict";
import test from "node:test";

import { isQuoteMentionResource } from "./quote-text.ts";

// Recognize both persisted legacy representations without taking over new cards.
test("Chat UI owns only its legacy quote mentions", () => {
  assert.equal(isQuoteMentionResource({ kind: "plugin", itemId: "quote:abc" }), true);
  assert.equal(isQuoteMentionResource({ kind: "plugin", itemId: "file:abc" }), false);
  assert.equal(isQuoteMentionResource({
    kind: "plugin", pluginId: "bb-chat-ui", provider: "quote", id: "abc",
  }), true);
  assert.equal(isQuoteMentionResource({
    kind: "plugin", pluginId: "other", provider: "quote", id: "abc",
  }), false);
  assert.equal(isQuoteMentionResource({
    kind: "plugin", pluginId: "codes", provider: "composer-quote-v1", id: "abc",
  }), false);
});
