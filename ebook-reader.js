const SUPABASE_URL = "https://ipylqxcmajrwtvvmrvfy.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlweWxxeGNtYWpyd3R2dm1ydmZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5OTM2ODMsImV4cCI6MjA5MzU2OTY4M30.v0s8RWMeMwqHGdL_1qey--PQGq67x0ltTojSxfV7T3M";

const FONT_SIZE_KEY = "blog.ebookFontSize";
const EDITOR_DRAFT_PREFIX = "blog.editorDraft.posts.";
const BOOKMARK_KEY_PREFIX = "blog.ebookBookmark.";
const BOOKMARK_COOKIE_PREFIX = "blog_ebook_bookmark_";
const TREE_STORAGE_PREFIX = "blog.categoryTree.";
const SIDEBAR_COLLAPSED_KEY = "blog.ebookSidebarCollapsed";
const OPACITY_KEY = "blog.ebookToolbarOpacity";
const READER_LOCATION_KEY_PREFIX = "blog.ebookLocation.";
const SWIPE_MIN_DISTANCE = 48;
const SWIPE_DOMINANCE_RATIO = 1.25;

const state = {
  session: null,
  id: "",
  tree: [],
  posts: [],
  folderDirectPosts: new Map(),
  folderSubtreePosts: new Map(),
  folderInfo: new Map(),
  folders: [],
  activeFolderId: "",
  activePosts: [],
  postIndex: 0,
  pageIndex: 0,
  pageCount: 1,
  pageStep: 0,
  fontSize: clampFontSize(Number.parseInt(localStorage.getItem(FONT_SIZE_KEY) || "12", 10)),
  pendingLastPage: false,
  pendingPageIndex: null,
  pendingSearchQuery: "",
  pendingSearchOccurrence: 0,
  bookmarks: [],
  remoteBookmarkSupported: true,
  readerLoaded: false,
  loadedPostBodies: new Set(),
  folderLoadGeneration: 0,
  sidebarCollapsed: localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true",
  opacity: Math.min(100, Math.max(0, Number(localStorage.getItem(OPACITY_KEY) ?? 100))),
};

let swipeState = null;
let searchRenderTimer = 0;
let searchIndexWarmGeneration = 0;
let paginationFrame = 0;
let paginationResizeTimer = 0;
const ebookSearchTextCache = new WeakMap();

const els = {
  brandTitle: document.querySelector("[data-brand-title]"),
  initials: document.querySelectorAll("[data-blog-initial]"),
  owner: document.querySelector("[data-ebook-owner]"),
  back: document.querySelector("[data-ebook-back]"),
  sidebarToggle: document.querySelector("[data-ebook-sidebar-toggle]"),
  folderOpen: document.querySelector("[data-ebook-folder-open]"),
  bookmarkManage: document.querySelector("[data-ebook-bookmark-manage]"),
  bookmarkDialog: document.querySelector("[data-ebook-bookmark-dialog]"),
  bookmarkClose: document.querySelector("[data-ebook-bookmark-close]"),
  bookmarkDetails: document.querySelector("[data-ebook-bookmark-details]"),
  bookmarkDialogActions: document.querySelector("[data-ebook-bookmark-dialog-actions]"),
  bookmarkResume: document.querySelector("[data-ebook-bookmark-resume]"),
  bookmarkClear: document.querySelector("[data-ebook-bookmark-clear]"),
  search: document.querySelector("[data-ebook-search]"),
  searchDialog: document.querySelector("[data-ebook-search-dialog]"),
  searchClose: document.querySelector("[data-ebook-search-close]"),
  searchQuery: document.querySelector("[data-ebook-search-query]"),
  searchState: document.querySelector("[data-ebook-search-state]"),
  searchResults: document.querySelector("[data-ebook-search-results]"),
  write: document.querySelector("[data-ebook-write]"),
  edit: document.querySelector("[data-ebook-edit]"),
  opacityControl: document.querySelector("[data-ebook-opacity-control]"),
  opacityToggle: document.querySelector("[data-ebook-opacity-toggle]"),
  opacityPopover: document.querySelector("[data-ebook-opacity-popover]"),
  opacityInput: document.querySelector("[data-ebook-opacity]"),
  opacityValue: document.querySelector("[data-ebook-opacity-value]"),
  folderDialog: document.querySelector("[data-ebook-folder-dialog]"),
  folderClose: document.querySelector("[data-ebook-folder-close]"),
  folderSelect: document.querySelector("[data-ebook-folder-select]"),
  folderList: document.querySelector("[data-ebook-folder-list]"),
  selectedFolder: document.querySelector("[data-ebook-selected-folder]"),
  selectedFolderName: document.querySelector("[data-ebook-selected-folder-name]"),
  selectedFolderPath: document.querySelector("[data-ebook-selected-folder-path]"),
  postList: document.querySelector("[data-ebook-post-list]"),
  folderPath: document.querySelector("[data-ebook-folder-path]"),
  title: document.querySelector("[data-ebook-title]"),
  stage: document.querySelector("[data-ebook-stage]"),
  content: document.querySelector("[data-ebook-content]"),
  prevPage: document.querySelector("[data-ebook-prev-page]"),
  nextPage: document.querySelector("[data-ebook-next-page]"),
  prevPost: document.querySelector("[data-ebook-prev-post]"),
  nextPost: document.querySelector("[data-ebook-next-post]"),
  progress: document.querySelector("[data-ebook-progress]"),
  position: document.querySelector("[data-ebook-position]"),
  fontDown: document.querySelector("[data-ebook-font-down]"),
  fontUp: document.querySelector("[data-ebook-font-up]"),
  fontSize: document.querySelector("[data-ebook-font-size]"),
  bookmark: document.querySelector("[data-ebook-bookmark]"),
  message: document.querySelector("[data-ebook-message]"),
};

function clampFontSize(value) {
  return Math.min(28, Math.max(12, Number(value) || 12));
}

function applyReaderOpacity(value = state.opacity) {
  const numericValue = Number(value);
  state.opacity = Number.isFinite(numericValue) ? Math.min(100, Math.max(0, numericValue)) : 100;
  document.documentElement.style.setProperty("--ebook-toolbar-opacity", String(state.opacity / 100));
  if (els.opacityInput) els.opacityInput.value = String(state.opacity);
  if (els.opacityValue) els.opacityValue.value = `${state.opacity}%`;
  localStorage.setItem(OPACITY_KEY, String(state.opacity));
}

function setOpacityPopover(open) {
  if (!els.opacityPopover || !els.opacityToggle) return;
  els.opacityPopover.hidden = !open;
  els.opacityToggle.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("is-ebook-opacity-open", open);
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function decodeHtmlEntities(value = "") {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = String(value);
  return textarea.value;
}

function hasHtmlMarkup(value = "") {
  return /<\/?[a-z][\s\S]*>/i.test(String(value));
}

function plainTextToHtml(value = "") {
  return (
    String(value || "")
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean)
      .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
      .join("") || "<p></p>"
  );
}

function readerNodeHasVisibleContent(node) {
  if (!(node instanceof HTMLElement)) return false;
  const text = String(node.textContent || "").replace(/[\u00a0\u200b]/g, "").trim();
  return Boolean(text || node.querySelector("img, video, audio, table, canvas, svg, iframe, hr, pre, code"));
}

function markReaderEmptyBlock(node) {
  node.removeAttribute("style");
  node.removeAttribute("class");
  node.removeAttribute("width");
  node.removeAttribute("height");
  node.dataset.readerEmptyBlock = "true";
  node.innerHTML = "<br>";
}

