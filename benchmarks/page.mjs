import plugin from "subject/app.tsx";
import { publishDiffData, publishInfoData } from "subject/lib/composer-data.ts";

const list = document.querySelector("[data-timeline-items]");
const diff = document.querySelector("[data-bb-chat-ui-head-diff]");
const info = document.querySelector("[data-bb-chat-ui-info-settings]");
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
async function settle() {
  await frame();
  await frame();
  await frame();
}

function rows(start, length) {
  const template = document.createElement("template");
  template.innerHTML = Array.from({ length }, (_, offset) => {
    const id = start + offset;
    if (id % 2) return `<div data-timeline-row-id="row:assistant:${id}">
      <div data-markdown-preview><p>작업 내용을 요약했습니다. 관련 코드와 바뀐 파일을 확인했습니다.</p>
      ${id % 5 === 0 ? '<div class="bg-surface-recessed rounded-md"><div data-clipboard-ignore><span>typescript</span></div><pre>const status = "ready";</pre></div>' : ""}
      </div></div>`;
    const resource = JSON.stringify({ kind: "path", entryKind: "file", label: `src/file-${id}.ts` });
    return `<div data-timeline-row-id="row:user:${id}"><div data-message-column>
      <div class="group/message ml-auto"><div class="flex"><div class="rounded-xl">
      <div class="break-words">이 파일을 검토해 줘. <span class="prompt-mention-pill" data-prompt-mention-resource='${resource}'><span class="truncate">file-${id}.ts</span></span></div>
      ${id % 4 === 0 ? `<div class="mt-2 space-y-2"><div class="flex"><a href="#file">report-${id}.txt</a></div></div>` : ""}
      </div></div></div></div></div>`;
  }).join("");
  return template.content;
}

function snapshot(step) {
  const files = Array.from({ length: 600 }, (_, index) => ({
    path: `packages/feature-${index % 20}/source-file-${index}.ts`,
    status: index % 4 ? "M" : "A",
    insertions: index === 0 ? step : 10,
    deletions: 2,
  }));
  const commits = Array.from({ length: 80 }, (_, index) => {
    const sha = index.toString(16).padStart(40, "0");
    return { sha, shortSha: sha.slice(-7), subject: `변경 사항 검토 ${index}`, authoredAt: index };
  });
  return { threadId: "review", state: "ready", summary: {
    insertions: 5990 + step, deletions: 1200, files: files.length, branch: "feature/review",
    presentation: { mode: "working", visible: true, branch: "feature/review", branchLabel: null, label: `+${5990 + step} −1200 · 600 files` },
    detail: { branch: "feature/review", basis: "HEAD 대비 미커밋 변경", baseRef: "origin/main", files, commits, commitKind: "pr", commitCount: 80 },
  } };
}

const availableScripts = [];
const registration = {
  slots: { experimental_appOverlay() {}, settingsSection() {} },
  composer: { customize() {} },
  experimental_icons: { register() {} },
  contentScripts: { register(script) { availableScripts.push(script); } },
};
plugin.setup(registration);

const trigger = '[data-bb-chat-ui-info-trigger="diff"]';
const toggle = '[data-bb-chat-ui-info-diff-toggle="files"]';
const fileRows = '[data-bb-chat-ui-info-diff-file]:not([hidden])';
const check = (condition, message) => { if (!condition) throw new Error(message); };
function click(selector) {
  const node = document.querySelector(selector);
  check(node instanceof HTMLButtonElement, selector);
  node.click();
}
function ready(step) {
  publishDiffData(diff, snapshot(step));
}
async function mount() {
  for (const script of availableScripts) script.mount();
  await settle();
}
const actions = {
  mount,
  history: async () => { list.prepend(history); await settle(); },
  stream: async () => {
    for (const chunk of chunks) {
      response.lastElementChild.append(chunk);
      await frame();
    }
    await settle();
  },
  diffOpen: async () => { click(trigger); await settle(); },
  diffExpand: async () => { click(toggle); await settle(); },
  diffRefresh: async () => {
    for (const update of updates) {
      publishDiffData(diff, update);
      await settle();
    }
  },
};
const checks = {
  mount: () => check(document.querySelector(trigger)?.textContent.includes("600"), "Code Diff pill is ready"),
  history: () => check(list.childElementCount === 220 && list.querySelectorAll("[data-bb-chat-ui-attach-bubble]").length === 55, "History and attachments are decorated"),
  stream: () => check(response.lastElementChild.childElementCount === 16 && response.textContent.includes("chunk 16"), "Streaming output is complete"),
  diffOpen: () => check(document.querySelectorAll(fileRows).length === 5, "Diff opens with five visible files"),
  diffExpand: () => check(document.querySelectorAll(fileRows).length === 600, "All files are visible after expansion"),
  diffRefresh: () => check(document.querySelector(trigger)?.textContent.includes("5994") &&
    document.querySelector(fileRows)?.textContent.includes("+4") && document.querySelectorAll(fileRows).length === 5,
    "Open Diff shows the latest file stats and stays folded"),
};
let history, response, chunks, updates;
window.prepare = async (scenario, version) => {
  document.querySelector("#version").textContent = `검증 커밋 ${version}`;
  list.append(rows(160, 60));
  publishInfoData(info, { settings: {}, children: [], parent: null });
  ready(1);
  if (scenario !== "mount") await mount();
  if (scenario === "history") history = rows(0, 160);
  if (scenario === "stream") {
    response = document.createElement("div");
    response.setAttribute("data-timeline-row-id", "live:assistant:221");
    response.innerHTML = '<div data-markdown-preview></div>';
    list.append(response);
    chunks = Array.from({ length: 16 }, (_, index) => {
      const template = document.createElement("template");
      template.innerHTML = index % 4 === 0
        ? `<div class="bg-surface-recessed rounded-md"><div data-clipboard-ignore><span>typescript</span></div><pre>/* chunk ${index + 1} */</pre></div>`
        : `<p>chunk ${index + 1} · 진행 중인 변경 사항입니다.</p>`;
      return template.content.firstElementChild;
    });
  }
  if (scenario === "diffExpand" || scenario === "diffRefresh") await actions.diffOpen();
  if (scenario === "diffRefresh") updates = [2, 3, 4].map(snapshot);
  await settle();
};
window.runScenario = name => actions[name]();
window.checkScenario = name => checks[name]();
