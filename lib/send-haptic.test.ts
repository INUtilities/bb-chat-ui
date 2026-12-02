import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

import {
  IDLE_SEND_HAPTIC,
  acceptJumpPulse,
  injectSendHaptic,
  isFileDiffBlockToggle,
  postHaptic,
  postSendHaptic,
  readHapticBridge,
  hasNewAssistantOutput,
  openResponseWatch,
  isStopRunButton,
  reduceResponseWatch,
  reduceSendHaptic,
  shineMeansAgentResponse,
} from "./send-haptic.ts";

test("pulses once when a pressed send finishes", () => {
  const pressed = reduceSendHaptic(IDLE_SEND_HAPTIC, "press");
  assert.equal(pressed.pulse, false);
  const busy = reduceSendHaptic(pressed.state, "busy");
  assert.equal(busy.pulse, false);
  const done = reduceSendHaptic(busy.state, "idle");
  assert.equal(done.pulse, true);
  assert.equal(reduceSendHaptic(done.state, "timeout").pulse, false);
});

test("pulses when the press finishes without a busy flag", () => {
  const pressed = reduceSendHaptic(IDLE_SEND_HAPTIC, "press");
  const done = reduceSendHaptic(pressed.state, "timeout");
  assert.equal(done.pulse, true);
  assert.equal(reduceSendHaptic(done.state, "idle").pulse, false);
});

test("stays quiet until the send button is pressed", () => {
  assert.equal(reduceSendHaptic(IDLE_SEND_HAPTIC, "idle").pulse, false);
  assert.equal(reduceSendHaptic(IDLE_SEND_HAPTIC, "timeout").pulse, false);
  assert.equal(reduceSendHaptic(IDLE_SEND_HAPTIC, "busy").pulse, false);
});

test("posts a soft selection haptic only when the shell can buzz", () => {
  const messages: unknown[] = [];
  const bridge = {
    capabilities: ["haptic"],
    post(message: unknown) {
      messages.push(message);
    },
  };
  assert.equal(postSendHaptic(bridge), true);
  assert.deepEqual(messages, [{ type: "haptic", kind: "selection" }]);
  assert.equal(postSendHaptic(null), false);
  assert.equal(
    postSendHaptic({
      capabilities: ["badge"],
      post() {},
    }),
    false,
  );
  assert.deepEqual(messages, [{ type: "haptic", kind: "selection" }]);
});

test("stays quiet when assistant text appears and pulses when the response ends", () => {
  assert.equal(hasNewAssistantOutput(["old"], new Set(["old"])), false);
  assert.equal(hasNewAssistantOutput(["old", "new"], new Set(["old"])), true);
  assert.deepEqual(
    openResponseWatch({ respondingAtPress: false, hasNewOutput: false }),
    { phase: "wait-output", sawWorking: false, pulse: null },
  );
  assert.deepEqual(
    openResponseWatch({ respondingAtPress: true, hasNewOutput: true }),
    { phase: "wait-finish", sawWorking: true, pulse: null },
  );
  const workingOnly = reduceResponseWatch(
    { phase: "wait-output", sawWorking: false },
    true,
    false,
  );
  assert.equal(workingOnly.pulse, null);
  assert.deepEqual(workingOnly.watch, {
    phase: "wait-output",
    sawWorking: true,
  });
  const started = reduceResponseWatch(
    { phase: "wait-output", sawWorking: true },
    true,
    true,
  );
  assert.equal(started.pulse, null);
  assert.deepEqual(started.watch, { phase: "wait-finish", sawWorking: true });
  const finished = reduceResponseWatch(
    { phase: "wait-finish", sawWorking: true },
    false,
    true,
  );
  assert.equal(finished.pulse, "finish");
  assert.equal(finished.watch, null);
  assert.deepEqual(
    reduceResponseWatch({ phase: "wait-finish", sawWorking: true }, true, true),
    { watch: { phase: "wait-finish", sawWorking: true }, pulse: null },
  );
});

test("reads only a visible working or thinking label as the agent response", () => {
  assert.equal(shineMeansAgentResponse("Working...", []), true);
  assert.equal(shineMeansAgentResponse("Thinking…", ["1"]), true);
  assert.equal(shineMeansAgentResponse("Working...", ["1", "0"]), false);
  assert.equal(shineMeansAgentResponse("Provisioning thread...", []), false);
  assert.equal(shineMeansAgentResponse("Background work running", []), false);
  assert.equal(shineMeansAgentResponse(null, []), false);
});

test("pulses a light impact for the jump button, once per press", () => {
  const messages: unknown[] = [];
  const bridge = {
    capabilities: ["haptic"],
    post(message: unknown) {
      messages.push(message);
    },
  };
  assert.equal(postHaptic(bridge, "impact-light"), true);
  assert.deepEqual(messages, [{ type: "haptic", kind: "impact-light" }]);
  assert.equal(acceptJumpPulse(null, 1000), 1000);
  assert.equal(acceptJumpPulse(1000, 1100), null);
  assert.equal(acceptJumpPulse(1000, 1400), 1400);
});

test("recognizes the composer stop button", () => {
  const stop = pressable("Stop run", null, false);
  const icon = { closest: (selector: string) => (selector === "button" ? stop : null) };
  assert.equal(isStopRunButton(stop), true);
  assert.equal(isStopRunButton(icon), true);
  assert.equal(isStopRunButton(pressable("Stop run", null, true)), false);
  assert.equal(isStopRunButton(pressable("Stop and transcribe recording", null, false)), false);
  assert.equal(isStopRunButton(pressable("Send", null, false)), false);
  assert.equal(isStopRunButton(null), false);
});

