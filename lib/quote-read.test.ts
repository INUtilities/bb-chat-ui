import test from 'node:test';import assert from 'node:assert/strict';import plugin from '../server.ts';import{quoteRpcContract}from'./quote-contract.ts';

test('read quote validates an opaque id and preserves the entire stored source without writes',async()=>{
 const method=(quoteRpcContract as unknown as Record<string,{input:{'~standard':{validate(v:unknown):unknown}}}>).readQuote;assert.ok(method,'readQuote RPC must exist');
 const invalid=await method.input['~standard'].validate({id:'../one'})as {issues?:unknown};assert.ok(invalid.issues);
 let handlers:Record<string,(input:{id:string})=>Promise<unknown>>={},writes=0;const source='\nfull text\n```ts\n  code\n```\n';
 plugin({settings:{define(){}},rpc:{register(_contract:unknown,value:typeof handlers){handlers=value;}},storage:{kv:{get:async(id:string)=>id==='quote:one'?source:null,set:async()=>{writes++;}}},ui:{registerMentionProvider(){}}}as unknown as Parameters<typeof plugin>[0]);
 assert.deepEqual(await handlers.readQuote({id:'one'}),{text:source});assert.deepEqual(await handlers.readQuote({id:'missing'}),{text:null});assert.equal(writes,0);
});

// Resolve a previously saved Chat UI mention when a message is sent again.
test('legacy quote mentions still send the entire stored context', async () => {
  type Plugin = Parameters<typeof plugin>[0];
  type Provider = Parameters<Plugin["ui"]["registerMentionProvider"]>[0];
  const captured: { provider?: Provider } = {};
  const source = "\nfull text\n```ts\n  code\n```\n";
  plugin({
    settings: { define() {} },
    rpc: { register() {} },
    storage: { kv: { get: async (key: string) => key === "quote:one" ? source : null } },
    ui: { registerMentionProvider(provider: Provider) { captured.provider = provider; } },
  } as unknown as Plugin);
  assert.equal(captured.provider?.id, "quote");
  assert.ok(captured.provider?.resolve);
  assert.deepEqual(await captured.provider.resolve("one"), { context: source });
  await assert.rejects(() => Promise.resolve(captured.provider?.resolve?.("missing")), /인용 내용을 찾지 못했습니다/);
});
