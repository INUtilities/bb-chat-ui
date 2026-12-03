export const scenarios = {
  mount: "최근 메시지 60개와 컴포저 처음 표시",
  history: "파일 첨부가 섞인 이전 메시지 160개 불러오기",
  stream: "코드가 포함된 응답을 16번에 나눠 표시",
  diffOpen: "변경 파일 600개와 커밋 80개가 있는 Diff 열기",
  diffExpand: "변경 파일 목록 전체 펼치기",
  diffRefresh: "열린 Diff에 새 작업트리 상태 3회 반영",
};

export const fixture = `<!doctype html><html lang="ko" data-bb-chat-ui-root-device="desktop"
data-bb-chat-ui-root-viewport="wide" data-bb-chat-ui-root-hit-target="small">
<meta charset="utf-8"><title>Chat UI 성능 검수</title>
<style>
:root { color-scheme: light; --background:Canvas; --foreground:CanvasText; --popover:Canvas;
  --muted-foreground:GrayText; --subtle-foreground:GrayText; --border:ButtonBorder; --surface-recessed:ButtonFace;
  --surface-raised:Canvas; --border-seam:var(--border); --ring:Highlight; --radius:12px; }
body { margin:0; font: 14px/1.5 system-ui; color:var(--foreground); background:var(--background); }
#version { padding:8px 16px; background:var(--surface-recessed); }
[data-thread-window] { max-width:950px; margin:auto; padding:0 16px; }
[data-timeline-items] { height:440px; overflow:auto; }
[data-timeline-row-id] { margin-block:6px; }
.ml-auto { margin-inline-start:auto; max-width:75%; }
.rounded-xl { border-radius:12px; background:var(--surface-recessed); padding:8px; }
form { padding:12px; border-radius:18px; }
button { font:inherit; }
[hidden] { display:none !important; }
</style>
<div id="version"></div>
<main data-thread-window><div data-timeline-items></div>
<footer data-scroll-footer><div class="chat-prompt-box"><div data-promptbox-shell>
<div class="grid">
<span hidden data-bb-chat-ui-info-settings></span>
<span hidden data-bb-chat-ui-head-diff></span>
<section aria-label="Thread context before sending"><button id="thread-prompt-banner-git-toggle">Code Diff</button></section>
</div>
<div data-follow-up-composer-anchor><div data-follow-up-composer>
<form data-promptbox><div data-promptbox-editor-scroll><div data-promptbox-editor-content>
<div class="ProseMirror" contenteditable="true"><p>변경 사항을 확인해 줘.</p></div>
</div></div><button type="button">전송</button></form></div></div></div></div></footer></main>`;
