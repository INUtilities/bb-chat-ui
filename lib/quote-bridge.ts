import { registerQuoteReader } from "./quote-preview.ts";
import { useEffect, useRef } from "react";
import { useComposer, useRpc } from "@get-bb/plugin-sdk/app";
import type { ComposerDraftSnapshot } from "@get-bb/plugin-sdk";

import { quoteRpcContract } from "./quote-contract.ts";
import { inlineInsertedMentions } from "./mention-draft.ts";

// Connect stored quote previews and align ordinary mention insertions.
export function QuoteMentionBridge(): null {
  const composer = useComposer();
  const rpc = useRpc<typeof quoteRpcContract>();
  useEffect(() => registerQuoteReader(document, async id => (await rpc.call("readQuote", {id})).text), [rpc]);
  const draft = composer.draft;
  const scope = JSON.stringify(composer.scope);
  const previous = useRef<{ scope: string; draft: ComposerDraftSnapshot }>({ scope, draft });
  const before = previous.current;

  useEffect(() => {
    previous.current = { scope, draft };
    if (before.scope !== scope) return;
    const next = inlineInsertedMentions(before.draft, draft);
    if (!next) return;
    composer.replace((current) =>
      current.text === draft.text &&
      JSON.stringify(current.mentions) === JSON.stringify(draft.mentions)
        ? next : current,
    );
  }, [composer, draft, scope]);

  return null;
}