test("buzzes once when the stop button is pressed", () => {
  const messages: unknown[] = [];
  const listeners = new Map<string, Array<(event: Event) => void>>();
  const document = {
    body: {},
    defaultView: {
      bb: {
        native: {
          capabilities: ["haptic"],
          post(message: unknown) {
            messages.push(message);
          },
        },
      },
      performance: { now: () => 1000 },
      setTimeout() {
        return 1;
      },
      clearTimeout() {},
    },
    addEventListener(type: string, listener: (event: Event) => void) {
      const bucket = listeners.get(type) ?? [];
      bucket.push(listener);
      listeners.set(type, bucket);
    },
    removeEventListener() {},
  };
  const originalObserver = globalThis.MutationObserver;
  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof MutationObserver;

  try {
    const cleanup = injectSendHaptic(document as unknown as Document);
    const stop = pressable("Stop run", null, false);
    const click = listeners.get("click")?.[0];
    const pointerup = listeners.get("pointerup")?.[0];
    click?.({ target: stop } as unknown as Event);
    pointerup?.({
      target: stop,
      pointerType: "touch",
      isPrimary: true,
      clientX: 10,
      clientY: 10,
    } as unknown as Event);
    assert.deepEqual(messages, [{ type: "haptic", kind: "selection" }]);
    cleanup();
  } finally {
    globalThis.MutationObserver = originalObserver;
  }
});

test("recognizes a file diff code block toggle", () => {
  const toggle = pressable("Collapse src/app.ts", "true", false);
  const icon = { closest: (selector: string) => (selector === "button" ? toggle : null) };
  assert.equal(isFileDiffBlockToggle(toggle), true);
  assert.equal(isFileDiffBlockToggle(icon), true);
  assert.equal(isFileDiffBlockToggle(pressable("Expand src/app.ts", "false", false)), true);
  assert.equal(isFileDiffBlockToggle(pressable("Collapse src/app.ts", "true", true)), false);
  assert.equal(isFileDiffBlockToggle(pressable("Expand all files", null, false)), false);
  assert.equal(
    isFileDiffBlockToggle(pressable("src/app.ts has no changes to expand", null, true)),
    false,
  );
  assert.equal(isFileDiffBlockToggle(null), false);
});

test("buzzes once when a file diff block is toggled", () => {
  const messages: unknown[] = [];
  const listeners = new Map<string, Array<(event: Event) => void>>();
  const document = {
    body: {},
    defaultView: {
      bb: {
        native: {
          capabilities: ["haptic"],
          post(message: unknown) {
            messages.push(message);
          },
        },
      },
      performance: { now: () => 1000 },
      setTimeout() {
        return 1;
      },
      clearTimeout() {},
    },
    addEventListener(type: string, listener: (event: Event) => void) {
      const bucket = listeners.get(type) ?? [];
      bucket.push(listener);
      listeners.set(type, bucket);
    },
    removeEventListener() {},
  };
  const originalObserver = globalThis.MutationObserver;
  globalThis.MutationObserver = class {
    observe() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof MutationObserver;

  try {
    const cleanup = injectSendHaptic(document as unknown as Document);
    const toggle = pressable("Expand src/app.ts", "false", false);
    const click = listeners.get("click")?.[0];
    const pointerup = listeners.get("pointerup")?.[0];
    click?.({ target: toggle } as unknown as Event);
    pointerup?.({ target: toggle, pointerType: "touch", isPrimary: true } as unknown as Event);
    assert.deepEqual(messages, [{ type: "haptic", kind: "impact-light" }]);
    cleanup();
  } finally {
    globalThis.MutationObserver = originalObserver;
  }
});

function pressable(label: string | null, expanded: string | null, disabled: boolean) {
  const button = {
    getAttribute(name: string) {
      if (name === "aria-label") return label;
      if (name === "aria-expanded") return expanded;
      if (name === "disabled") return disabled ? "" : null;
      return null;
    },
    closest(selector: string) {
      return selector === "button" ? button : null;
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 40, bottom: 40 };
    },
  };
  return button;
}

test("reads the native bridge from the page", () => {
  const native = { capabilities: ["haptic"], post() {} };
  assert.equal(readHapticBridge({ bb: { native } }), native);
  assert.equal(readHapticBridge({}), null);
  assert.equal(readHapticBridge({ bb: { native: {} } }), null);
});