function getReadableTextWithBreaks(node) {
  const clone = node.cloneNode(true);
  clone.querySelectorAll("br").forEach((breakNode) => {
    breakNode.replaceWith("\n");
  });
  return String(clone.textContent || "")
    .replace(/\u00a0/g, " ")
    .replace(/\u200b/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

function splitReadableText(text = "") {
  const normalized = String(text || "")
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!normalized) return [];

  const lines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 1) return lines;

  const sentences =
    normalized.match(/[^.!?。！？…]+(?:[.!?。！？…]+(?:["'”’」』]+)?|$)/g) || [normalized];
  const parts = [];
  let chunk = "";

  sentences.forEach((sentence) => {
    const next = sentence.trim();
    if (!next) return;
    const candidate = chunk ? `${chunk} ${next}` : next;
    if (chunk && candidate.length > 180) {
      parts.push(chunk);
      chunk = next;
      return;
    }
    chunk = candidate;
  });

  if (chunk) parts.push(chunk);
  if (parts.length > 1 || normalized.length <= 220) return parts.length ? parts : [normalized];

  const fallbackParts = [];
  let fallbackChunk = "";
  normalized.split(/\s+/).forEach((word) => {
    if (!word) return;
    const candidate = fallbackChunk ? `${fallbackChunk} ${word}` : word;
    if (fallbackChunk && candidate.length > 180) {
      fallbackParts.push(fallbackChunk);
      fallbackChunk = word;
      return;
    }
    fallbackChunk = candidate;
  });
  if (fallbackChunk) fallbackParts.push(fallbackChunk);
  return fallbackParts.length > 1 ? fallbackParts : [normalized];
}

function normalizeEbookReadableBlocks(fragment) {
  fragment.querySelectorAll("p, div, blockquote").forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (!readerNodeHasVisibleContent(node)) return;
    if (node.closest(".ebook-content-title")) return;
    if (node.querySelector("p, div, blockquote, ul, ol, table, img, video, audio, pre, code, hr")) return;

    const text = getReadableTextWithBreaks(node);
    if (text.length < 260 && !/\n/.test(text)) return;

    const parts = splitReadableText(text);
    if (parts.length <= 1) return;

    const tagName = node.tagName.toLowerCase() === "blockquote" ? "blockquote" : "p";
    const replacement = parts.map((part) => {
      const paragraph = document.createElement(tagName);
      paragraph.textContent = part;
      return paragraph;
    });
    node.replaceWith(...replacement);
  });
}

function limitReaderBlankLines(fragment) {
  const parents = [fragment, ...fragment.querySelectorAll("*")];

  parents.forEach((parent) => {
    let blankBreakCount = 0;
    [...parent.childNodes].forEach((node) => {
      const isWhitespace = node.nodeType === Node.TEXT_NODE && !String(node.textContent || "").trim();
      const isBreak = node instanceof HTMLBRElement;

      if (isBreak) {
        blankBreakCount += 1;
        if (blankBreakCount > 1) node.remove();
        return;
      }

      if (!isWhitespace) blankBreakCount = 0;
    });

    let blankBlockCount = 0;
    [...parent.children].forEach((node) => {
      if (!(node instanceof HTMLElement) || !node.hasAttribute("data-reader-empty-block")) {
        blankBlockCount = 0;
        return;
      }

      blankBlockCount += 1;
      if (blankBlockCount > 1) {
        node.remove();
        return;
      }

      const previous = node.previousElementSibling;
      if (previous instanceof HTMLElement) previous.classList.add("ebook-before-empty-line");
    });
  });
}

function normalizeReaderFragment(fragment) {
  fragment.querySelectorAll("*").forEach((node) => {
    if (!(node instanceof HTMLElement)) return;

    const writingMode = node.style.getPropertyValue("writing-mode");
    if (/vertical|sideways/i.test(writingMode)) {
      node.style.removeProperty("writing-mode");
      node.style.removeProperty("text-orientation");
      node.style.removeProperty("transform");
    }

    if (!readerNodeHasVisibleContent(node)) {
      node.style.removeProperty("background");
      node.style.removeProperty("background-color");
      node.style.removeProperty("box-shadow");
      node.style.removeProperty("border");
    }
  });

  fragment.querySelectorAll("p, div, li, blockquote").forEach((node) => {
    if (node instanceof HTMLElement && !readerNodeHasVisibleContent(node)) {
      markReaderEmptyBlock(node);
    }
  });

  fragment.querySelectorAll("span").forEach((node) => {
    if (node instanceof HTMLElement && !readerNodeHasVisibleContent(node)) {
      node.remove();
    }
  });

  limitReaderBlankLines(fragment);
  normalizeEbookReadableBlocks(fragment);
}

function cleanHtml(html = "") {
  const template = document.createElement("template");
  template.innerHTML = String(html || "");
  template.content.querySelectorAll("script, style, iframe, object, embed, link, meta").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((node) => {
    [...node.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || "").trim().toLowerCase();
      if (name.startsWith("on")) node.removeAttribute(attr.name);
      if ((name === "href" || name === "src") && value.startsWith("javascript:")) node.removeAttribute(attr.name);
    });
  });
  normalizeReaderFragment(template.content);
  return template.innerHTML;
}

function getPostHtml(post = {}) {
  const body = decodeHtmlEntities(post.body || "");
  return cleanHtml(hasHtmlMarkup(body) ? body : plainTextToHtml(body));
}

function getSessionId(session) {
  return window.blogSession?.getId?.(session) || "";
}

async function getFreshSession() {
  try {
    return (await window.blogSession?.refresh?.()) || state.session;
  } catch {
    return state.session;
  }
}

async function requestRest(path, token, options = {}, retry = true) {
  const session = await getFreshSession();
  const requestToken = session?.access_token || token || SUPABASE_ANON_KEY;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${requestToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload?.message || "데이터를 불러오지 못했습니다.";
    if (retry && /jwt expired|invalid jwt|expired/i.test(message)) {
      await window.blogSession?.refresh?.();
      return requestRest(path, token, options, false);
    }
    throw new Error(message);
  }
  return payload;
}

function isMissingBookmarkColumnError(error) {
  return /ebook_bookmark|column|schema cache|could not find/i.test(String(error?.message || error || ""));
}

function normalizeTreeNode(node = {}) {
  const type = node.type === "folder" ? "folder" : "category";
  return {
    id: node.id || `${type}-${Math.random().toString(16).slice(2)}`,
    type,
    label: String(node.label || (type === "folder" ? "폴더" : "카테고리")).trim(),
    filterCategory: type === "category" ? node.filterCategory || node.label || "전체" : "",
    children: Array.isArray(node.children) ? node.children.map(normalizeTreeNode) : [],
  };
}

function getReaderTreeStorageKey() {
  return `${TREE_STORAGE_PREFIX}posts.${state.id || "guest"}`;
}

function getCachedReaderTree() {
  try {
    const cached = JSON.parse(localStorage.getItem(getReaderTreeStorageKey()) || "null");
    const nodes = Array.isArray(cached) ? cached : cached?.nodes;
    return Array.isArray(nodes) ? nodes.map(normalizeTreeNode) : [];
  } catch {
    return [];
  }
}

function cacheReaderTree(tree = []) {
  if (!state.id || !Array.isArray(tree) || tree.length === 0) return;
  try {
    localStorage.setItem(
      getReaderTreeStorageKey(),
      JSON.stringify({ nodes: tree, savedAt: new Date().toISOString() })
    );
  } catch {
    // The remote tree remains the primary copy when local storage is unavailable.
  }
}

function normalizePost(post = {}) {
  return {
    id: String(post.id || ""),
    title: post.title || "제목 없는 글",
    body: post.body || "",
    category: post.category || "전체",
    folder_id: post.folder_id || "",
    folder_name: post.folder_name || post.folder || "",
    folder_path: post.folder_path || "",
    published: post.published !== false,
    published_at: post.published_at || post.created_at || "",
    created_at: post.created_at || post.published_at || "",
    author: post.author || "",
    login_id: post.login_id || "",
    user_id: post.user_id || "",
    is_draft: Boolean(post.is_draft),
  };
}

function getReaderDraftPosts() {
  if (!state.id) return [];
  const prefix = `${EDITOR_DRAFT_PREFIX}${state.id}.`;
  const drafts = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try {
      const draft = JSON.parse(localStorage.getItem(key) || "null");
      if (!draft || (!String(draft.title || "").trim() && !String(draft.body || "").trim())) continue;
      const context = decodeURIComponent(key.slice(prefix.length));
      const postId = context.startsWith("post:") ? context.slice(5) : `draft:${context}`;
      const folderPath = getFolderPathById(draft.folder_id);
      drafts.push(
        normalizePost({
          id: postId,
          title: draft.title || "제목 없는 임시 저장",
          body: draft.body || "",
          category: draft.category || "전체",
          folder_id: draft.folder_id || "",
          folder_name: folderPath.split(" / ").at(-1) || "",
          folder_path: folderPath,
          published: draft.published,
          published_at: draft.saved_at || "",
          created_at: draft.saved_at || "",
          author: state.id,
          login_id: state.id,
          is_draft: true,
        })
      );
    } catch {
      // Ignore unavailable or malformed local drafts.
    }
  }
  return drafts;
}

function mergeReaderDraftPosts(posts = []) {
  const merged = new Map(posts.map((post) => [String(post.id), post]));
  getReaderDraftPosts().forEach((draft) => merged.set(draft.id, draft));
  return [...merged.values()];
}

