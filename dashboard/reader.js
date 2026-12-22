const $ = selector => document.querySelector(selector);
const query = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
const token = fragment.get("token") || sessionStorage.getItem("qingtian-token");
if (token) sessionStorage.setItem("qingtian-token", token);
if (fragment.has("token")) {
  const anchor = fragment.get("anchor");
  history.replaceState(null, "", location.pathname + location.search + (anchor ? `#${encodeURIComponent(anchor)}` : ""));
}
const file = query.get("path");
const scrollKey = `qingtian-read:${file}`;
let sequence = 0;
let scrollSpyCleanup = null;

const CALLOUT_META = {
  NOTE: { type: "note", label: "说明", icon: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>' },
  TIP: { type: "tip", label: "提示", icon: '<path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z"/>' },
  IMPORTANT: { type: "important", label: "重要", icon: '<path d="M12 3 3 9l9 6 9-6-9-6ZM3 15l9 6 9-6"/>' },
  WARNING: { type: "warning", label: "注意", icon: '<path d="M12 4 3 20h18L12 4Zm0 6v4m0 3h.01"/>' },
  CAUTION: { type: "caution", label: "警告", icon: '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><path d="M12 8v4m0 4h.01"/>' },
};

async function copy(button, text, original) {
  const icon = button.classList.contains("reader-icon");
  try {
    await navigator.clipboard.writeText(text);
    if (icon) button.title = "已复制";
    else button.textContent = "已复制";
  } catch {
    if (icon) button.title = "复制失败";
    else button.textContent = "复制失败";
  }
  setTimeout(() => { if (icon) button.title = original; else button.textContent = original; }, 1500);
}

function decorateCode() {
  for (const code of $("#document-body").querySelectorAll("pre > code")) {
    const pre = code.parentElement;
    if (!pre || pre.querySelector(".code-bar")) continue;
    const bar = document.createElement("div");
    bar.className = "code-bar";
    const lang = document.createElement("span");
    lang.className = "code-lang";
    lang.textContent = [...code.classList].find(name => name.startsWith("language-"))?.slice(9) || "text";

    const actions = document.createElement("div");
    actions.className = "code-actions";

    const wrapBtn = document.createElement("button");
    wrapBtn.type = "button";
    wrapBtn.className = "code-btn";
    wrapBtn.textContent = "换行";
    wrapBtn.setAttribute("aria-pressed", "false");
    wrapBtn.addEventListener("click", () => {
      const wrapped = pre.dataset.wrap === "true";
      pre.dataset.wrap = wrapped ? "false" : "true";
      wrapBtn.setAttribute("aria-pressed", wrapped ? "false" : "true");
    });

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "code-btn code-copy";
    copyBtn.textContent = "复制";
    copyBtn.addEventListener("click", () => copy(copyBtn, code.textContent, "复制"));

    actions.append(wrapBtn, copyBtn);
    bar.append(lang, actions);
    code.before(bar);
  }
}

function enhanceCallouts() {
  for (const bq of $("#document-body").querySelectorAll("blockquote")) {
    const firstP = bq.querySelector(":scope > p:first-child");
    if (!firstP) continue;
    const match = firstP.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\r?\n|\s+)?/i);
    if (!match) continue;
    const meta = CALLOUT_META[match[1].toUpperCase()];
    if (!meta) continue;
    bq.classList.add("md-callout");
    bq.dataset.callout = meta.type;
    firstP.innerHTML = firstP.innerHTML.slice(match[0].length);
    if (!firstP.textContent.trim() && !firstP.querySelector("img,code")) firstP.remove();
    const title = document.createElement("div");
    title.className = "md-callout-title";
    title.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${meta.icon}</svg><span>${meta.label}</span>`;
    bq.prepend(title);
  }
}

function enhanceTables() {
  for (const table of $("#document-body").querySelectorAll("table")) {
    if (table.parentElement?.classList.contains("md-table-wrap")) continue;
    const wrap = document.createElement("div");
    wrap.className = "md-table-wrap";
    table.before(wrap);
    wrap.append(table);
  }
}

function enhanceTaskLists() {
  for (const cb of $("#document-body").querySelectorAll('li > input[type="checkbox"]')) {
    if (cb.checked) cb.parentElement.dataset.checked = "true";
  }
}

function enhanceExternalLinks() {
  for (const a of $("#document-body").querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") || "";
    if (/^https?:\/\//i.test(href)) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
  }
}

function enhanceHeadingAnchors() {
  for (const h of $("#document-body").querySelectorAll("h1[id],h2[id],h3[id],h4[id]")) {
    if (h.querySelector(".heading-anchor")) continue;
    const a = document.createElement("a");
    a.className = "heading-anchor";
    a.href = `#${encodeURIComponent(h.id)}`;
    a.textContent = "#";
    a.title = "复制此章节链接";
    a.setAttribute("aria-label", `链接到 ${h.textContent.trim()}`);
    a.addEventListener("click", () => {
      const url = new URL(location.href);
      url.hash = encodeURIComponent(h.id);
      navigator.clipboard?.writeText(url.href).catch(() => {});
    });
    h.prepend(a);
  }
}