test("all composer information controls buzz once per user activation, including rapid changes", t => {
  const dom = new JSDOM(`<div data-bb-chat-ui-info-bar>
    <button data-bb-chat-ui-info-trigger="diff"><span>Diff</span></button>
    <button data-bb-chat-ui-info-trigger="children">Children</button>
    <button data-bb-chat-ui-info-trigger="annotations">Annotations</button>
    <button data-bb-chat-ui-info-trigger="goal">Goal</button>
    <button data-bb-chat-ui-info-all>All</button>
    <section data-bb-chat-ui-info-menu><button data-bb-chat-ui-info-choice="queue">Queue</button><button aria-label="Close">×</button></section>
    <button disabled>Disabled</button><button aria-disabled="true">Unavailable</button>
  </div><div data-bb-chat-ui-info-unit data-bb-chat-ui-info-open>
    <button aria-label="Collapse staged annotations" aria-expanded="true">×</button><button>Send all</button>
  </div><button>Unrelated</button>`);
  const originalElement = globalThis.Element;
  const originalButton = globalThis.HTMLButtonElement;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLButtonElement = dom.window.HTMLButtonElement;
  t.after(() => { globalThis.Element = originalElement; globalThis.HTMLButtonElement = originalButton; dom.window.close(); });
  const messages: unknown[] = [];
  Object.assign(dom.window, { bb:{ native:{ capabilities:["haptic"], post:(message:unknown) => messages.push(message) } } });
  const listeners = new Map<string, (event:Event) => void>();
  const document = {
    body:null, defaultView:dom.window,
    addEventListener:(type:string, listener:(event:Event) => void) => listeners.set(type, listener),
    removeEventListener:(type:string) => listeners.delete(type),
  } as unknown as Document;
  const stop = injectSendHaptic(document);
  t.after(stop);
  const controls = dom.window.document.querySelectorAll('button:not([disabled]):not([aria-disabled])');
  const active = [...controls].filter(button => button.closest('[data-bb-chat-ui-info-bar], [data-bb-chat-ui-info-unit]'));
  for (const button of active) {
    const target = button.firstElementChild ?? button;
    listeners.get('pointerup')!({ target, isPrimary:true, pointerType:'touch' } as unknown as Event);
    listeners.get('click')!({ target, isTrusted:true } as unknown as Event);
    assert.equal(messages.length, active.indexOf(button) + 1);
    // Composer disclosures forward a synthetic click to their original host button.
    listeners.get('click')!({ target, isTrusted:false } as unknown as Event);
    assert.equal(messages.length, active.indexOf(button) + 1);
  }
  for (const button of dom.window.document.querySelectorAll('button[disabled], button[aria-disabled], body > button')) {
    listeners.get('click')!({ target:button, isTrusted:true } as unknown as Event);
  }
  assert.deepEqual(messages, active.map(() => ({ type:'haptic', kind:'impact-light' })));
  listeners.get('click')!({ target:active[0], isTrusted:true, detail:0 } as unknown as Event);
  assert.equal(messages.length, active.length + 1, 'keyboard activation also pulses');
  Object.assign(dom.window, { bb:{ native:{ capabilities:[], post:(message:unknown) => messages.push(message) } } });
  listeners.get('click')!({ target:active[0], isTrusted:true } as unknown as Event);
  assert.equal(messages.length, active.length + 1, 'unsupported shells stay quiet');
  stop();
  assert.equal(listeners.size, 0);
});

test("composer question controls buzz once per activation without affecting native answers", t => {
  const ids = ['tool-use-ask', 'plugin-request-banner', 'user-question-banner'];
  const dom = new JSDOM(`<div data-bb-chat-ui-info-stack>${ids.map(id => `<section data-testid="${id}">
    <button><span>Option</span></button><button>Next</button><button>Submit</button>
    <button aria-label="Expand question" aria-expanded="false">Expand</button><button aria-label="Collapse question" aria-expanded="true">Collapse</button>
    <button disabled>Disabled</button><button aria-disabled="true">Unavailable</button><textarea>Answer</textarea>
  </section>`).join('')}</div><section data-testid="tool-use-ask"><button>Past question</button></section><button>Unrelated</button>`);
  const originalElement = globalThis.Element;
  const originalButton = globalThis.HTMLButtonElement;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLButtonElement = dom.window.HTMLButtonElement;
  t.after(() => { globalThis.Element = originalElement; globalThis.HTMLButtonElement = originalButton; dom.window.close(); });
  const messages: unknown[] = [];
  Object.assign(dom.window, { bb:{ native:{ capabilities:['haptic'], post:(message:unknown) => messages.push(message) } } });
  const listeners = new Map<string, (event:Event) => void>();
  const document = {
    body:null, defaultView:dom.window,
    addEventListener:(type:string, listener:(event:Event) => void) => listeners.set(type, listener),
    removeEventListener:(type:string) => listeners.delete(type),
  } as unknown as Document;
  const stop = injectSendHaptic(document);
  t.after(stop);
  const active = [...dom.window.document.querySelectorAll('[data-bb-chat-ui-info-stack] button:not([disabled]):not([aria-disabled])')];
  let answers = 0;
  for (const button of active) {
    const target = button.firstElementChild ?? button;
    const parent = button.parentElement;
    button.addEventListener('click', () => answers++);
    listeners.get('pointerup')!({ target, isPrimary:true, pointerType:'touch' } as unknown as Event);
    listeners.get('click')!({ target, isTrusted:true } as unknown as Event);
    assert.equal(messages.length, active.indexOf(button) + 1);
    button.click(); // Native and forwarded synthetic clicks keep their action, without another pulse.
    listeners.get('click')!({ target, isTrusted:false } as unknown as Event);
    assert.equal(button.parentElement, parent);
    assert.equal(messages.length, active.indexOf(button) + 1);
  }
  assert.equal(answers, active.length);
  assert.deepEqual(messages, active.map(() => ({ type:'haptic', kind:'selection' })));
  for (const target of dom.window.document.querySelectorAll('button[disabled], button[aria-disabled], body > section button, body > button, textarea')) {
    listeners.get('click')!({ target, isTrusted:true } as unknown as Event);
  }
  assert.equal(messages.length, active.length, 'disabled, unrelated and input interactions stay quiet');
  listeners.get('click')!({ target:active[0], isTrusted:true, detail:0 } as unknown as Event);
  assert.equal(messages.length, active.length + 1, 'keyboard activation also pulses');
  Object.assign(dom.window, { bb:{ native:{ capabilities:[], post:(message:unknown) => messages.push(message) } } });
  listeners.get('click')!({ target:active[0], isTrusted:true } as unknown as Event);
  assert.equal(messages.length, active.length + 1, 'unsupported shells stay quiet');
  stop();
  assert.equal(listeners.size, 0);
});