function belongsToUser(post, session, id) {
  return (
    post.user_id === session?.user?.id ||
    String(post.login_id || "").toLowerCase() === String(id || "").toLowerCase() ||
    String(post.author || "").toLowerCase() === String(id || "").toLowerCase()
  );
}

function normalizeTrashPostIds(items = []) {
  const ids = new Set();
  (Array.isArray(items) ? items : []).forEach((item) => {
    (Array.isArray(item?.posts) ? item.posts : []).forEach((post) => {
      if (post?.id) ids.add(String(post.id));
    });
  });
  return ids;
}

function findNode(nodes = [], nodeId, path = []) {
  for (const node of nodes) {
    const nextPath = [...path, node];
    if (node.id === nodeId) return { node, path: nextPath };
    const found = findNode(node.children || [], nodeId, nextPath);
    if (found) return found;
  }
  return null;
}

function getPathLabel(path = []) {
  return path
    .map((node) => node?.label || "")
    .filter(Boolean)
    .join(" / ");
}

function sortPostsForReading(posts = []) {
  return [...posts]
    .sort((a, b) => {
      const titleDiff = String(a.title || "").localeCompare(String(b.title || ""), "ko", {
        numeric: true,
        sensitivity: "base",
      });
      if (titleDiff) return titleDiff;
      return String(a.published_at || a.created_at || "").localeCompare(String(b.published_at || b.created_at || ""));
    });
}

function buildFolderPostCaches() {
  const directPosts = new Map();
  state.posts.forEach((post) => {
    const folderId = String(post.folder_id || "");
    if (!folderId) return;
    if (!directPosts.has(folderId)) directPosts.set(folderId, []);
    directPosts.get(folderId).push(post);
  });
  directPosts.forEach((posts, folderId) => directPosts.set(folderId, sortPostsForReading(posts)));

  const folderInfo = new Map();
  const subtreePosts = new Map();
  const collectNodePosts = (node, path = [], folderDepth = 0) => {
    const nodeId = String(node.id || "");
    const nextPath = [...path, node];
    const nextFolderDepth = node.type === "folder" ? folderDepth + 1 : folderDepth;
    const posts = node.type === "folder" ? [...(directPosts.get(nodeId) || [])] : [];
    (node.children || []).forEach((child) => posts.push(...collectNodePosts(child, nextPath, nextFolderDepth)));
    if (node.type === "folder") {
      folderInfo.set(nodeId, { path: nextPath, depth: nextFolderDepth });
      subtreePosts.set(nodeId, posts);
    }
    return posts;
  };

  state.tree.forEach((node) => collectNodePosts(node));
  state.folderDirectPosts = directPosts;
  state.folderSubtreePosts = subtreePosts;
  state.folderInfo = folderInfo;
}

function getDirectFolderPosts(folderId) {
  return state.folderDirectPosts.get(String(folderId || "")) || [];
}

function collectFolderPostsInReadingOrder(node = {}, posts = []) {
  if (node.type === "folder") {
    posts.push(...getDirectFolderPosts(node.id));
  }
  (node.children || []).forEach((child) => collectFolderPostsInReadingOrder(child, posts));
  return posts;
}

function getFolderSubtreePosts(folderId) {
  return state.folderSubtreePosts.get(String(folderId || "")) || [];
}

function getFolderDepth(folderId) {
  return state.folderInfo.get(String(folderId || ""))?.depth || 0;
}

function getFolderPosts(folderId) {
  const normalizedFolderId = String(folderId || "");
  const folder = state.folderInfo.get(normalizedFolderId);
  if (!folder) return [];
  return getFolderDepth(normalizedFolderId) === 1
    ? getFolderSubtreePosts(normalizedFolderId)
    : getDirectFolderPosts(normalizedFolderId);
}

function getFolderPathById(folderId) {
  const folder = state.folderInfo.get(String(folderId || ""));
  return folder ? getPathLabel(folder.path) : "";
}

function getPostFolderPath(post = {}) {
  return post.folder_path || getFolderPathById(post.folder_id) || getActiveFolder()?.path || "";
}

function getBlogReturnHref() {
  const params = new URLSearchParams();
  if (state.activeFolderId) params.set("node", state.activeFolderId);
  const query = params.toString();
  return `./my-blog.html${query ? `?${query}` : ""}`;
}

function getEbookReturnHref() {
  const params = new URLSearchParams();
  if (state.activeFolderId) params.set("node", state.activeFolderId);
  const post = state.activePosts[state.postIndex] || null;
  if (post?.id) params.set("post", post.id);
  if (state.pageIndex > 0) params.set("page", String(state.pageIndex + 1));
  const query = params.toString();
  return `./ebook-reader.html${query ? `?${query}` : ""}`;
}

function getReaderLocationStorageKey() {
  return `${READER_LOCATION_KEY_PREFIX}${state.id || "guest"}`;
}

function saveReaderLocation() {
  const post = state.activePosts[state.postIndex] || null;
  if (!state.id || !state.activeFolderId || !post?.id) return;
  try {
    localStorage.setItem(
      getReaderLocationStorageKey(),
      JSON.stringify({
        folderId: state.activeFolderId,
        postId: post.id,
        pageIndex: Math.max(0, state.pageIndex),
      })
    );
  } catch {
    // Reading can continue when browser storage is unavailable.
  }
}

function readReaderLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem(getReaderLocationStorageKey()) || "null");
    if (!saved?.folderId || !saved?.postId) return null;
    return {
      folderId: String(saved.folderId),
      postId: String(saved.postId),
      pageIndex: Math.max(0, Number.parseInt(saved.pageIndex, 10) || 0),
    };
  } catch {
    return null;
  }
}

function syncReaderLocationUrl() {
  if (!state.readerLoaded) return;
  const url = new URL(window.location.href);
  const post = state.activePosts[state.postIndex] || null;
  if (!state.activeFolderId || !post?.id) {
    url.searchParams.delete("node");
    url.searchParams.delete("post");
    url.searchParams.delete("page");
  } else {
    url.searchParams.set("node", state.activeFolderId);
    url.searchParams.set("post", post.id);
    url.searchParams.set("page", String(Math.max(1, state.pageIndex + 1)));
  }
  history.replaceState(null, "", url);
  saveReaderLocation();
}

function getWriteEditorHref() {
  const params = new URLSearchParams();
  params.set("mode", "new");
  if (state.activeFolderId) params.set("node", state.activeFolderId);
  params.set("return", getEbookReturnHref());
  return `./editor.html?${params.toString()}`;
}

function getEditEditorHref() {
  const post = state.activePosts[state.postIndex];
  if (!post?.id) return "";

  const params = new URLSearchParams();
  params.set("post", post.id);
  params.set("return", getEbookReturnHref());
  return `./editor.html?${params.toString()}`;
}

function syncWriteButton() {
  if (!els.write) return;
  const visible = Boolean(state.id);
  els.write.hidden = !visible;
  els.write.disabled = !visible;
}

function syncEditButton() {
  if (!els.edit) return;
  const visible = Boolean(state.id && state.activePosts[state.postIndex]?.id);
  els.edit.hidden = !visible;
  els.edit.disabled = !visible;
}

function syncSearchButton() {
  if (!els.search) return;
  els.search.disabled = !state.activeFolderId || getSearchPosts().length === 0;
}

function collectFolderOptions() {
  const folders = [];

  function walk(nodes = [], path = []) {
    nodes.forEach((node) => {
      const nextPath = [...path, node];
      if (node.type === "folder") {
        const folderDepth = nextPath.filter((item) => item.type === "folder").length;
        const posts = folderDepth === 1 ? getFolderSubtreePosts(node.id) : getDirectFolderPosts(node.id);
        folders.push({
          id: node.id,
          label: node.label,
          path: getPathLabel(nextPath),
          count: posts.length,
          isTopLevel: folderDepth === 1,
        });
      }
      walk(node.children || [], nextPath);
    });
  }

  walk(state.tree);
  return folders;
}

