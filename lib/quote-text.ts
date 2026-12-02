export const QUOTE_PROVIDER_ID = "quote";
export const QUOTE_WHOLE_ICON = "MessageSquare";
const CODE_FENCE = /^(?:`{3,}|~{3,})/;

export function quoteStorageKey(id: string): string {
  return `quote:${id}`;
}

export function isQuoteMentionResource(resource: unknown): boolean {
  if (typeof resource !== "object" || resource === null) return false;
  const record = resource as { kind?: unknown; itemId?: unknown; pluginId?: unknown; provider?: unknown };
  if (record.kind !== "plugin") return false;
  if (typeof record.itemId === "string") return record.itemId.startsWith(`${QUOTE_PROVIDER_ID}:`);
  // BB 0.47 (SDK 0.6.80) node.attrs.mention: { kind, pluginId, provider, id }.
  return record.pluginId === "bb-chat-ui" && record.provider === QUOTE_PROVIDER_ID;
}

// Detect code formatting in a legacy quote preview.
export function isCodeQuoteText(body: string): boolean {
  const firstLine = body.split("\n").find(line => line.trim().length > 0)?.trim() ?? "";
  return firstLine.startsWith("diff --git ") || CODE_FENCE.test(firstLine);
}

// 새 Code와 예전에 저장한 FileDiff를 같은 코드 인용으로 읽는다.
export function isCodeQuoteIcon(icon: unknown): boolean {
  return icon === "Code" || icon === "FileDiff";
}