test("plan and approval controls buzz once per activation without affecting past cards", t => {
  const cards = [
    ["plan-review-banner", "Plan review"],
    ["approval-banner", "Approval needed"],
  ] as const;
  const dom = new JSDOM(`<div data-bb-chat-ui-info-stack>${cards.map(([id, label]) => `<section data-testid="${id}">
    <button aria-label="${label}"><span>${label}</span></button>
    <button aria-label="Hide details"><svg></svg></button>
    <button aria-label="Show details">Show</button>
    <div hidden><button>Approve</button><button>Deny</button></div>
    <button disabled>Disabled</button><button aria-disabled="true">Unavailable</button>
  </section>`).join("")}</div><section data-testid="plan-review-banner"><button>Past plan</button></section><button>Unrelated</button>`);
  const originalElement = globalThis.Element;
  const originalButton = globalThis.HTMLButtonElement;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLButtonElement = dom.window.HTMLButtonElement;
  t.after(() => { globalThis.Element = originalElement; globalThis.HTMLButtonElement = originalButton; dom.window.close(); });
  const messages: unknown[] = [];
  Object.assign(dom.window, { bb:{ native:{ capabilities:["haptic"], post:(message:unknown) => messages.push(message) } } });
  const listeners = new Map<string, (event:Event) => void>();
  const document = {
    body:null, defaultView:dom.window,
    addEventListener:(type:string, listener:(event:Event) => void) => listeners.set(type, listener),
    removeEventListener:(type:string) => listeners.delete(type),
  } as unknown as Document;
  const stop = injectSendHaptic(document);
  t.after(stop);
  const active = [...dom.window.document.querySelectorAll("[data-bb-chat-ui-info-stack] button:not([disabled]):not([aria-disabled])")];
  assert.equal(active.length, 10);
  let answers = 0;
  for (const button of active) {
    const target = button.firstElementChild ?? button;
    const parent = button.parentElement;
    button.addEventListener("click", () => answers++);
    listeners.get("pointerup")!({ target, isPrimary:true, pointerType:"touch" } as unknown as Event);
    listeners.get("click")!({ target, isTrusted:true } as unknown as Event);
    assert.equal(messages.length, active.indexOf(button) + 1);
    button.click();
    listeners.get("click")!({ target, isTrusted:false } as unknown as Event);
    assert.equal(button.parentElement, parent);
    assert.equal(messages.length, active.indexOf(button) + 1);
  }
  assert.equal(answers, active.length);
  assert.deepEqual(messages, active.map(() => ({ type:"haptic", kind:"selection" })));
  for (const target of dom.window.document.querySelectorAll("button[disabled], button[aria-disabled], body > section button, body > button")) {
    listeners.get("click")!({ target, isTrusted:true } as unknown as Event);
  }
  assert.equal(messages.length, active.length, "disabled, past and unrelated controls stay quiet");
  listeners.get("click")!({ target:active[0], isTrusted:true, detail:0 } as unknown as Event);
  assert.equal(messages.length, active.length + 1, "keyboard activation also pulses");
  listeners.get("click")!({ target:active[1].querySelector("svg"), isTrusted:true } as unknown as Event);
  assert.equal(messages.length, active.length + 2, "a mouse click on the nested chevron icon pulses once");
  Object.assign(dom.window, { bb:{ native:{ capabilities:[], post:(message:unknown) => messages.push(message) } } });
  listeners.get("click")!({ target:active[0], isTrusted:true } as unknown as Event);
  assert.equal(messages.length, active.length + 2, "unsupported shells stay quiet");
  stop();
  assert.equal(listeners.size, 0);
});

test("removes the send listeners when the script stops", () => {
  const listeners = new Map<string, Array<(event: Event) => void>>();
  const document = {
    body: {},
    defaultView: {
      setTimeout() {
        return 1;
      },
      clearTimeout() {},
    },
    addEventListener(type: string, listener: (event: Event) => void) {
      const bucket = listeners.get(type) ?? [];
      bucket.push(listener);
      listeners.set(type, bucket);
    },
    removeEventListener(type: string, listener: (event: Event) => void) {
      const bucket = listeners.get(type) ?? [];
      listeners.set(
        type,
        bucket.filter((item) => item !== listener),
      );
    },
  };

  const cleanup = injectSendHaptic(document as unknown as Document);
  cleanup();
  assert.deepEqual([...listeners.values()].flat(), []);
});