async function loadTreeAndPosts(session) {
  const treePathWithBookmark = `blog_trees?select=tree,trash,ebook_bookmark&user_id=eq.${encodeURIComponent(session.user.id)}&limit=1`;
  const treePath = `blog_trees?select=tree,trash&user_id=eq.${encodeURIComponent(session.user.id)}&limit=1`;
  const treeRequest = requestRest(treePathWithBookmark, session.access_token).catch((error) => {
    if (!isMissingBookmarkColumnError(error)) throw error;
    state.remoteBookmarkSupported = false;
    return requestRest(treePath, session.access_token);
  });
  const [treeRows, postRows] = await Promise.all([
    treeRequest,
    requestRest(
      "posts?select=id,title,category,folder,folder_id,folder_name,folder_path,author,login_id,user_id,published,published_at,created_at&order=title.asc&limit=1000",
      session.access_token
    ),
  ]);
  const treeRow = Array.isArray(treeRows) ? treeRows[0] : null;
  const trashIds = normalizeTrashPostIds(treeRow?.trash);
  const remoteTree = Array.isArray(treeRow?.tree) ? treeRow.tree.map(normalizeTreeNode) : [];
  const cachedTree = getCachedReaderTree();
  state.tree = remoteTree.length > 0 ? remoteTree : cachedTree;
  if (remoteTree.length > 0) cacheReaderTree(remoteTree);
  syncBookmarkFromRemote(treeRow?.ebook_bookmark);
  const storedPosts = (Array.isArray(postRows) ? postRows : [])
    .map(normalizePost)
    .filter((post) => belongsToUser(post, session, state.id))
    .filter((post) => !trashIds.has(post.id));
  state.posts = mergeReaderDraftPosts(storedPosts);
  state.loadedPostBodies = new Set(state.posts.filter((post) => post.is_draft).map((post) => post.id));
  buildFolderPostCaches();
}

async function loadPostBodies(posts = []) {
  const ids = [...new Set(posts
    .filter((post) => post?.id && !post.is_draft && !state.loadedPostBodies.has(post.id))
    .map((post) => String(post.id)))];
  if (ids.length === 0) return;

  const rows = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / 80) }, (_, index) => {
      const batch = ids.slice(index * 80, index * 80 + 80);
      return requestRest(
        `posts?select=id,body&id=in.(${batch.join(",")})`,
        state.session?.access_token
      );
    })
  );
  const bodies = new Map(rows.flat().map((post) => [String(post.id), post.body || ""]));
  state.posts.forEach((post) => {
    if (!bodies.has(post.id)) return;
    post.body = bodies.get(post.id);
    state.loadedPostBodies.add(post.id);
    // A post can have been searched while its list payload still had no body.
    // Rebuild its text index from the fetched body on the next search.
    ebookSearchTextCache.delete(post);
  });
}

function setMessage(message = "") {
  if (els.message) els.message.textContent = message;
}

function syncIdentity() {
  const title = state.id ? `${state.id}'s Blog` : "Blog";
  if (els.brandTitle) els.brandTitle.textContent = title;
  if (els.owner) els.owner.textContent = state.id ? `@${state.id}` : "@guest";
  els.initials.forEach((item) => {
    item.textContent = (state.id || "B").slice(0, 1).toUpperCase();
  });
}

function applySidebarCollapsed() {
  document.body.classList.toggle("is-ebook-sidebar-collapsed", state.sidebarCollapsed);
  if (els.sidebarToggle) {
    els.sidebarToggle.textContent = state.sidebarCollapsed ? "›" : "‹";
    els.sidebarToggle.setAttribute("aria-expanded", String(!state.sidebarCollapsed));
    els.sidebarToggle.setAttribute("aria-label", state.sidebarCollapsed ? "사이드바 펼치기" : "사이드바 접기");
  }
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(state.sidebarCollapsed));
  } catch {
    // Local storage can be blocked in some WebViews.
  }
  schedulePagination(false);
}

function toggleSidebar() {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  applySidebarCollapsed();
}

function getBookmarkKey() {
  return `${BOOKMARK_KEY_PREFIX}${state.id || "guest"}`;
}

function getBookmarkCookieName() {
  const id = String(state.id || "guest").replace(/[^a-z0-9_-]/gi, "_").slice(0, 48) || "guest";
  return `${BOOKMARK_COOKIE_PREFIX}${id}`;
}

function readBookmarkCookie() {
  try {
    const name = `${getBookmarkCookieName()}=`;
    const raw = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(name));
    if (!raw) return null;

    return JSON.parse(decodeURIComponent(raw.slice(name.length)));
  } catch {
    return null;
  }
}

function writeBookmarkCookie(bookmarks) {
  try {
    const name = getBookmarkCookieName();
    const sameSite = location.protocol === "https:" ? "; SameSite=Lax; Secure" : "; SameSite=Lax";
    if (!Array.isArray(bookmarks) || bookmarks.length === 0) {
      document.cookie = `${name}=; Max-Age=0; Path=/${sameSite}`;
      return;
    }
    const value = encodeURIComponent(JSON.stringify(bookmarks));
    document.cookie = `${name}=${value}; Max-Age=31536000; Path=/${sameSite}`;
  } catch {
    // Cookie access can also be restricted in some embedded browsers.
  }
}

function normalizeBookmark(value) {
  let bookmark = value;
  if (typeof bookmark === "string") {
    try {
      bookmark = JSON.parse(bookmark);
    } catch {
      return null;
    }
  }
  if (!bookmark || typeof bookmark !== "object" || !bookmark.folderId || !bookmark.postId) return null;
  return {
    folderId: String(bookmark.folderId),
    postId: String(bookmark.postId),
    pageIndex: Math.max(0, Number.parseInt(bookmark.pageIndex || 0, 10) || 0),
    savedAt: typeof bookmark.savedAt === "string" ? bookmark.savedAt : "",
  };
}

function bookmarkTimestamp(bookmark) {
  const timestamp = Date.parse(String(bookmark?.savedAt || ""));
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function isBookmarkClearMarker(value) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return false;
    }
  }
  return Boolean(value && typeof value === "object" && value.cleared === true);
}

function normalizeBookmarks(value) {
  let source = value;
  if (typeof source === "string") {
    try { source = JSON.parse(source); } catch { return []; }
  }
  const items = Array.isArray(source) ? source : Array.isArray(source?.bookmarks) ? source.bookmarks : [source];
  const unique = new Map();
  items.map(normalizeBookmark).filter(Boolean).forEach((bookmark) => {
    const key = `${bookmark.folderId}:${bookmark.postId}:${bookmark.pageIndex}`;
    const previous = unique.get(key);
    if (!previous || bookmarkTimestamp(bookmark) >= bookmarkTimestamp(previous)) unique.set(key, bookmark);
  });
  return [...unique.values()].sort((a, b) => bookmarkTimestamp(b) - bookmarkTimestamp(a));
}

function readLocalBookmarks() {
  try {
    const bookmarks = normalizeBookmarks(localStorage.getItem(getBookmarkKey()) || "null");
    if (bookmarks.length) return bookmarks;
  } catch {
    // Local storage can be blocked or reset in some WebViews; cookie backup keeps the bookmark visible.
  }
  return normalizeBookmarks(readBookmarkCookie());
}

function writeLocalBookmarks(bookmarks) {
  const normalized = normalizeBookmarks(bookmarks);
  state.bookmarks = normalized;
  try {
    if (normalized.length) {
      localStorage.setItem(getBookmarkKey(), JSON.stringify(normalized));
    } else {
      localStorage.removeItem(getBookmarkKey());
    }
  } catch {
    // Local storage can be blocked in some WebViews.
  }
  writeBookmarkCookie(normalized);
}

function syncBookmarkFromRemote(remoteBookmark) {
  const local = readLocalBookmarks();
  if (isBookmarkClearMarker(remoteBookmark)) {
    if (local.length) {
      writeLocalBookmarks(local);
      if (state.remoteBookmarkSupported) saveBookmarkRemote(local).catch(() => {});
      return;
    }
    writeLocalBookmarks([]);
    return;
  }
  const remote = normalizeBookmarks(remoteBookmark);
  const merged = normalizeBookmarks([...local, ...remote]);
  writeLocalBookmarks(merged);
  if (merged.length && state.remoteBookmarkSupported && remote.length < merged.length) {
    saveBookmarkRemote(merged).catch(() => {});
  }
}

async function saveBookmarkRemote(bookmarks) {
  if (!state.remoteBookmarkSupported) return false;
  const session = await getFreshSession();
  const userId = session?.user?.id;
  if (!session?.access_token || !userId || !state.id) return false;

  const normalized = normalizeBookmarks(bookmarks);
  const payload = {
    ebook_bookmark: normalized.length ? { bookmarks: normalized, savedAt: new Date().toISOString() } : { cleared: true, savedAt: new Date().toISOString() },
    updated_at: new Date().toISOString(),
  };

  try {
    const updated = await requestRest(`blog_trees?user_id=eq.${encodeURIComponent(userId)}`, session.access_token, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(payload),
    });
    if (Array.isArray(updated) && updated.length > 0) return true;

    await requestRest("blog_trees", session.access_token, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        user_id: userId,
        login_id: state.id,
        tree: state.tree || [],
        trash: [],
        ...payload,
      }),
    });
    return true;
  } catch (error) {
    if (isMissingBookmarkColumnError(error)) {
      state.remoteBookmarkSupported = false;
      return false;
    }
    throw error;
  }
}

