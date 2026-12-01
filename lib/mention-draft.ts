import type { ComposerDraft } from "@get-bb/plugin-sdk";

interface GapEdit {
  from: number;
  to: number;
  text: string;
}

// Replace inserted whitespace and shift the affected mention ranges.
function replaceGaps(draft: ComposerDraft, edits: GapEdit[]): ComposerDraft {
  let text = draft.text;
  for (const edit of [...edits].sort((a, b) => b.from - a.from)) {
    text = text.slice(0, edit.from) + edit.text + text.slice(edit.to);
  }
  const shift = (pos: number) => pos + edits.reduce((delta, edit) =>
    delta + (edit.to <= pos ? edit.text.length - (edit.to - edit.from) : 0), 0);
  return {
    text,
    mentions: draft.mentions.map((mention) => ({
      ...mention, from: shift(mention.from), to: shift(mention.to),
    })),
  };
}

// Align newly inserted ordinary mentions and preserve explicit quote blocks.
export function inlineInsertedMentions(before: ComposerDraft, after: ComposerDraft): ComposerDraft | null {
  let from = 0;
  while (from < before.text.length && from < after.text.length &&
         before.text[from] === after.text[from]) from += 1;
  let oldTo = before.text.length;
  let to = after.text.length;
  while (oldTo > from && to > from && before.text[oldTo - 1] === after.text[to - 1]) {
    oldTo -= 1;
    to -= 1;
  }
  if (oldTo !== from) return null;
  if (after.mentions.some(mention =>
    mention.kind === "plugin" && mention.provider === "composer-quote-v1" &&
    mention.from < to && mention.to > from
  )) return null;
  const inserted = after.mentions
    .filter((mention) => mention.from >= from && mention.to <= to)
    .sort((a, b) => a.from - b.from);
  if (inserted.length === 0) return null;
  const edits: GapEdit[] = [];
  let cursor = from;
  for (const mention of [...inserted, { from: to, to }]) {
    const gap = after.text.slice(cursor, mention.from);
    if (gap.trim() !== "") return null;
    if (/[\r\n]/.test(gap)) {
      edits.push({ from: cursor, to: mention.from, text: cursor === 0 ? "" : " " });
    }
    cursor = mention.to;
  }
  return edits.length > 0 ? replaceGaps(after, edits) : null;
}