test("the composer latest-event proxy buzzes once through the forwarded host jump", t => {
  const dom = new JSDOM(`<div data-bb-chat-ui-info-bar><span data-bb-chat-ui-info-dock><button data-bb-chat-ui-info-all>All</button><button data-bb-chat-ui-info-jump><span>최신으로</span></button></span></div>
    <button aria-label="Scroll to latest event" data-bb-chat-ui-info-jump-source>Jump</button>`);
  const originalElement = globalThis.Element;
  const originalButton = globalThis.HTMLButtonElement;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLButtonElement = dom.window.HTMLButtonElement;
  t.after(() => { globalThis.Element = originalElement; globalThis.HTMLButtonElement = originalButton; dom.window.close(); });
  const messages: unknown[] = [];
  Object.assign(dom.window, { bb:{ native:{ capabilities:["haptic"], post:(message:unknown) => messages.push(message) } } });
  const listeners = new Map<string, (event:Event) => void>();
  const document = {
    body:null, defaultView:dom.window,
    addEventListener:(type:string, listener:(event:Event) => void) => listeners.set(type, listener),
    removeEventListener:(type:string) => listeners.delete(type),
  } as unknown as Document;
  const stop = injectSendHaptic(document);
  t.after(stop);
  const proxy = dom.window.document.querySelector('[data-bb-chat-ui-info-jump] span')!;
  const host = dom.window.document.querySelector('[aria-label="Scroll to latest event"]')!;
  listeners.get('pointerup')!({ target:proxy, isPrimary:true, pointerType:'touch' } as unknown as Event);
  listeners.get('click')!({ target:proxy, isTrusted:true } as unknown as Event);
  assert.equal(messages.length, 0, 'the proxy itself does not add an information buzz');
  listeners.get('click')!({ target:host, isTrusted:false } as unknown as Event);
  assert.deepEqual(messages, [{ type:'haptic', kind:'impact-light' }], 'the forwarded host click keeps the one jump haptic');
  listeners.get('click')!({ target:dom.window.document.querySelector('[data-bb-chat-ui-info-all]'), isTrusted:true } as unknown as Event);
  assert.equal(messages.length, 2, 'the all-information button in the capsule still buzzes');
});

test("send response scanning is skipped without haptic capability", t => {
  const dom = new JSDOM('<div data-thread-window><form data-promptbox><button type="submit" data-promptbox-submit-action>Send</button></form></div>');
  const keys=['Element','HTMLElement','HTMLButtonElement','HTMLFormElement'] as const;
  const previous=keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)] as const);
  for(const key of keys)Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
  t.after(()=>{for(const [key,d] of previous){if(d)Object.defineProperty(globalThis,key,d);else Reflect.deleteProperty(globalThis,key);}dom.window.close();});
  const root=dom.window.document.querySelector('[data-thread-window]')!;
  const query=root.querySelectorAll.bind(root);let scans=0;
  root.querySelectorAll=((s:string)=>{scans++;return query(s);}) as typeof query;
  for(const capabilities of [[],['badge'],['haptic']]) {
    Object.assign(dom.window,{bb:{native:{capabilities,post(){}}}});
    const listeners=new Map<string,(event:Event)=>void>();
    const doc={body:null,defaultView:dom.window,
      addEventListener:(type:string,listener:(event:Event)=>void)=>listeners.set(type,listener),
      removeEventListener:(type:string)=>listeners.delete(type),
    } as unknown as Document;
    const stop=injectSendHaptic(doc);scans=0;
    try {
      listeners.get('submit')!({target:root.querySelector('form'),submitter:root.querySelector('button')} as unknown as Event);
      if(capabilities.includes('haptic'))assert.ok(scans>0,'phone keeps response tracking');
      else assert.equal(scans,0,'incapable clients never inspect assistant output');
    }finally{stop();}
  }
});

test("send haptics observe page changes only while a send or response is pending", async t => {
  const dom = new JSDOM(`<div data-thread-window><form data-promptbox>
    <button type="submit" data-promptbox-submit-action>Send</button></form></div>`);
  const globals = ['HTMLElement', 'HTMLButtonElement', 'HTMLFormElement', 'MutationObserver'] as const;
  const previous = globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const key of globals) Object.defineProperty(globalThis, key, {configurable:true, value:dom.window[key]});
  const observe = t.mock.method(dom.window.MutationObserver.prototype, 'observe');
  const disconnect = t.mock.method(dom.window.MutationObserver.prototype, 'disconnect');
  const doc = dom.window.document;
  const form = doc.querySelector('form')!;
  const button = doc.querySelector('button')!;
  const root = form.parentElement!;
  const query = t.mock.method(root, 'querySelectorAll');
  form.addEventListener('submit', event => event.preventDefault());
  const messages: unknown[] = [];
  const stop = injectSendHaptic(doc);
  try {
    assert.equal(observe.mock.callCount(), 0, 'idle mutations need no observer');
    form.requestSubmit(button);
    assert.equal(observe.mock.callCount(), 0, 'clients without haptics never observe');

    Object.assign(dom.window, {bb:{native:{capabilities:['haptic'], post(message: unknown) { messages.push(message); }}}});
    form.requestSubmit(button);
    assert.equal(observe.mock.callCount(), 1, 'a bridge added after startup still enables sends');
    button.setAttribute('aria-busy', 'true');
    await Promise.resolve();
    button.removeAttribute('aria-busy');
    root.insertAdjacentHTML('beforeend', `<div class="animate-shine">Working...</div>
      <div data-timeline-row-id="new"><div data-message-column class="group/message">Answer</div></div>`);
    await Promise.resolve();
    assert.deepEqual(messages, [{type:'haptic', kind:'selection'}]);
    assert.equal(disconnect.mock.callCount(), 0, 'response completion still needs the observer');

    query.mock.resetCalls();
    root.querySelector('[data-message-column]')!.textContent = 'Streaming answer';
    await Promise.resolve();
    assert.ok(query.mock.calls.length > 0, 'the response indicator is still observed');
    assert.ok(query.mock.calls.every(call => call.arguments[0] === '.animate-shine'),
      'the assistant output is no longer scanned after a new response was found');

    root.querySelector('.animate-shine')!.remove();
    await Promise.resolve();
    assert.deepEqual(messages, [{type:'haptic', kind:'selection'}, {type:'haptic', kind:'success'}]);
    assert.equal(disconnect.mock.callCount(), 1, 'the completed response releases the observer');
    form.requestSubmit(button);
    assert.equal(observe.mock.callCount(), 2, 'the next send starts a new watch');
  } finally {
    stop();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
  assert.equal(disconnect.mock.callCount(), 2, 'unloading also releases an active observer');
});