async function writeBookmarks(bookmarks) {
  const normalized = normalizeBookmarks(bookmarks);
  writeLocalBookmarks(normalized);
  await saveBookmarkRemote(normalized);
}

function getCurrentBookmark() {
  const post = state.activePosts[state.postIndex] || null;
  if (!state.activeFolderId || !post?.id) return null;
  return {
    folderId: state.activeFolderId,
    postId: post.id,
    pageIndex: Math.max(0, state.pageIndex),
    savedAt: new Date().toISOString(),
  };
}

function isCurrentBookmark() {
  const current = getCurrentBookmark();
  return Boolean(
    current &&
      state.bookmarks.some((bookmark) =>
        bookmark.folderId === current.folderId &&
        bookmark.postId === current.postId &&
        Number(bookmark.pageIndex || 0) === Number(current.pageIndex || 0)
      )
  );
}

function getPostBookmark(post = {}) {
  if (!post?.id) return null;
  return state.bookmarks.find((bookmark) => bookmark.folderId === state.activeFolderId && bookmark.postId === post.id) || null;
}

function syncBookmarkButton() {
  if (!els.bookmark) return;
  const hasCurrent = Boolean(getCurrentBookmark());
  const active = isCurrentBookmark();
  els.bookmark.disabled = !hasCurrent;
  els.bookmark.setAttribute("aria-pressed", String(active));
  const label = active ? "북마크 해제" : "북마크";
  els.bookmark.setAttribute("aria-label", label);
  els.bookmark.title = label;
  const icon = els.bookmark.querySelector("[aria-hidden='true']");
  if (icon) icon.textContent = active ? "★" : "☆";
  if (els.bookmarkManage) els.bookmarkManage.disabled = !state.id;
}

function toggleBookmark() {
  const current = getCurrentBookmark();
  if (isCurrentBookmark()) {
    writeBookmarks(state.bookmarks.filter((bookmark) => `${bookmark.folderId}:${bookmark.postId}:${bookmark.pageIndex}` !== `${current.folderId}:${current.postId}:${current.pageIndex}`));
    setMessage("북마크를 해제했습니다.");
    renderPostList();
    syncBookmarkButton();
    return;
  }
  if (!current) return;
  writeBookmarks([...state.bookmarks, current]);
  setMessage("북마크를 저장했습니다.");
  renderPostList();
  syncBookmarkButton();
}

function getActiveFolder() {
  return state.folders.find((item) => item.id === state.activeFolderId) || null;
}

function renderSelectedFolder() {
  const folder = getActiveFolder();
  if (els.selectedFolderName) {
    els.selectedFolderName.textContent = folder?.label || "폴더를 선택해주세요";
  }
  if (els.selectedFolderPath) {
    els.selectedFolderPath.textContent = folder ? `${folder.path} · ${folder.count}개 글` : "";
  }
}

function renderFolders() {
  state.folders = collectFolderOptions();
  if (!els.folderSelect || !els.folderList) return;
  syncWriteButton();

  if (state.folders.length === 0) {
    els.folderSelect.innerHTML = `<option value="">글이 있는 폴더가 없습니다</option>`;
    els.folderList.innerHTML = `<p class="ebook-empty">글이 들어 있는 폴더가 아직 없습니다.</p>`;
    renderSelectedFolder();
    syncBookmarkButton();
    return;
  }

  if (state.activeFolderId && !state.folders.some((folder) => folder.id === state.activeFolderId)) {
    state.activeFolderId = "";
  }

  els.folderSelect.innerHTML = `
    <option value="" ${state.activeFolderId ? "" : "selected"}>폴더를 선택해주세요</option>
    ${state.folders
      .map(
        (folder) =>
          `<option value="${escapeHtml(folder.id)}" ${folder.id === state.activeFolderId ? "selected" : ""}>${escapeHtml(folder.path)} (${folder.count})</option>`
      )
      .join("")}
  `;

  els.folderList.innerHTML = state.folders
    .map(
      (folder) => `
        <button class="${folder.id === state.activeFolderId ? "is-active" : ""}" type="button" data-ebook-folder="${escapeHtml(folder.id)}">
          <strong>${escapeHtml(folder.label)}</strong>
          <span>${escapeHtml(folder.path)} · ${folder.count}개 글</span>
        </button>
      `
    )
    .join("");
  renderSelectedFolder();
  syncBookmarkButton();
}

function renderPostList() {
  if (!els.postList) return;
  if (!state.activeFolderId) {
    els.postList.innerHTML = `<p class="ebook-empty">폴더를 선택하면 글 목록이 표시됩니다.</p>`;
    return;
  }
  if (state.activePosts.length === 0) {
    els.postList.innerHTML = `<p class="ebook-empty">선택한 폴더에 글이 없습니다.</p>`;
    return;
  }
  els.postList.innerHTML = `
    <strong>글 목록</strong>
    ${state.activePosts
      .map(
        (post, index) => {
          const bookmark = getPostBookmark(post);
          const classes = [index === state.postIndex ? "is-active" : "", bookmark ? "has-bookmark" : ""]
            .filter(Boolean)
            .join(" ");
          const bookmarkPage = Math.max(1, Number(bookmark?.pageIndex || 0) + 1);
          return `
          <button class="${classes}" type="button" data-ebook-post-index="${index}">
            <span class="ebook-post-title">${escapeHtml(post.title)}</span>
            ${post.is_draft ? `<span class="ebook-draft-marker">임시 저장</span>` : ""}
            ${bookmark ? `<span class="ebook-bookmark-marker" aria-label="북마크 ${bookmarkPage}페이지">북마크 ${bookmarkPage}p</span>` : ""}
          </button>
        `;
        }
      )
      .join("")}
  `;
}

function updateReaderFont() {
  state.fontSize = clampFontSize(state.fontSize);
  document.body.style.setProperty("--ebook-font-size", `${state.fontSize}px`);
  if (els.fontSize) els.fontSize.textContent = `${state.fontSize}px`;
  localStorage.setItem(FONT_SIZE_KEY, String(state.fontSize));
  schedulePagination(true);
}

function clearPagination() {
  state.pageIndex = 0;
  state.pageCount = 1;
  state.pageStep = 0;
  if (els.content) els.content.style.transform = "translate3d(0, 0, 0)";
}

function resetPaginationMeasureStyles() {
  if (!els.content) return;
  els.content.style.transform = "translate3d(0, 0, 0)";
  els.content.style.width = "";
  els.content.style.columnWidth = "";
  els.content.style.columnGap = "";
}

function applyCurrentPage() {
  state.pageIndex = Math.min(Math.max(state.pageIndex, 0), state.pageCount - 1);
  if (els.content) {
    els.content.style.transform = `translate3d(${-state.pageIndex * state.pageStep}px, 0, 0)`;
  }
  renderProgress();
  syncReaderLocationUrl();
}

function updatePagination() {
  if (!els.content) return;
  const surface = els.content.closest(".ebook-page-surface");
  const previousPageIndex = state.pageIndex;
  const previousPageCount = state.pageCount;
  const shouldPreserveReadingPosition =
    !Number.isFinite(state.pendingPageIndex)
    && !state.pendingLastPage
    && previousPageCount > 1;
  resetPaginationMeasureStyles();
  const width = Math.max(1, Math.floor(els.content.clientWidth || surface?.clientWidth || 1));
  const gap = Math.min(48, Math.max(28, Math.round(width * 0.06)));
  state.pageStep = width + gap;
  els.content.style.width = `${width}px`;
  els.content.style.columnWidth = `${width}px`;
  els.content.style.columnGap = `${gap}px`;
  const scrollWidth = Math.max(els.content.scrollWidth, width);
  state.pageCount = Math.max(1, Math.ceil((scrollWidth + gap) / state.pageStep));
  if (Number.isFinite(state.pendingPageIndex)) {
    state.pageIndex = Math.max(0, Math.floor(state.pendingPageIndex));
    state.pendingPageIndex = null;
    state.pendingLastPage = false;
  } else if (state.pendingLastPage) {
    state.pageIndex = state.pageCount - 1;
    state.pendingLastPage = false;
  } else if (shouldPreserveReadingPosition) {
    const progress = previousPageIndex / Math.max(1, previousPageCount - 1);
    state.pageIndex = Math.round(progress * Math.max(0, state.pageCount - 1));
  }
  const activePost = state.activePosts[state.postIndex];
  if (state.pendingSearchQuery && (activePost?.is_draft || state.loadedPostBodies.has(activePost?.id))) {
    const searchPage = findSearchMatchPage(state.pendingSearchQuery, state.pendingSearchOccurrence);
    state.pendingSearchQuery = "";
    state.pendingSearchOccurrence = 0;
    if (Number.isFinite(searchPage)) {
      state.pageIndex = Math.min(Math.max(searchPage, 0), state.pageCount - 1);
    }
  }
  applyCurrentPage();
}

