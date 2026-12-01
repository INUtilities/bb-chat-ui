import assert from "node:assert/strict";
import test from "node:test";
import type { ComposerDraft } from "@get-bb/plugin-sdk";

import { inlineInsertedMentions } from "./mention-draft.ts";

// Keep new quote blocks and the literal body exactly as the composer sent them.
test("explicit quote insertion preserves the surrounding draft", () => {
  const text = "> 100이면 확인해줘";
  const label = "app.ts:12";
  const before = { text, mentions: [] };
  const after = {
    text: `${text}\n\n${label}\n`,
    mentions: [{
      kind: "plugin",
      pluginId: "codes",
      provider: "composer-quote-v1",
      id: "saved-quote",
      label,
      from: text.length + 2,
      to: text.length + 2 + label.length,
    }],
  } satisfies ComposerDraft;
  assert.equal(inlineInsertedMentions(before, after), null);
});

// Keep the existing compact insertion for ordinary file references.
test("ordinary mention insertion still inlines its own whitespace", () => {
  const text = "Check this file";
  const label = "app.ts";
  const before = { text, mentions: [] };
  const after = {
    text: `${text}\n\n${label}`,
    mentions: [{
      kind: "path",
      source: "workspace",
      entryKind: "file",
      path: "app.ts",
      label,
      from: text.length + 2,
      to: text.length + 2 + label.length,
    }],
  } satisfies ComposerDraft;
  assert.deepEqual(inlineInsertedMentions(before, after), {
    text: `${text} ${label}`,
    mentions: [{
      ...after.mentions[0],
      from: text.length + 1,
      to: text.length + 1 + label.length,
    }],
  });
});