test('queue editor attachment, voice and save pulse once without send tracking or changing native actions',async t=>{
  const dom=new JSDOM(`<div data-bb-chat-ui-info-stack><section aria-label="Queued messages" data-bb-chat-ui-info-unit data-bb-chat-ui-info-open="queue"><div data-queued-message-inline-editor><form data-promptbox>
    <button type="button" aria-label="Prompt actions"><svg></svg></button>
    <button type="button" aria-label="Start voice input"><svg></svg></button>
    <button type="submit" data-promptbox-submit-action data-bb-chat-ui-queue-edit-save><svg></svg></button>
    <button type="button" aria-label="Prompt actions" disabled></button>
    <button type="button" aria-label="Start voice input" aria-disabled="true"></button>
  </form></div></section></div><form data-promptbox><button type="button" aria-label="Prompt actions">Normal composer</button></form>`,{url:'https://example.test'});
  const original={Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,HTMLButtonElement:globalThis.HTMLButtonElement,HTMLFormElement:globalThis.HTMLFormElement};
  Object.assign(globalThis,{Element:dom.window.Element,HTMLElement:dom.window.HTMLElement,HTMLButtonElement:dom.window.HTMLButtonElement,HTMLFormElement:dom.window.HTMLFormElement});
  t.after(()=>{Object.assign(globalThis,original);dom.window.close();});
  const messages:unknown[]=[];
  Object.assign(dom.window,{bb:{native:{capabilities:['haptic'],post:(message:unknown)=>messages.push(message)}}});
  const listeners=new Map<string,(event:Event)=>void>();
  const document={body:null,defaultView:dom.window,addEventListener:(type:string,listener:(event:Event)=>void)=>listeners.set(type,listener),removeEventListener:(type:string)=>listeners.delete(type)} as unknown as Document;
  const stop=injectSendHaptic(document);t.after(stop);
  const active=[...dom.window.document.querySelectorAll<HTMLButtonElement>('[data-queued-message-inline-editor] button:not([disabled]):not([aria-disabled])')];
  let actions=0;
  for(const [index,button]of active.entries()){
    const parent=button.parentElement,target=button.querySelector('svg')!;
    button.addEventListener('click',event=>{event.preventDefault();actions++;});
    listeners.get('pointerup')!({target,isPrimary:true,pointerType:'touch'} as unknown as Event);
    listeners.get('click')!({target,isTrusted:true} as unknown as Event);
    assert.deepEqual(messages,active.slice(0,index+1).map(()=>({type:'haptic',kind:'selection'})));
    button.click();listeners.get('click')!({target,isTrusted:false} as unknown as Event);
    assert.equal(messages.length,index+1);assert.equal(button.parentElement,parent);
  }
  assert.equal(actions,3);
  const save=active[2];listeners.get('submit')!({target:save.form,submitter:save} as unknown as Event);
  await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal(messages.length,3,'saving a draft must not arm the normal send pulse or response watch');
  for(const target of dom.window.document.querySelectorAll('button[disabled],button[aria-disabled],body > form button'))listeners.get('click')!({target,isTrusted:true} as unknown as Event);
  assert.equal(messages.length,3);
  listeners.get('click')!({target:active[0],isTrusted:true,detail:0} as unknown as Event);
  assert.equal(messages.length,4,'keyboard activation uses the same single pulse');
  Object.assign(dom.window,{bb:{native:{capabilities:[],post:(message:unknown)=>messages.push(message)}}});
  listeners.get('click')!({target:active[1],isTrusted:true} as unknown as Event);
  assert.equal(messages.length,4,'shells without haptic capability stay quiet');
  stop();assert.equal(listeners.size,0);
});