function schedulePagination(resetPage = false) {
  if (resetPage) clearPagination();
  if (paginationFrame) window.cancelAnimationFrame(paginationFrame);
  paginationFrame = window.requestAnimationFrame(() => {
    paginationFrame = window.requestAnimationFrame(() => {
      paginationFrame = 0;
      updatePagination();
    });
  });
}

function renderProgress() {
  const post = state.activePosts[state.postIndex] || null;
  const previousPost = state.activePosts[state.postIndex - 1] || null;
  const nextPost = state.activePosts[state.postIndex + 1] || null;
  const folder = getActiveFolder();
  if (els.folderPath) els.folderPath.textContent = post ? getPostFolderPath(post) : folder ? folder.path : "폴더를 선택해주세요.";
  if (els.title) els.title.textContent = post?.title || "책 뷰어";
  if (els.position) els.position.textContent = `${state.pageIndex + 1} / ${state.pageCount} · ${state.postIndex + 1} / ${Math.max(state.activePosts.length, 1)}`;
  if (els.progress) {
    els.progress.max = String(state.pageCount);
    els.progress.value = String(state.pageIndex + 1);
    els.progress.disabled = state.pageCount <= 1;
  }
  if (els.prevPage) els.prevPage.disabled = state.pageIndex <= 0 && state.postIndex <= 0;
  if (els.nextPage) els.nextPage.disabled = state.pageIndex >= state.pageCount - 1 && state.postIndex >= state.activePosts.length - 1;
  if (els.prevPost) {
    els.prevPost.disabled = !previousPost;
    const label = previousPost ? `이전 편: ${previousPost.title}` : "이전 편 없음";
    els.prevPost.title = label;
    els.prevPost.setAttribute("aria-label", label);
  }
  if (els.nextPost) {
    els.nextPost.disabled = !nextPost;
    const label = nextPost ? `다음 편: ${nextPost.title}` : "다음 편 없음";
    els.nextPost.title = label;
    els.nextPost.setAttribute("aria-label", label);
  }
  syncWriteButton();
  syncSearchButton();
  syncBookmarkButton();
}

function enhanceEbookContentTypography() {
  if (!els.content) return;

  const textBlocks = els.content.querySelectorAll("p, div, li");
  // Very large pasted documents can contain thousands of nested nodes. The first
  // blocks cover the visible reading area without freezing when a folder opens.
  for (let index = 0; index < Math.min(textBlocks.length, 700); index += 1) {
    const node = textBlocks[index];
    if (node.closest(".ebook-content-title")) continue;
    node.classList.remove("ebook-dialogue-line");
    const text = String(node.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) continue;

    if (/^[\s"'`\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f\u300a\u300b\u3008\u3009\[]/.test(text) && [...text].length >= 28) {
      node.classList.add("ebook-dialogue-line");
    }
  }
}

function renderCurrentPost({ lastPage = false } = {}) {
  const post = state.activePosts[state.postIndex] || null;
  syncEditButton();
  if (!post) {
    if (els.content) {
      els.content.innerHTML = `<p>${state.activeFolderId ? "선택한 폴더에 표시할 글이 없습니다." : "폴더를 선택하면 글을 이어 읽을 수 있습니다."}</p>`;
    }
    renderProgress();
    return;
  }
  state.pendingLastPage = Boolean(lastPage);
  if (els.content) {
    els.content.innerHTML = `
      <header class="ebook-content-title">
        <h2>${escapeHtml(post.title)}</h2>
      </header>
      ${post.is_draft || state.loadedPostBodies.has(post.id)
        ? getPostHtml(post)
        : `<p class="ebook-loading-copy">본문을 불러오는 중입니다.</p>`}
    `;
    enhanceEbookContentTypography();
    els.content.querySelectorAll("img").forEach((image) => {
      if (!image.complete) {
        image.addEventListener("load", () => schedulePagination(false), { once: true });
        image.addEventListener("error", () => schedulePagination(false), { once: true });
      }
    });
  }
  renderPostList();
  schedulePagination(true);
}

function clearFolderSelection({ updateUrl = true } = {}) {
  state.activeFolderId = "";
  state.activePosts = [];
  state.postIndex = 0;
  state.pendingPageIndex = null;
  state.pendingLastPage = false;
  clearPagination();
  renderFolders();
  renderPostList();
  renderCurrentPost();
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.delete("node");
    url.searchParams.delete("post");
    url.searchParams.delete("page");
    history.replaceState(null, "", url);
  }
}

async function selectFolder(folderId, options = {}) {
  if (!folderId) {
    clearFolderSelection();
    return;
  }
  const loadGeneration = ++state.folderLoadGeneration;
  state.activeFolderId = folderId;
  state.activePosts = getFolderPosts(folderId);
  const postIndex = options.postId ? state.activePosts.findIndex((post) => post.id === options.postId) : -1;
  state.postIndex = postIndex >= 0 ? postIndex : 0;
  if (Number.isFinite(options.pageIndex)) {
    state.pendingPageIndex = Number(options.pageIndex);
  }
  renderFolders();
  renderPostList();
  renderCurrentPost();
  if (options.closeDialog !== false) closeFolderDialog();

  const missingBodies = state.activePosts.some((post) => !post.is_draft && !state.loadedPostBodies.has(post.id));
  if (!missingBodies) {
    warmEbookSearchIndex(state.activePosts);
    return;
  }

  setMessage("선택한 폴더의 본문을 불러오는 중입니다.");
  try {
    await loadPostBodies(state.activePosts);
    if (loadGeneration !== state.folderLoadGeneration || state.activeFolderId !== folderId) return;
    warmEbookSearchIndex(state.activePosts);
    renderCurrentPost();
    setMessage("");
  } catch (error) {
    if (loadGeneration === state.folderLoadGeneration) {
      setMessage(error.message || "본문을 불러오지 못했습니다.");
    }
  }
}

function selectPost(index, options = {}) {
  if (index < 0 || index >= state.activePosts.length) return;
  state.postIndex = index;
  if (options.restoreBookmark) {
    const bookmark = getPostBookmark(state.activePosts[index]);
    if (bookmark) {
      state.pendingPageIndex = Number(bookmark.pageIndex || 0);
    }
  }
  if (Number.isFinite(options.pageIndex)) {
    state.pendingPageIndex = Number(options.pageIndex);
  }
  renderCurrentPost(options);
}

function restoreReaderLocationFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const urlFolderId = params.get("node") || params.get("folder") || "";
  const urlPostId = params.get("post") || "";
  const savedLocation = readReaderLocation();
  // Desktop tabs keep their first loaded URL. Prefer the location saved by
  // the reader itself so closing the app restores the final page, not that
  // original first page.
  const location = savedLocation || (urlPostId
    ? {
        folderId: urlFolderId,
        postId: urlPostId,
        pageIndex: Math.max(0, Number.parseInt(params.get("page") || "", 10) - 1),
      }
    : null);
  const folderId = location?.folderId || "";
  if (!folderId || !state.folders.some((folder) => folder.id === folderId)) return false;

  selectFolder(folderId, {
    postId: location.postId,
    pageIndex: location.pageIndex,
    closeDialog: false,
  });
  return true;
}

function nextPage() {
  if (state.pageIndex < state.pageCount - 1) {
    state.pageIndex += 1;
    applyCurrentPage();
    return;
  }
  selectPost(state.postIndex + 1);
}

function prevPage() {
  if (state.pageIndex > 0) {
    state.pageIndex -= 1;
    applyCurrentPage();
    return;
  }
  selectPost(state.postIndex - 1, { lastPage: true });
}

