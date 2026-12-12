// background.js — Shaarli REST API (v1) client
// Auth: JWT HS512 signed with the API secret from Shaarli admin.
// Header: Authorization: Bearer <jwt>  (NOT Authentication)
// Ref: https://raw.githubusercontent.com/shaarli/Shaarli/master/doc/md/REST-API.md
// Ref: https://shaarli.github.io/api-documentation/

const DEFAULT_URL = 'https://your-shaarli-url.example.com';
let cfg = { base: '', secret: '', defaultPrivate: false, autoCheck: true };
let ready = false;

// tabId -> {url, saved}; prevents repeated API calls on the same page
const seen = new Map();
const timers = new Map();

async function init() {
  try {
    const sync = await chrome.storage.sync.get(['shaarliUrl']);
    const local = await chrome.storage.local.get(['apiSecret', 'defaultPrivate', 'autoCheck']);
    const raw = sync.shaarliUrl || '';
    cfg = {
      base: raw && raw !== DEFAULT_URL ? raw.replace(/\/+$/, '') : '',
      secret: local.apiSecret || '',
      defaultPrivate: local.defaultPrivate === true,
      autoCheck: local.autoCheck !== false,
    };
    ready = true;
    // On (re)load, align the popup with the current tab's saved state.
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs && tabs[0] && /^https?:/i.test(tabs[0].url || '')) refreshBadge(tabs[0].id, tabs[0].url);
      else syncActionPopup(null);
    } catch (e) { /* ignore */ }
    return true;
  } catch (e) {
    console.error('[shaarli] cannot load settings', e);
    return false;
  }
}

function notify(message) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon48.png'),
    title: 'Add to Shaarli',
    message: String(message),
  }).catch((e) => console.error('[shaarli] notification failed', e));
}

function openOptions() {
  chrome.runtime.openOptionsPage().catch(() => {
    chrome.tabs.create({ url: chrome.runtime.getURL('options.html') }).catch(() => {});
  });
}

function isInternalPage(url) {
  return !url || /^(chrome|edge|about|file|chrome-extension|devtools|view-source):/i.test(url);
}

function originOf(base) {
  try { return new URL(base).origin; } catch (e) { return ''; }
}

async function hasHostPermission(base) {
  const origin = originOf(base);
  if (!origin) return false;
  return chrome.permissions.contains({ origins: [origin + '/*'] });
}

// ---------- JWT ----------
function b64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function makeToken(secret) {
  const header = b64url('{"typ":"JWT","alg":"HS512"}');
  const payload = b64url(JSON.stringify({ iat: Math.floor(Date.now() / 1000) }));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(header + '.' + payload));
  const bytes = new Uint8Array(sig);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return header + '.' + payload + '.' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function apiFetch(path, { method = 'GET', body } = {}, override = null) {
  const conf = override || cfg;
  const token = await makeToken(conf.secret);
  const headers = new Headers();
  headers.set('Authorization', 'Bearer ' + token);
  if (body) headers.set('Content-Type', 'application/json');
  // redirect:manual -> a 302 to login surfaces as opaqueredirect (status 0), not a fake 200
  return fetch(conf.base + '/api/v1' + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual', cache: 'no-store',
  });
}