test('touch queue save pulses before the native pointerup save removes the editor and suppresses click',t=>{
  const dom=new JSDOM('<section aria-label="Queued messages" data-bb-chat-ui-info-open="queue"><div data-queued-message-inline-editor><button data-bb-chat-ui-queue-edit-save><svg></svg></button></div></section>');
  const listeners=new Map<string,(event:Event)=>void>(),messages:unknown[]=[];
  Object.assign(dom.window,{bb:{native:{capabilities:['haptic'],post:(message:unknown)=>messages.push(message)}}});
  const document={body:null,defaultView:dom.window,addEventListener:(type:string,listener:(event:Event)=>void)=>listeners.set(type,listener),removeEventListener:(type:string)=>listeners.delete(type)} as unknown as Document;
  const stop=injectSendHaptic(document);t.after(()=>{stop();dom.window.close();});
  const button=dom.window.document.querySelector<HTMLButtonElement>('button')!,editor=button.parentElement!,parent=editor.parentElement!;
  button.getBoundingClientRect=()=>({left:0,right:32,top:0,bottom:32,width:32,height:32,x:0,y:0,toJSON(){return {};}});
  const gesture=(extra:Record<string,unknown>={})=>({target:button.querySelector('svg'),isTrusted:true,isPrimary:true,pointerType:'touch',pointerId:1,button:0,clientX:16,clientY:16,...extra}) as unknown as Event;
  listeners.get('pointerdown')?.(gesture());listeners.get('pointerup')!(gesture());
  editor.remove(); // Native onTouchSubmit persists immediately; no click or submit event follows.
  assert.deepEqual(messages,[{type:'haptic',kind:'selection'}]);
  parent.append(editor);
  listeners.get('click')!({target:button.querySelector('svg'),isTrusted:true,detail:1} as unknown as Event);
  assert.equal(messages.length,1,'a compatibility click must not repeat the touch-save pulse');
  const rejected=[
    ()=>listeners.get('pointerdown')?.(gesture({isPrimary:false})),
    ()=>{listeners.get('pointerdown')?.(gesture());listeners.get('pointermove')?.(gesture({clientX:31}));},
    ()=>{listeners.get('pointerdown')?.(gesture());listeners.get('pointercancel')?.(gesture());},
    ()=>listeners.get('pointerdown')?.(gesture({isTrusted:false})),
  ];
  for(const prepare of rejected){prepare();listeners.get('pointerup')!(gesture());assert.equal(messages.length,1);}
  for(const flags of [{disabled:true},{'aria-disabled':'true'},{'aria-busy':'true'}]){
    for(const [key,value]of Object.entries(flags))button.setAttribute(key,String(value));
    listeners.get('pointerdown')?.(gesture());listeners.get('pointerup')!(gesture());assert.equal(messages.length,1);
    for(const key of Object.keys(flags))button.removeAttribute(key);
  }
  listeners.get('pointerdown')?.(gesture());listeners.get('pointerup')!(gesture({clientX:40}));assert.equal(messages.length,1);
  listeners.get('pointerdown')?.(gesture());listeners.get('pointerup')!(gesture());assert.equal(messages.length,2,'a fresh touch save is not throttled by the previous save');
  const retargeted=dom.window.document.createElement('div');retargeted.setAttribute('data-bb-chat-ui-info-bar','');retargeted.innerHTML='<button>Underlying pill</button>';dom.window.document.body.append(retargeted);
  listeners.get('click')!({target:retargeted.firstElementChild,isTrusted:true,detail:1} as unknown as Event);assert.equal(messages.length,2,'a compatibility click retargeted after native unmount must not buzz the underlying pill');
  listeners.get('click')!({target:button,isTrusted:true,detail:0} as unknown as Event);assert.equal(messages.length,3,'keyboard activation remains independent');
  Object.assign(dom.window,{bb:{native:{capabilities:[],post:(message:unknown)=>messages.push(message)}}});
  listeners.get('pointerdown')?.(gesture());listeners.get('pointerup')!(gesture());assert.equal(messages.length,3);
  stop();assert.equal(listeners.size,0);
});

test('queue action popover send, edit and delete pulse once and keep forwarded native actions',t=>{
  const dom=new JSDOM('<div data-bb-chat-ui-info-stack><section data-bb-chat-ui-info-unit><button data-native>Send</button><button data-native>Edit</button><button data-native>Delete</button></section></div><div data-bb-chat-ui-queue-menu role="menu"><button role="menuitem"><svg></svg></button><button role="menuitem"><svg></svg></button><button role="menuitem"><svg></svg></button><button role="menuitem" disabled></button><button role="menuitem" aria-disabled="true"></button></div><div role="menu"><button role="menuitem">Other menu</button></div>');
  const listeners=new Map<string,(event:Event)=>void>(),messages:unknown[]=[];
  const original={Element:globalThis.Element,HTMLButtonElement:globalThis.HTMLButtonElement};
  Object.assign(globalThis,{Element:dom.window.Element,HTMLButtonElement:dom.window.HTMLButtonElement});
  Object.assign(dom.window,{bb:{native:{capabilities:['haptic'],post:(message:unknown)=>messages.push(message)}}});
  const document={body:null,defaultView:dom.window,addEventListener:(type:string,listener:(event:Event)=>void)=>listeners.set(type,listener),removeEventListener:(type:string)=>listeners.delete(type)} as unknown as Document;
  const stop=injectSendHaptic(document);t.after(()=>{stop();Object.assign(globalThis,original);dom.window.close();});
  const buttons=[...dom.window.document.querySelectorAll<HTMLButtonElement>('[data-bb-chat-ui-queue-menu] button:not([disabled]):not([aria-disabled])')],native=[...dom.window.document.querySelectorAll<HTMLButtonElement>('[data-native]')];
  let actions=0;
  for(const[index,button]of buttons.entries()){
    const target=button.querySelector('svg')!;native[index].addEventListener('click',()=>actions++);
    button.addEventListener('click',()=>native[index].click());
    listeners.get('pointerup')!({target,pointerType:'touch',isPrimary:true} as unknown as Event);
    listeners.get('click')!({target,isTrusted:true} as unknown as Event);
    button.click();listeners.get('click')!({target:native[index],isTrusted:false} as unknown as Event);
    assert.deepEqual(messages,buttons.slice(0,index+1).map(()=>({type:'haptic',kind:'selection'})));
  }
  assert.equal(actions,3);
  for(const target of dom.window.document.querySelectorAll('button[disabled],button[aria-disabled],body > div:not([data-bb-chat-ui-queue-menu]):not([data-bb-chat-ui-info-stack]) button'))listeners.get('click')!({target,isTrusted:true} as unknown as Event);
  assert.equal(messages.length,3,'disabled and unrelated menu buttons do not pulse');
  listeners.get('click')!({target:buttons[1],isTrusted:true,detail:0} as unknown as Event);assert.equal(messages.length,4);
  Object.assign(dom.window,{bb:{native:{capabilities:[],post:(message:unknown)=>messages.push(message)}}});
  listeners.get('click')!({target:buttons[0],isTrusted:true} as unknown as Event);assert.equal(messages.length,4);
  stop();assert.equal(listeners.size,0);
});