function shouldIgnoreSwipeTarget(target) {
  return Boolean(target?.closest?.("a, button, input, select, textarea, dialog, [contenteditable='true']"));
}

function startSwipe(event) {
  if (event.touches.length !== 1 || shouldIgnoreSwipeTarget(event.target)) {
    swipeState = null;
    return;
  }
  const touch = event.touches[0];
  swipeState = {
    x: touch.clientX,
    y: touch.clientY,
    horizontal: false,
  };
}

function moveSwipe(event) {
  if (!swipeState || event.touches.length !== 1) return;
  const touch = event.touches[0];
  const dx = touch.clientX - swipeState.x;
  const dy = touch.clientY - swipeState.y;
  if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * SWIPE_DOMINANCE_RATIO) {
    swipeState.horizontal = true;
    event.preventDefault();
  }
}

function endSwipe(event) {
  if (!swipeState) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - swipeState.x;
  const dy = touch.clientY - swipeState.y;
  const isSwipe = swipeState.horizontal && Math.abs(dx) >= SWIPE_MIN_DISTANCE && Math.abs(dx) > Math.abs(dy) * SWIPE_DOMINANCE_RATIO;
  swipeState = null;
  if (!isSwipe) return;
  if (dx < 0) {
    nextPage();
  } else {
    prevPage();
  }
}

function cancelSwipe() {
  swipeState = null;
}

function openFolderDialog() {
  if (!els.folderDialog) return;
  if (typeof els.folderDialog.showModal === "function") {
    if (!els.folderDialog.open) els.folderDialog.showModal();
    return;
  }
  els.folderDialog.setAttribute("open", "");
}

function closeFolderDialog() {
  if (!els.folderDialog) return;
  if (typeof els.folderDialog.close === "function") {
    if (els.folderDialog.open) els.folderDialog.close();
    return;
  }
  els.folderDialog.removeAttribute("open");
}

function renderBookmarkManager() {
  if (!els.bookmarkDetails || !els.bookmarkDialogActions) return;
  const bookmark = state.bookmarks[0];
  if (!bookmark) {
    els.bookmarkDetails.innerHTML = `<p class="ebook-empty">저장된 북마크가 없습니다.</p>`;
    els.bookmarkDialogActions.hidden = true;
    return;
  }

  const post = state.posts.find((item) => String(item.id) === String(bookmark.postId));
  const folderPath = getFolderPathById(bookmark.folderId) || "선택한 폴더";
  els.bookmarkDetails.innerHTML = `
    <small>${escapeHtml(folderPath)}</small>
    <strong>${escapeHtml(post?.title || "삭제되었거나 찾을 수 없는 글")}</strong>
    <span>${Math.max(1, Number(bookmark.pageIndex || 0) + 1)}페이지</span>
  `;
  els.bookmarkDialogActions.hidden = false;
}

function openBookmarkManager() {
  if (!els.bookmarkDialog) return;
  renderBookmarkManager();
  if (typeof els.bookmarkDialog.showModal === "function") {
    if (!els.bookmarkDialog.open) els.bookmarkDialog.showModal();
    return;
  }
  els.bookmarkDialog.setAttribute("open", "");
}

function closeBookmarkManager() {
  if (!els.bookmarkDialog) return;
  if (typeof els.bookmarkDialog.close === "function") {
    if (els.bookmarkDialog.open) els.bookmarkDialog.close();
    return;
  }
  els.bookmarkDialog.removeAttribute("open");
}

async function clearManagedBookmark() {
  writeLocalBookmarks([]);
  renderPostList();
  syncBookmarkButton();
  renderBookmarkManager();
  setMessage("북마크를 해제했습니다.");
  try {
    await saveBookmarkRemote(null);
  } catch (error) {
    setMessage(error.message || "북마크를 해제하지 못했습니다.");
  }
}

function resumeManagedBookmark() {
  const bookmark = state.bookmarks[0];
  if (!bookmark) return;
  const postExists = state.posts.some((post) => String(post.id) === String(bookmark.postId));
  if (!postExists || !findNode(state.tree, bookmark.folderId)) {
    setMessage("북마크의 글 또는 폴더를 찾을 수 없습니다.");
    return;
  }
  selectFolder(bookmark.folderId, { postId: bookmark.postId, pageIndex: bookmark.pageIndex });
  closeBookmarkManager();
}

function getEbookSearchText(post = {}) {
  const cached = ebookSearchTextCache.get(post);
  if (cached) return cached;

  const documentFragment = document.createElement("div");
  documentFragment.innerHTML = getPostHtml(post);
  const text = `${post.title || ""}\n${documentFragment.textContent || ""}`.replace(/\s+/g, " ").trim();
  const entry = { text, normalizedText: text.toLocaleLowerCase() };
  ebookSearchTextCache.set(post, entry);
  return entry;
}

function warmEbookSearchIndex(posts = state.activePosts) {
  // Parsing every post body at folder-open time is expensive, especially for
  // imported novels. Keep the cache lazy; it is filled only when search runs.
  searchIndexWarmGeneration += 1;
}

function getSearchPosts() {
  if (!state.activeFolderId) return [];
  // Reading order can be intentionally limited to direct children, but a
  // folder search should always cover every post below the selected folder.
  return getFolderSubtreePosts(state.activeFolderId);
}

function scheduleSearchResults() {
  window.clearTimeout(searchRenderTimer);
  const query = String(els.searchQuery?.value || "").trim();
  if (!query) {
    renderSearchResults();
    return;
  }
  if (els.searchState) els.searchState.textContent = "검색 중...";
  searchRenderTimer = window.setTimeout(renderSearchResults, 90);
}

function renderSearchResults() {
  if (!els.searchResults || !els.searchState) return;
  const query = String(els.searchQuery?.value || "").trim();
  if (!query) {
    els.searchState.textContent = "검색어를 입력해주세요.";
    els.searchResults.innerHTML = "";
    return;
  }

  const normalizedQuery = query.toLocaleLowerCase();
  const results = getSearchPosts().flatMap((post) => {
      const searchText = getEbookSearchText(post);
      const matches = [];
      let fromIndex = 0;
      let occurrence = 0;
      while (fromIndex <= searchText.normalizedText.length) {
        const matchIndex = searchText.normalizedText.indexOf(normalizedQuery, fromIndex);
        if (matchIndex < 0) break;
        matches.push({ post, text: searchText.text, matchIndex, occurrence });
        occurrence += 1;
        fromIndex = matchIndex + Math.max(normalizedQuery.length, 1);
      }
      return matches;
    })

  els.searchState.textContent = `선택한 폴더 전체에서 ${results.length}곳을 찾았습니다.`;
  els.searchResults.innerHTML = results.length
    ? results
        .map(({ post, text, matchIndex, occurrence }) => {
          const start = Math.max(0, matchIndex - 46);
          const end = Math.min(text.length, matchIndex + query.length + 72);
          const excerpt = `${start > 0 ? "..." : ""}${text.slice(start, end)}${end < text.length ? "..." : ""}`;
          return `<button type="button" data-ebook-search-post="${escapeHtml(post.id)}" data-ebook-search-folder="${escapeHtml(post.folder_id)}" data-ebook-search-occurrence="${occurrence}"><strong>${escapeHtml(post.title)} · ${occurrence + 1}번째</strong><span>${escapeHtml(excerpt)}</span></button>`;
        })
        .join("")
    : `<p class="ebook-empty">선택한 폴더의 글에서 검색 결과를 찾지 못했습니다.</p>`;
}

function findSearchMatchPage(query = "", occurrence = 0) {
  const needle = String(query || "").trim().toLocaleLowerCase();
  if (!needle || !els.content || !state.pageStep) return null;

  const walker = document.createTreeWalker(els.content, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, Number.parseInt(occurrence, 10) || 0);
  let node;
  while ((node = walker.nextNode())) {
    const text = String(node.nodeValue || "");
    const normalizedText = text.toLocaleLowerCase();
    let fromIndex = 0;
    while (fromIndex <= normalizedText.length) {
      const index = normalizedText.indexOf(needle, fromIndex);
      if (index < 0) break;
      if (remaining > 0) {
        remaining -= 1;
        fromIndex = index + needle.length;
        continue;
      }
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      const rect = range.getBoundingClientRect();
      const contentRect = els.content.getBoundingClientRect();
      return Math.floor((rect.left - contentRect.left + 2) / state.pageStep);
    }
  }
  return null;
}

