import { Fragment, createElement, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { experimental_Icon, experimental_useRpcKeyedQuery, useComposer, useSdk, useSettings } from "@get-bb/plugin-sdk/app";

import { publishDiffData, clearComposerData } from "./composer-data.ts";
import { HEAD_DIFF_MARK } from "./workspace-diff-pill.ts";
import { listedInfo } from "./composer-info-settings.ts";
import { watchWorkspaceDiff } from "./workspace-diff-watch.ts";
import { gitStatusCacheContract, readCachedGitCheckout, type GitCheckoutHint } from "./git-rpc.ts";

type CachedCheckout = { environmentId:string; hint:GitCheckoutHint };
const hasCheckoutCache = typeof experimental_useRpcKeyedQuery === "function";

// Observe one native status row without subscribing its key for reads.
function CheckoutCacheObserver({environmentId,cache}:{environmentId:string;cache:RefObject<CachedCheckout | null>}) {
  const { data } = experimental_useRpcKeyedQuery({
    pluginId:"bb--git", contract:gitStatusCacheContract, method:"status", keys:[environmentId], enabled:false,
  });
  const row = data?.[environmentId];
  useLayoutEffect(() => {
    const hint = readCachedGitCheckout(row);
    cache.current = hint ? { environmentId,hint } : null;
    return () => { cache.current = null; };
  }, [cache, environmentId, row]);
  return null;
}

// Connect the current thread's Git Diff to its composer.
export function WorkspaceDiffBridge() {
  const sdk = useSdk();
  const { values, isLoading } = useSettings();
  const enabled = listedInfo(values ?? {}).includes("diff");
  const { scope } = useComposer();
  const threadId = scope.kind === "thread" ? scope.threadId : null;
  const source = useRef<HTMLSpanElement>(null);
  const [observed, setObserved] = useState<{threadId:string; environmentId:string} | null>(null);
  const cache = useRef<CachedCheckout | null>(null);

  useLayoutEffect(() => {
    const node = source.current;
    if (!threadId || !node) return;
    if (isLoading) {
      publishDiffData(node, { threadId, state: "loading", summary: null });
      return () => clearComposerData(node);
    }
    publishDiffData(node, { threadId, state: enabled ? "loading" : "unavailable", summary: null });
    const stop = watchWorkspaceDiff(sdk, threadId, summary => {
      publishDiffData(node, { threadId, summary, state: summary ? "ready" : "unavailable" });
    }, window, enabled, hasCheckoutCache ? {
      observeEnvironment:id=>setObserved(id ? {threadId,environmentId:id} : null),
      // At refresh time only accept the cache row for the resolved environment.
      get:id => cache.current?.environmentId === id ? cache.current.hint : null,
    } : undefined);
    return () => {
      stop();
      clearComposerData(node);
    };
  }, [sdk, threadId, enabled, isLoading]);

  if (!threadId) return null;
  return createElement(Fragment, null,
    createElement("span", { ref: source, hidden: true, [HEAD_DIFF_MARK]: "" },
      createElement(experimental_Icon, { name: "GitBranch", "aria-hidden": true })),
    hasCheckoutCache && enabled && !isLoading && observed?.threadId === threadId
      ? createElement(CheckoutCacheObserver, { environmentId:observed.environmentId,cache })
      : null);
}