test('native phone composer options pulse once, with Composer owning its replacement controls', t => {
  const dom = new JSDOM(`<html data-bb-chat-ui-root-device="phone"><body><form data-promptbox>
    <button type="button" aria-label="Prompt actions"><svg></svg></button>
    <button type="button" aria-label="Start voice input"><svg></svg></button>
    <button type="button" aria-label="Provider, model and reasoning (⇧ ⌘ M)"><svg></svg></button>
    <button type="button" aria-label="Send options"><svg></svg></button>
    <button type="button" aria-label="Prompt actions" disabled></button>
    <button type="button" aria-label="Start voice input" aria-disabled="true"></button>
    <button type="button" aria-label="Provider, model and reasoning" aria-busy="true"></button>
  </form><form data-bb-chat-ui-fluid-composer><button type="button" aria-label="Prompt actions">Composer</button></form>
  <button aria-label="Prompt actions">Unrelated</button></body></html>`);
  const original = {Element: globalThis.Element, HTMLElement: globalThis.HTMLElement, HTMLButtonElement: globalThis.HTMLButtonElement};
  Object.assign(globalThis, {Element: dom.window.Element, HTMLElement: dom.window.HTMLElement, HTMLButtonElement: dom.window.HTMLButtonElement});
  t.after(() => {Object.assign(globalThis, original); dom.window.close();});
  const messages: unknown[] = [];
  Object.assign(dom.window, {bb: {native: {capabilities: ['haptic'], post: (m: unknown) => messages.push(m)}}});
  const listeners = new Map<string, (e: Event) => void>();
  const d = {body: null, documentElement: dom.window.document.documentElement, defaultView: dom.window,
    addEventListener: (type: string, fn: (e: Event) => void) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type)} as unknown as Document;
  const stop = injectSendHaptic(d); t.after(stop);
  const controls = [...dom.window.document.querySelectorAll<HTMLButtonElement>('[data-promptbox] button:not([disabled]):not([aria-disabled]):not([aria-busy])')];
  let now = 1000;
  t.mock.method(dom.window.performance, 'now', () => now);
  let actions = 0;
  for (const [i, button] of controls.entries()) {
    const target = button.querySelector('svg')!;
    button.addEventListener('click', () => actions++);
    listeners.get('pointerup')!({target, pointerType: 'touch', isPrimary: true} as unknown as Event);
    listeners.get('click')!({target, isTrusted: true} as unknown as Event);
    assert.equal(messages.length, i + 1, 'a touch compatibility click adds one pulse');
    button.click();
    listeners.get('click')!({target, isTrusted: false} as unknown as Event);
    assert.equal(messages.length, i + 1, 'forwarded synthetic clicks stay quiet');
  }
  assert.equal(actions, 4, 'native click callbacks remain intact');
  assert.deepEqual(messages, Array(4).fill({type: 'haptic', kind: 'selection'}));
  for (const target of dom.window.document.querySelectorAll('button[disabled],button[aria-disabled],button[aria-busy],body > button,[data-bb-chat-ui-fluid-composer] button')) {
    listeners.get('click')!({target, isTrusted: true} as unknown as Event);
  }
  assert.equal(messages.length, 4);
  listeners.get('click')!({target: controls[0], isTrusted: true, detail: 0} as unknown as Event);
  assert.equal(messages.length, 4, 'rapid repeat on the same button stays quiet');
  now += 400;
  listeners.get('pointerdown')!({target: controls[0], isTrusted: true, button: 0, pointerId: 7, pointerType: 'touch', isPrimary: false} as unknown as Event);
  listeners.get('click')!({target: controls[0], isTrusted: true, detail: 1, pointerId: 7, pointerType: 'touch', isPrimary: false} as unknown as Event);
  assert.equal(messages.length, 4, 'secondary touch stays quiet');
  listeners.get('pointerdown')!({target: controls[0], isTrusted: true, button: 0, pointerId: 8, pointerType: 'touch', isPrimary: true} as unknown as Event);
  listeners.get('click')!({target: controls[0], isTrusted: true, detail: 1, pointerId: 8, pointerType: 'touch', isPrimary: false} as unknown as Event);
  assert.equal(messages.length, 5, 'the click from a primary touch still pulses after release');
  now += 400;
  listeners.get('click')!({target: controls[0], isTrusted: true, detail: 0} as unknown as Event);
  assert.equal(messages.length, 6, 'keyboard and assistive activation also pulse once');
  dom.window.document.documentElement.setAttribute('data-bb-chat-ui-root-device', 'desktop');
  listeners.get('click')!({target: controls[1], isTrusted: true} as unknown as Event);
  assert.equal(messages.length, 6, 'desktop stays unchanged');
  dom.window.document.documentElement.setAttribute('data-bb-chat-ui-root-device', 'phone');
  Object.assign(dom.window, {bb: {native: {capabilities: [], post: (m: unknown) => messages.push(m)}}});
  listeners.get('click')!({target: controls[2], isTrusted: true} as unknown as Event);
  assert.equal(messages.length, 6, 'capability is required');
  stop(); assert.equal(listeners.size, 0);
});