// ---------- URL normalization ----------
function normalizeUrl(raw) {
  try {
    const u = new URL(raw);
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    if ((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443')) u.port = '';
    let s = u.toString();
    if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
    return s;
  } catch (e) {
    return String(raw || '').replace(/#.*$/, '');
  }
}

// ---------- API operations ----------
// Returns the existing link object, or null. Throws Error('auth' | 'http:<code>').
async function findExisting(rawUrl, override) {
  const target = normalizeUrl(rawUrl);
  let host = '';
  try { host = new URL(rawUrl).hostname; } catch (e) { /* ignore */ }
  const terms = [target];
  if (host && host !== target) terms.push(host);
  for (const term of terms) {
    const res = await apiFetch('/links?searchterm=' + encodeURIComponent(term) + '&limit=all&visibility=all', {}, override);
    if (res.status === 401 || res.status === 0) throw new Error('auth');
    if (!res.ok) throw new Error('http:' + res.status);
    let list;
    try { list = await res.json(); } catch (e) { throw new Error('badjson'); }
    if (!Array.isArray(list)) throw new Error('badjson');
    const hit = list.find((l) => l && typeof l.url === 'string' && normalizeUrl(l.url) === target);
    if (hit) return hit;
  }
  return null;
}

// Returns the created (or conflicting) link. Throws Error('auth' | 'http:<code> <msg>').
async function addLink(tab, override) {
  const body = {
    url: tab.url,
    title: tab.title || tab.url,
    description: '',
    tags: [],
    private: cfg.defaultPrivate,
  };
  const res = await apiFetch('/links', { method: 'POST', body }, override);
  if (res.status === 201 || res.status === 200 || res.status === 409) {
    try { return await res.json(); } catch (e) { return { url: tab.url }; }
  }
  if (res.status === 401 || res.status === 0) throw new Error('auth');
  let msg = '';
  try { const j = await res.json(); msg = j && j.message ? j.message : ''; } catch (e) { /* ignore */ }
  throw new Error('http:' + res.status + (msg ? ' ' + msg : ''));
}

// Deletes a link by id. Shaarli returns 204 No Content on success.
// Throws Error('auth' | 'http:<code>').
async function deleteLink(id, override) {
  const res = await apiFetch('/links/' + encodeURIComponent(id), { method: 'DELETE' }, override);
  if (res.status === 204 || res.status === 200) return true;
  if (res.status === 401 || res.status === 0) throw new Error('auth');
  if (res.status === 404) return true; // already gone -> treat as removed
  let msg = '';
  try { const j = await res.json(); msg = j && j.message ? j.message : ''; } catch (e) { /* ignore */ }
  throw new Error('http:' + res.status + (msg ? ' ' + msg : ''));
}

function actionError(e) {
  const m = String((e && e.message) || e);
  if (m === 'auth') return 'API 密钥无效，或本机与服务器时间差太大（需 NTP 对时）';
  if (m === 'badjson') return '服务器返回格式异常，请确认 Shaarli 已开启 URL rewriting';
  if (m.indexOf('http:') === 0) return 'Shaarli 返回错误：' + m.slice(5);
  return '操作失败：' + m;
}

// ---------- badge ----------
async function setSaved(tabId, saved) {
  try {
    await chrome.action.setBadgeText({ tabId, text: saved ? '✓' : '' });
    if (saved) await chrome.action.setBadgeBackgroundColor({ tabId, color: '#2E7D32' });
    await chrome.action.setTitle({
      tabId,
      title: saved ? 'Shaarli · 已收藏（点一下取消收藏）' : '添加到 Shaarli',
    });
  } catch (e) { /* tab may be gone */ }
}

// Dynamically enable/disable the native popup based on the active tab's saved state.
// If the current page is already saved, disable the popup so a click fires onClicked
// and removes the bookmark SILENTLY (no popup flash at all).
async function syncActionPopup(tabId) {
  try {
    let id = tabId;
    if (id == null) {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      id = tabs && tabs[0] && tabs[0].id;
    }
    if (id == null) return;
    const state = seen.get(id);
    const saved = !!(state && state.url && state.saved);
    // saved -> empty popup (click = silent remove); not saved -> popup shows edit form
    await chrome.action.setPopup({ popup: saved ? '' : 'card.html' });
  } catch (e) { /* ignore */ }
}

async function refreshBadge(tabId, url) {
  if (!ready || !cfg.base || !cfg.secret || !url || !/^https?:/i.test(url)) {
    await setSaved(tabId, false);
    await syncActionPopup(tabId);
    return;
  }
  try {
    const hit = await findExisting(url);
    const saved = !!hit;
    seen.set(tabId, { url, saved });
    await setSaved(tabId, saved);
    await syncActionPopup(tabId);
  } catch (e) {
    // Silent on passive checks: an expired secret or offline server must not spam the user.
    await setSaved(tabId, false);
    await syncActionPopup(tabId);
  }
}

// ---------- toolbar action (native popup card.html opens under the icon) ----------
// The popup calls 'openAction' on load. handleAction decides:
//   - already saved   -> remove silently, return {removed:true} (popup closes itself, no panel shown)
//   - not saved       -> save, return {link} (popup shows the edit form)
async function handleAction(tab) {
  const ok = await init();
  if (!ok) return { ok: false, error: '无法读取设置，请重新加载扩展' };
  if (isInternalPage(tab.url)) return { ok: false, error: '这个页面不能收藏' };
  if (!cfg.base || !cfg.secret) return { ok: false, error: '请先在设置里填 Shaarli 地址和 API 密钥', openOptions: true };
  if (!(await hasHostPermission(cfg.base))) return { ok: false, error: '请先打开设置页点一次“保存”，授予 Shaarli 站点权限', openOptions: true };
  try {
    const existing = await findExisting(tab.url);
    if (existing) {
      await deleteLink(existing.id);
      seen.set(tab.id, { url: tab.url, saved: false });
      await setSaved(tab.id, false);
      await syncActionPopup(tab.id); // re-enable popup for next click (save again)
      return { ok: true, removed: true };
    }
    const created = await addLink(tab);
    seen.set(tab.id, { url: tab.url, saved: true });
    await setSaved(tab.id, true);
    await syncActionPopup(tab.id); // disable popup so next click removes silently
    return { ok: true, link: created, base: cfg.base, removed: false };
  } catch (e) {
    await setSaved(tab.id, false);
    return { ok: false, error: actionError(e) };
  }
}

// Fallback for builds where default_popup is not honored: do the same thing directly.
chrome.action.onClicked.addListener(async (tab) => {
  const r = await handleAction(tab);
  if (!r.ok) { notify(r.error); if (r.openOptions) openOptions(); return; }
  notify(r.removed ? '已从 Shaarli 取消收藏' : '已收藏到 Shaarli');
});

// ---------- passive status indicator ----------
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!ready || !cfg.autoCheck) return;
  const url = tab && tab.url;
  if (!url || !/^https?:/i.test(url)) {
    seen.delete(tabId);
    setSaved(tabId, false);
    syncActionPopup(tabId);
    return;
  }
  const prev = seen.get(tabId);
  if (prev && prev.url === url) {
    setSaved(tabId, prev.saved);
    syncActionPopup(tabId);
    return;
  }
  clearTimeout(timers.get(tabId));
  timers.set(tabId, setTimeout(() => refreshBadge(tabId, url), 350));
});