function renderMeta() {
  const metaEl = $("#document-meta");
  if (!file) { metaEl.hidden = true; return; }
  const text = $("#document-body").textContent || "";
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9_]+/g) || []).length;
  const total = cjk + words;
  const mins = Math.max(1, Math.round(total / 350));
  const name = file.split("/").pop() || file;
  metaEl.replaceChildren();
  const f = document.createElement("span");
  f.className = "doc-meta-file";
  f.textContent = name;
  f.title = file;
  metaEl.append(f);
  if (total > 0) {
    const dot1 = document.createElement("span");
    dot1.className = "doc-meta-dot";
    dot1.textContent = "·";
    const stat = document.createElement("span");
    stat.textContent = `${total.toLocaleString("zh-CN")} 字 · 约 ${mins} 分钟阅读`;
    metaEl.append(dot1, stat);
  }
  metaEl.hidden = false;
}

function buildOutline() {
  if (scrollSpyCleanup) { scrollSpyCleanup(); scrollSpyCleanup = null; }
  const headings = [...$("#document-body").querySelectorAll("h1[id],h2[id],h3[id]")];
  $("#outline-links").replaceChildren();
  $("#rail-links").replaceChildren();
  $("#document-outline").hidden = true;
  const hasOutline = headings.length >= 2;
  $("#outline-toggle").disabled = !hasOutline;
  $("#reader-rail").hidden = !hasOutline;
  if (!hasOutline) return;

  const railLinks = [];
  for (const heading of headings) {
    const text = heading.textContent.replace(/^#\s*/, "").trim();
    const depth = heading.tagName.slice(1);
    const href = `#${encodeURIComponent(heading.id)}`;

    const popLink = document.createElement("a");
    popLink.href = href;
    popLink.textContent = text;
    popLink.dataset.depth = depth;
    $("#outline-links").append(popLink);

    const railLink = document.createElement("a");
    railLink.href = href;
    railLink.textContent = text;
    railLink.dataset.depth = depth;
    railLink.dataset.target = heading.id;
    $("#rail-links").append(railLink);
    railLinks.push({ id: heading.id, el: heading, link: railLink });
  }

  const updateActive = () => {
    const threshold = 96;
    let active = railLinks[0];
    for (const item of railLinks) {
      if (item.el.getBoundingClientRect().top <= threshold) active = item;
      else break;
    }
    for (const item of railLinks) {
      item.link.dataset.active = item === active ? "true" : "false";
    }
  };
  window.addEventListener("scroll", updateActive, { passive: true });
  updateActive();
  scrollSpyCleanup = () => window.removeEventListener("scroll", updateActive);
}

function updateProgress() {
  const bar = $("#reading-progress");
  if (!bar) return;
  const doc = document.documentElement;
  const max = doc.scrollHeight - doc.clientHeight;
  const pct = max > 40 ? Math.min(100, Math.max(0, (scrollY / max) * 100)) : 0;
  bar.style.width = `${pct.toFixed(1)}%`;
}

async function load({refresh = false} = {}) {
  const request = ++sequence;
  const savedScroll = refresh ? scrollY : Number(sessionStorage.getItem(scrollKey) || 0);
  $("#document-status").hidden = false;
  $("#document-status").dataset.error = "false";
  $("#document-status").textContent = "正在读取文档…";
  try {
    const response = await fetch(`/api/read?path=${encodeURIComponent(file)}`, {
      headers: token ? {Authorization: `Bearer ${token}`} : {},
    });
    const result = await response.json();
    if (request !== sequence) return;
    if (!response.ok) throw new Error(result.error || "文档读取失败");
    $("#document-body").innerHTML = result.html;
    enhanceCallouts();
    decorateCode();
    enhanceTables();
    enhanceTaskLists();
    enhanceExternalLinks();
    enhanceHeadingAnchors();
    renderMeta();
    buildOutline();
    $("#document-status").hidden = true;
    document.title = `${file.split("/").pop()} · 文档阅读`;
    let anchor;
    try { anchor = decodeURIComponent(location.hash.slice(1)); } catch { anchor = ""; }
    requestAnimationFrame(() => {
      if (!refresh && anchor) document.getElementById(anchor)?.scrollIntoView();
      else window.scrollTo(0, savedScroll);
      updateProgress();
    });
  } catch (error) {
    if (request !== sequence) return;
    $("#document-status").dataset.error = "true";
    $("#document-status").textContent = `${error.message}\n可检查文件路径后刷新重试。`;
  }
}

$("#reload").addEventListener("click", () => load({refresh: true}));
$("#copy-link").addEventListener("click", event => {
  const url = new URL(location.href);
  if (token) {
    let anchor = "";
    try { anchor = decodeURIComponent(url.hash.slice(1)); } catch {}
    url.hash = new URLSearchParams({token, ...(anchor ? {anchor} : {})}).toString();
  }
  copy(event.currentTarget, url.href, "复制链接");
});
$("#file-form").addEventListener("submit", event => {
  event.preventDefault();
  location.href = `/read?path=${encodeURIComponent($("#file-path").value.trim())}`;
});
window.addEventListener("scroll", updateProgress, { passive: true });
window.addEventListener("pagehide", () => sessionStorage.setItem(scrollKey, String(scrollY)));

function closeTools() {
  $("#tools-menu").hidden = true;
  $("#document-outline").hidden = true;
  $("#tools-toggle").setAttribute("aria-expanded", "false");
}
$("#tools-toggle").addEventListener("click", () => {
  const open = $("#tools-menu").hidden;
  $("#tools-menu").hidden = !open;
  $("#tools-toggle").setAttribute("aria-expanded", String(open));
  if (!open) $("#document-outline").hidden = true;
});
$("#outline-toggle").addEventListener("click", () => {
  $("#document-outline").hidden = !$("#document-outline").hidden;
});
function syncThemeAction() {
  const light = document.documentElement.dataset.theme === "light";
  $("#theme-toggle").dataset.themeOption = light ? "dark" : "light";
  $("#theme-toggle").setAttribute("aria-label", light ? "切换为深色主题" : "切换为浅色主题");
  $("#theme-toggle").title = light ? "切换为深色主题" : "切换为浅色主题";
}
document.addEventListener("click", event => {
  if (!event.target.closest("#document-tools") || event.target.closest("#outline-links a")) closeTools();
  syncThemeAction();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") { closeTools(); $("#tools-toggle").focus(); }
});
syncThemeAction();
if (file) {
  $("#tools-toggle").title = `文档工具 · ${file.split("/").pop()}`;
  load();
} else {
  $("#file-form").hidden = false;
  $("#document-status").textContent = "打开一份 Markdown 或项目源码文件。";
  $("#reload").hidden = true;
  $("#copy-link").hidden = true;
}
