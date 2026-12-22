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
const fontKey = "qingtian-reader-font-size";
let sequence = 0;
let scrollSpyCleanup = null;
let headingEls = [];

const CALLOUT_META = {
  NOTE: { type: "note", label: "说明", icon: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>' },
  TIP: { type: "tip", label: "提示", icon: '<path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z"/>' },
  IMPORTANT: { type: "important", label: "重要", icon: '<path d="M12 3 3 9l9 6 9-6-9-6ZM3 15l9 6 9-6"/>' },
  WARNING: { type: "warning", label: "注意", icon: '<path d="M12 4 3 20h18L12 4Zm0 6v4m0 3h.01"/>' },
  CAUTION: { type: "caution", label: "警告", icon: '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><path d="M12 8v4m0 4h.01"/>' },
};

const DOC_KIND_RULES = [
  [/\.plan\.md$/i, "推进计划"],
  [/\.design\.md$/i, "设计方案"],
  [/\.discussion\.md$/i, "讨论稿"],
  [/\.proposal\.md$/i, "提案"],
  [/\.sop\.md$/i, "SOP 规范"],
  [/\.report\.md$/i, "报告"],
  [/\.research\.md$/i, "研究"],
  [/\.log\.md$/i, "日志"],
  [/\.recurring\.md$/i, "周期合同"],
  [/SKILL\.md$/i, "Skill"],
  [/README\.md$/i, "入口说明"],
  [/AGENTS\.md$/i, "运行规范"],
  [/\/wiki\//i, "稳定知识"],
];

const STATUS_RULES = [
  { tone: "ok", re: /^(已上线|已验证|已完成|已通过|已同步|已推送|已生效|通过|完成|生效|PASS|DONE|OK|active|available|已接入)$/i },
  { tone: "run", re: /^(进行中|开发中|正在做|试用中|推进中|运行中|可用|doing|in[_\s-]?progress|wip)$/i },
  { tone: "wait", re: /^(待核对|待定|待确认|待测|待验证|草稿|讨论中|待接入|未知|未验证|pending|draft|discussion|todo|unknown)$/i },
  { tone: "bad", re: /^(暂停|阻塞|失败|已撤回|已弃用|已停止|拒绝|异常|FAIL|ERROR|blocked|paused|deprecated)$/i },
];

function applyFontSize(size) {
  const clamped = Math.max(13, Math.min(20, Number(size) || 15.5));
  document.body.style.setProperty("--reader-font-size", `${clamped}px`);
  try { localStorage.setItem(fontKey, String(clamped)); } catch {}
  return clamped;
}

function stepFontSize(delta) {
  const current = parseFloat(getComputedStyle(document.body).getPropertyValue("--reader-font-size")) || 15.5;
  applyFontSize(current + delta);
}

try {
  const savedFont = localStorage.getItem(fontKey);
  if (savedFont) applyFontSize(savedFont);
} catch {}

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

function detectDocKind(filePath) {
  if (!filePath) return "文档";
  for (const [re, label] of DOC_KIND_RULES) {
    if (re.test(filePath)) return label;
  }
  return /\.(md|markdown)$/i.test(filePath) ? "Markdown" : "源码";
}

const LANG_LABELS = {
  js: "JavaScript", javascript: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  ts: "TypeScript", typescript: "TypeScript", tsx: "TSX", jsx: "JSX",
  py: "Python", python: "Python",
  sh: "Shell", bash: "Bash", zsh: "Zsh", shell: "Shell",
  json: "JSON", jsonc: "JSONC", yaml: "YAML", yml: "YAML", toml: "TOML",
  md: "Markdown", markdown: "Markdown",
  html: "HTML", xml: "XML", css: "CSS", scss: "SCSS",
  sql: "SQL", go: "Go", rust: "Rust", rs: "Rust",
  diff: "Diff", text: "text", plaintext: "text", txt: "text",
  mermaid: "Mermaid",
};

function formatLangLabel(raw) {
  const key = (raw || "text").toLowerCase();
  return LANG_LABELS[key] || key;
}

function decorateCode() {
  for (const code of $("#document-body").querySelectorAll("pre > code")) {
    const pre = code.parentElement;
    if (!pre || pre.querySelector(".code-bar")) continue;
    const bar = document.createElement("div");
    bar.className = "code-bar";
    const lang = document.createElement("span");
    lang.className = "code-lang";
    const rawLang = [...code.classList].find(name => name.startsWith("language-"))?.slice(9) || "text";
    lang.textContent = formatLangLabel(rawLang);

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
    if (!table.parentElement?.classList.contains("md-table-wrap")) {
      const wrap = document.createElement("div");
      wrap.className = "md-table-wrap";
      table.before(wrap);
      wrap.append(table);
      const syncScroll = () => {
        wrap.toggleAttribute("data-scroll-right", wrap.scrollWidth - wrap.clientWidth - wrap.scrollLeft > 2);
      };
      wrap.addEventListener("scroll", syncScroll, { passive: true });
      requestAnimationFrame(syncScroll);
    }

    // Semantic status pills for concise standalone table cells
    for (const td of table.querySelectorAll("tbody td")) {
      if (td.children.length > 0) continue;
      const text = (td.textContent || "").trim();
      if (!text || text.length > 14) continue;
      const matched = STATUS_RULES.find(r => r.re.test(text));
      if (!matched) continue;
      const pill = document.createElement("span");
      pill.className = "md-status-pill";
      pill.dataset.tone = matched.tone;
      pill.textContent = text;
      td.replaceChildren(pill);
    }
  }
}

function enhanceTaskLists() {
  for (const cb of $("#document-body").querySelectorAll('li > input[type="checkbox"]')) {
    if (cb.checked) cb.parentElement.dataset.checked = "true";
  }
}

function enhanceLinks() {
  for (const a of $("#document-body").querySelectorAll("a[href]")) {
    if (a.classList.contains("heading-anchor")) continue;
    const href = a.getAttribute("href") || "";
    if (/^https?:\/\//i.test(href)) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.classList.add("link-ext");
    } else if (href.startsWith("/read?path=")) {
      a.classList.add("link-doc");
    } else if (href.startsWith("#")) {
      a.classList.add("link-anchor");
    }
  }
}

function enhanceImages() {
  const box = $("#lightbox");
  const imgEl = $("#lightbox-img");
  for (const img of $("#document-body").querySelectorAll("img")) {
    img.addEventListener("click", () => {
      imgEl.src = img.currentSrc || img.src;
      imgEl.alt = img.alt || "";
      box.hidden = false;
    });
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

function renderMeta(headings) {
  const metaEl = $("#document-meta");
  if (!file) { metaEl.hidden = true; return; }
  const text = $("#document-body").textContent || "";
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = (text.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9_]+/g) || []).length;
  const total = cjk + words;
  const mins = Math.max(1, Math.round(total / 350));
  const name = file.split("/").pop() || file;
  const dateMatch = name.match(/(\d{4}-\d{2}-\d{2})/);
  const tableCount = $("#document-body").querySelectorAll("table").length;
  const codeCount = $("#document-body").querySelectorAll("pre").length;

  metaEl.replaceChildren();
  const row = document.createElement("div");
  row.className = "doc-meta-row";

  const kind = document.createElement("span");
  kind.className = "doc-kind-badge";
  kind.textContent = detectDocKind(file);
  row.append(kind);

  const f = document.createElement("span");
  f.className = "doc-meta-file";
  f.textContent = name;
  f.title = file;
  row.append(f);

  if (dateMatch) {
    const d = document.createElement("span");
    d.className = "doc-meta-date";
    d.textContent = dateMatch[1];
    row.append(d);
  }

  const stats = [];
  if (total > 0) stats.push(`${total.toLocaleString("zh-CN")} 字`, `约 ${mins} 分钟`);
  if (tableCount > 0) stats.push(`${tableCount} 张表`);
  if (codeCount > 0) stats.push(`${codeCount} 段代码`);
  if (stats.length) {
    const dot = document.createElement("span");
    dot.className = "doc-meta-dot";
    dot.textContent = "·";
    const s = document.createElement("span");
    s.textContent = stats.join(" · ");
    row.append(dot, s);
  }
  metaEl.append(row);

  // Quick-jump section chips for H2 headings (clean scan path)
  const h2s = headings.filter(h => h.tagName === "H2").slice(0, 10);
  if (h2s.length >= 2) {
    const chips = document.createElement("div");
    chips.className = "doc-quick-chips";
    for (const h of h2s) {
      const c = document.createElement("a");
      c.className = "doc-chip";
      c.href = `#${encodeURIComponent(h.id)}`;
      c.textContent = h.textContent.replace(/^#\s*/, "").trim();
      chips.append(c);
    }
    metaEl.append(chips);
  }

  metaEl.hidden = false;
}

function buildOutline() {
  if (scrollSpyCleanup) { scrollSpyCleanup(); scrollSpyCleanup = null; }
  const headings = [...$("#document-body").querySelectorAll("h1[id],h2[id],h3[id]")];
  headingEls = headings;
  $("#outline-links").replaceChildren();
  $("#rail-links").replaceChildren();
  $("#document-outline").hidden = true;
  const hasOutline = headings.length >= 2;
  $("#outline-toggle").disabled = !hasOutline;
  $("#reader-rail").hidden = !hasOutline;
  renderMeta(headings);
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
    let activeIdx = 0;
    for (let i = 0; i < railLinks.length; i++) {
      if (railLinks[i].el.getBoundingClientRect().top <= threshold) activeIdx = i;
      else break;
    }
    railLinks.forEach((item, i) => {
      item.link.dataset.active = i === activeIdx ? "true" : "false";
      item.link.dataset.read = i < activeIdx ? "true" : "false";
    });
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

function jumpHeading(dir) {
  if (!headingEls.length) return;
  let cur = 0;
  for (let i = 0; i < headingEls.length; i++) {
    if (headingEls[i].getBoundingClientRect().top <= 104) cur = i;
    else break;
  }
  const next = Math.max(0, Math.min(headingEls.length - 1, cur + dir));
  headingEls[next].scrollIntoView({ behavior: "smooth" });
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
    enhanceLinks();
    enhanceImages();
    enhanceHeadingAnchors();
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
$("#font-dec").addEventListener("click", () => stepFontSize(-1));
$("#font-inc").addEventListener("click", () => stepFontSize(1));
$("#rail-font-dec").addEventListener("click", () => stepFontSize(-1));
$("#rail-font-inc").addEventListener("click", () => stepFontSize(1));
$("#rail-top").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
$("#lightbox").addEventListener("click", () => { $("#lightbox").hidden = true; });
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
  $("#theme-toggle").title = light ? "切换为深色主题 (T)" : "切换为浅色主题 (T)";
}
document.addEventListener("click", event => {
  if (!event.target.closest("#document-tools") || event.target.closest("#outline-links a")) closeTools();
  syncThemeAction();
});
document.addEventListener("keydown", event => {
  const inInput = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if (event.key === "Escape") {
    if (!$("#lightbox").hidden) { $("#lightbox").hidden = true; return; }
    closeTools();
    $("#tools-toggle").focus();
    return;
  }
  if (inInput || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === "t" || event.key === "T") { $("#theme-toggle").click(); syncThemeAction(); }
  else if (event.key === "o" || event.key === "O") {
    if (!$("#outline-toggle").disabled) {
      $("#tools-menu").hidden = false;
      $("#tools-toggle").setAttribute("aria-expanded", "true");
      $("#document-outline").hidden = !$("#document-outline").hidden;
    }
  } else if (event.key === "[") jumpHeading(-1);
  else if (event.key === "]") jumpHeading(1);
  else if (event.key === "+" || event.key === "=") stepFontSize(1);
  else if (event.key === "-") stepFontSize(-1);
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