// Switching tabs: re-evaluate whether the new active page is saved (popup on/off).
chrome.tabs.onActivated.addListener((active) => {
  if (!ready || !cfg.autoCheck) return;
  setTimeout(async () => {
    try {
      const tab = await chrome.tabs.get(active.tabId);
      if (tab && /^https?:/i.test(tab.url || '')) {
        const prev = seen.get(active.tabId);
        if (prev && prev.url === tab.url) syncActionPopup(active.tabId);
        else refreshBadge(active.tabId, tab.url);
      } else {
        syncActionPopup(active.tabId);
      }
    } catch (e) { /* ignore */ }
  }, 200);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  clearTimeout(timers.get(tabId));
  timers.delete(tabId);
  seen.delete(tabId);
});

// ---------- context menus ----------
const MENU_MINE = 'shaarli-menu-mine';
const MENU_PRO  = 'shaarli-menu-pro';

async function buildContextMenus() {
  try {
    await chrome.contextMenus.removeAll();
    chrome.contextMenus.create({
      id: MENU_MINE,
      title: '我的收藏（打开 Shaarli）',
      contexts: ['page', 'link', 'selection', 'editable'],
    });
    chrome.contextMenus.create({
      id: MENU_PRO,
      title: '添加收藏 Pro（自定义标题/标签/说明）',
      contexts: ['page', 'link', 'selection'],
    });
  } catch (e) {
    console.error('[shaarli] context menu create failed', e);
  }
}