function selectSearchResult(postId, folderId, query, occurrence = 0) {
  state.pendingSearchQuery = String(query || "").trim();
  state.pendingSearchOccurrence = Math.max(0, Number.parseInt(occurrence, 10) || 0);
  const postIndex = state.activePosts.findIndex((post) => String(post.id) === String(postId));
  if (postIndex >= 0) {
    selectPost(postIndex);
  } else {
    selectFolder(folderId, { postId, closeDialog: false });
  }
  closeSearchDialog();
}

function openSearchDialog() {
  if (!els.searchDialog || !state.activeFolderId || getSearchPosts().length === 0) return;
  if (typeof els.searchDialog.showModal === "function") {
    if (!els.searchDialog.open) els.searchDialog.showModal();
  } else {
    els.searchDialog.setAttribute("open", "");
  }
  renderSearchResults();
  window.setTimeout(() => els.searchQuery?.focus(), 0);
}

function closeSearchDialog() {
  if (!els.searchDialog) return;
  window.clearTimeout(searchRenderTimer);
  searchRenderTimer = 0;
  if (typeof els.searchDialog.close === "function") {
    if (els.searchDialog.open) els.searchDialog.close();
    return;
  }
  els.searchDialog.removeAttribute("open");
}

function goBack() {
  if (state.activeFolderId) {
    window.location.href = getBlogReturnHref();
    return;
  }
  window.location.href = state.id ? "./my-blog.html" : "./";
}

let scrollToolboxFrame = 0;

function syncScrollToolbox() {
  scrollToolboxFrame = 0;
  document.body.classList.toggle("is-ebook-scrolled", window.scrollY > 56);
}

function scheduleScrollToolbox() {
  if (scrollToolboxFrame) return;
  scrollToolboxFrame = requestAnimationFrame(syncScrollToolbox);
}

async function toggleBookmark() {
  const current = getCurrentBookmark();
  if (isCurrentBookmark()) {
    writeLocalBookmarks(state.bookmarks.filter((bookmark) => `${bookmark.folderId}:${bookmark.postId}:${bookmark.pageIndex}` !== `${current.folderId}:${current.postId}:${current.pageIndex}`));
    renderPostList();
    syncBookmarkButton();
    setMessage("북마크를 해제했습니다.");
    try {
      await saveBookmarkRemote(state.bookmarks);
    } catch (error) {
      setMessage(error.message || "북마크를 해제하지 못했습니다.");
    }
    return;
  }

  if (!current) return;
  writeLocalBookmarks([...state.bookmarks, current]);
  renderPostList();
  syncBookmarkButton();
  setMessage("북마크를 저장했습니다.");
  try {
    await saveBookmarkRemote(state.bookmarks);
  } catch (error) {
    setMessage(error.message || "북마크를 저장하지 못했습니다.");
  }
}

function openWriteEditor() {
  const href = getWriteEditorHref();
  if (!state.id || !href) {
    syncWriteButton();
    if (!state.id) window.location.href = "./login.html";
    return;
  }
  window.location.href = href;
}

function openEditEditor() {
  const href = getEditEditorHref();
  if (!state.id || !href) {
    syncEditButton();
    if (!state.id) window.location.href = "./login.html";
    return;
  }
  window.location.href = href;
}

function bindEvents() {
  els.back?.addEventListener("click", goBack);
  els.sidebarToggle?.addEventListener("click", toggleSidebar);
  els.folderOpen?.addEventListener("click", openFolderDialog);
  els.bookmarkManage?.addEventListener("click", openBookmarkManager);
  els.search?.addEventListener("click", openSearchDialog);
  els.write?.addEventListener("click", openWriteEditor);
  els.edit?.addEventListener("click", openEditEditor);
  els.opacityToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpacityPopover(els.opacityPopover?.hidden !== false);
  });
  els.opacityInput?.addEventListener("input", (event) => applyReaderOpacity(event.target.value));
  document.addEventListener("click", (event) => {
    if (!els.opacityControl?.contains(event.target)) setOpacityPopover(false);
  });
  els.folderClose?.addEventListener("click", closeFolderDialog);
  els.folderDialog?.addEventListener("click", (event) => {
    if (event.target === els.folderDialog) closeFolderDialog();
  });
  els.bookmarkClose?.addEventListener("click", closeBookmarkManager);
  els.bookmarkDialog?.addEventListener("click", (event) => {
    if (event.target === els.bookmarkDialog) closeBookmarkManager();
  });
  els.bookmarkResume?.addEventListener("click", resumeManagedBookmark);
  els.bookmarkClear?.addEventListener("click", clearManagedBookmark);
  els.searchClose?.addEventListener("click", closeSearchDialog);
  els.searchDialog?.addEventListener("click", (event) => {
    if (event.target === els.searchDialog) closeSearchDialog();
  });
  els.searchQuery?.addEventListener("input", scheduleSearchResults);
  els.searchQuery?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  els.searchResults?.addEventListener("click", (event) => {
    const result = event.target.closest("[data-ebook-search-post]");
    if (!result) return;
    selectSearchResult(
      result.dataset.ebookSearchPost || "",
      result.dataset.ebookSearchFolder || "",
      els.searchQuery?.value || "",
      Number(result.dataset.ebookSearchOccurrence) || 0
    );
  });
  els.folderSelect?.addEventListener("change", (event) => selectFolder(event.target.value));
  els.folderList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ebook-folder]");
    if (button) selectFolder(button.dataset.ebookFolder);
  });
  els.postList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ebook-post-index]");
    if (button) selectPost(Number(button.dataset.ebookPostIndex) || 0, { restoreBookmark: true });
  });
  els.prevPage?.addEventListener("click", prevPage);
  els.nextPage?.addEventListener("click", nextPage);
  els.prevPost?.addEventListener("click", () => selectPost(state.postIndex - 1));
  els.nextPost?.addEventListener("click", () => selectPost(state.postIndex + 1));
  els.fontDown?.addEventListener("click", () => {
    state.fontSize -= 1;
    updateReaderFont();
  });
  els.fontUp?.addEventListener("click", () => {
    state.fontSize += 1;
    updateReaderFont();
  });
  els.bookmark?.addEventListener("click", toggleBookmark);
  els.progress?.addEventListener("input", (event) => {
    state.pageIndex = Math.min(Math.max(Number(event.target.value) - 1, 0), state.pageCount - 1);
    applyCurrentPage();
  });
  els.stage?.addEventListener("touchstart", startSwipe, { passive: true });
  els.stage?.addEventListener("touchmove", moveSwipe, { passive: false });
  els.stage?.addEventListener("touchend", endSwipe, { passive: true });
  els.stage?.addEventListener("touchcancel", cancelSwipe, { passive: true });
  window.addEventListener("resize", () => {
    window.clearTimeout(paginationResizeTimer);
    paginationResizeTimer = window.setTimeout(() => {
      paginationResizeTimer = 0;
      schedulePagination(false);
    }, 140);
  });
  window.addEventListener("scroll", scheduleScrollToolbox, { passive: true });
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    if (event.key === "ArrowRight" || event.key === "PageDown" || event.key === " ") {
      event.preventDefault();
      nextPage();
    }
    if (event.key === "ArrowLeft" || event.key === "PageUp") {
      event.preventDefault();
      prevPage();
    }
  });
}

async function init() {
  bindEvents();
  syncScrollToolbox();
  applySidebarCollapsed();
  applyReaderOpacity();
  updateReaderFont();
  const session = await window.blogSession?.ready;
  const id = getSessionId(session);
  if (!id) {
    state.session = null;
    state.id = "";
    syncIdentity();
    syncWriteButton();
    syncEditButton();
    renderFolders();
    renderPostList();
    renderCurrentPost();
    setMessage("로그인 후 책 뷰어를 사용할 수 있습니다.");
    return;
  }
  state.session = session;
  state.id = id;
  syncIdentity();
  syncWriteButton();
  syncEditButton();
  state.bookmarks = readLocalBookmarks();
  setMessage("글과 폴더를 불러오는 중입니다.");

  try {
    await loadTreeAndPosts(session);
    state.readerLoaded = true;
    renderFolders();
    if (state.folders.length > 0) {
      if (restoreReaderLocationFromUrl()) {
        setMessage("");
        return;
      }
      renderPostList();
      renderCurrentPost();
      setMessage("폴더를 선택해주세요.");
    } else {
      renderProgress();
      setMessage("글이 들어 있는 폴더를 만든 뒤 다시 열어주세요.");
    }
  } catch (error) {
    setMessage(error.message || "책 뷰어를 불러오지 못했습니다.");
  }
}

document.fonts?.ready?.then(() => schedulePagination(false));
init();
