import {
  defineRpcContract,
  type StandardSchemaV1,
  type StandardSchemaV1Result,
} from "@get-bb/plugin-sdk";

// Wrap the legacy quote RPC validators as Standard Schemas.
function schema<T>(
  validate: (value: unknown) => StandardSchemaV1Result<T>,
): StandardSchemaV1<T> {
  return {
    "~standard": {
      version: 1,
      vendor: "bb-chat-ui",
      validate,
    },
  };
}

// Return one validation issue to BB's RPC dispatcher.
function issue(message: string): StandardSchemaV1Result<never> {
  return { issues: [{ message }] };
}

const readQuoteInput = schema<{id:string}>((value) => {
  if (typeof value !== "object" || value === null) return issue("object");
  const id = (value as {id?:unknown}).id;
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id) ? {value:{id}} : issue("id");
});
const readQuoteOutput = schema<{text:string|null}>((value) => {
  if (typeof value !== "object" || value === null) return issue("object");
  const text = (value as {text?:unknown}).text;
  return typeof text === "string" || text === null ? {value:{text}} : issue("text");
});

export const quoteRpcContract = defineRpcContract({
  readQuote: {input:readQuoteInput, output:readQuoteOutput},
});