chrome.runtime.onInstalled.addListener(() => { init(); buildContextMenus(); });
chrome.runtime.onStartup.addListener(() => { init(); buildContextMenus(); });

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const ok = await init();
  if (!ok) { notify('无法读取设置，请重新加载扩展'); return; }

  if (info.menuItemId === MENU_MINE) {
    if (!cfg.base) {
      notify('请先到设置里填 Shaarli 地址');
      openOptions();
      return;
    }
    chrome.tabs.create({ url: cfg.base }).catch(() => notify('无法打开 Shaarli'));
    return;
  }

  if (info.menuItemId === MENU_PRO) {
    if (!cfg.base || !cfg.secret) {
      notify('请先在设置里填 Shaarli 地址和 API 密钥');
      openOptions();
      return;
    }
    if (!(await hasHostPermission(cfg.base))) {
      notify('请先打开设置页点一次“保存”，授予 Shaarli 站点权限');
      openOptions();
      return;
    }
    const pageUrl = info.linkUrl || (tab && tab.url) || '';
    const pageTitle = (tab && tab.title) || pageUrl;
    const selection = (info.selectionText || '').trim();
    const q = new URLSearchParams({
      url: pageUrl,
      title: pageTitle,
      note: selection,
    });
    chrome.tabs.create({
      url: chrome.runtime.getURL('add.html') + '?' + q.toString(),
    }).catch(() => notify('无法打开收藏表单'));
  }
});

// ---------- messages from options page ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.type === 'reload') {
    init().then(() => {
      seen.clear();
      sendResponse({ ok: true });
    });
    return true;
  }
  if (msg.type === 'test') {
    (async () => {
      const conf = {
        base: String(msg.base || '').replace(/\/+$/, ''),
        secret: String(msg.secret || ''),
      };
      if (!conf.base || !conf.secret) return { ok: false, error: '请先填地址和 API 密钥' };
      try {
        // Diagnose host permission explicitly (Firefox-specific failures are often permission-related).
        let origin = '';
        try { origin = new URL(conf.base).origin + '/*'; } catch (e) { return { ok: false, error: 'Shaarli 地址格式无效' }; }
        let hasPerm = false;
        try { hasPerm = await chrome.permissions.contains({ origins: [origin] }); } catch (e) { /* ignore */ }
        const res = await apiFetch('/info', {}, conf);
        if (res.status === 401 || res.status === 0) return { ok: false, error: 'API 密钥无效或服务器时间不同步' };
        if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
        const info = await res.json();
        return { ok: true, info };
      } catch (e) {
        const detail = (e && e.message ? e.message : String(e)) +
          (e && e.cause && e.cause.message ? ' | ' + e.cause.message : '');
        let origin = '';
        try { origin = new URL(conf.base).origin + '/*'; } catch (x) { /* ignore */ }
        let hasPerm = 'unknown';
        try { hasPerm = String(await chrome.permissions.contains({ origins: [origin] })); } catch (x) { /* ignore */ }
        return { ok: false, error: '网络错误：' + detail + '（站点权限：' + hasPerm + '）' };
      }
    })().then(sendResponse);
    return true;
  }
  if (msg.type === 'openAction') {
    (async () => {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        const tab = tabs && tabs[0];
        if (!tab) return { ok: false, error: '找不到当前标签页' };
        return await handleAction(tab);
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    })().then(sendResponse);
    return true;
  }
  if (msg.type === 'removeLink') {
    (async () => {
      const id = String(msg.id || '');
      if (!id) return { ok: false, error: '缺少书签 ID' };
      try {
        await init();
        await deleteLink(id);
        seen.clear();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: actionError(e) };
      }
    })().then(sendResponse);
    return true;
  }
  if (msg.type === 'updateLink') {
    (async () => {
      await init();
      if (!cfg.base || !cfg.secret) return { ok: false, error: '请先在设置里填地址和 API 密钥' };
      const id = String(msg.id || '');
      if (!id) return { ok: false, error: '缺少书签 ID' };
      const body = {
        url: String(msg.url || ''),
        title: String(msg.title || '').trim() || String(msg.url || ''),
        description: String(msg.description || ''),
        tags: Array.isArray(msg.tags)
          ? msg.tags.map((t) => String(t).trim()).filter(Boolean)
          : String(msg.tags || '').split(/[\s,，]+/).map((t) => t.trim()).filter(Boolean),
        private: msg.private === true,
      };
      try {
        const res = await apiFetch('/links/' + encodeURIComponent(id), { method: 'PUT', body });
        if (res.status === 200) {
          seen.clear();
          return { ok: true };
        }
        if (res.status === 401 || res.status === 0) return { ok: false, error: 'API 密钥无效或服务器时间不同步' };
        let m = '';
        try { const j = await res.json(); m = j && j.message ? j.message : ''; } catch (e) { /* ignore */ }
        return { ok: false, error: 'Shaarli 返回错误：' + res.status + (m ? ' ' + m : '') };
      } catch (e) {
        return { ok: false, error: actionError(e) };
      }
    })().then(sendResponse);
    return true;
  }
  if (msg.type === 'addPro') {
    (async () => {
      const ok = await init();
      if (!ok) return { ok: false, error: '无法读取设置，请重新加载扩展' };
      if (!cfg.base || !cfg.secret) return { ok: false, error: '请先在设置里填地址和 API 密钥' };
      if (!(await hasHostPermission(cfg.base))) return { ok: false, error: '站点权限未授予，请先到设置页点一次保存' };
      const rawUrl = String(msg.url || '').trim();
      if (!/^https?:/i.test(rawUrl)) return { ok: false, error: '链接地址无效' };
      const body = {
        url: rawUrl,
        title: String(msg.title || '').trim() || rawUrl,
        description: String(msg.description || ''),
        tags: Array.isArray(msg.tags)
          ? msg.tags.map((t) => String(t).trim()).filter(Boolean)
          : String(msg.tags || '').split(/[\s,，]+/).map((t) => t.trim()).filter(Boolean),
        private: msg.private === true,
      };
      try {
        const existing = await findExisting(rawUrl);
        if (existing) {
          return { ok: false, error: '这条已经在 Shaarli 里了（可在 Shaarli 里编辑）', duplicate: true };
        }
        const res = await apiFetch('/links', { method: 'POST', body });
        if (res.status === 201 || res.status === 200) {
          seen.clear();
          return { ok: true, url: rawUrl };
        }
        if (res.status === 409) {
          return { ok: false, error: '这条已经在 Shaarli 里了', duplicate: true };
        }
        if (res.status === 401 || res.status === 0) return { ok: false, error: 'API 密钥无效或服务器时间不同步' };
        let m = '';
        try { const j = await res.json(); m = j && j.message ? j.message : ''; } catch (e) { /* ignore */ }
        return { ok: false, error: 'Shaarli 返回错误：' + res.status + (m ? ' ' + m : '') };
      } catch (e) {
        return { ok: false, error: actionError(e) };
      }
    })().then(sendResponse);
    return true;
  }
  return false;
});
chrome.storage.onChanged.addListener((changes, area) => {
  if ((area === 'sync' && changes.shaarliUrl) ||
      (area === 'local' && (changes.apiSecret || changes.defaultPrivate || changes.autoCheck))) {
    init().then(() => seen.clear());
  }
});
init();
