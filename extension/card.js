// card.js — runs in the native toolbar popup (opens right under the icon).
// On load: call background 'openAction'.
//   already saved -> background removes it and returns {removed:true} -> close immediately (no panel).
//   not saved     -> background saves it and returns {link,base} -> show the edit form.
(function () {
  'use strict';
  const HIDE_MS = 6000;
  let hideTimer = null;
  let paused = false;
  let link = null;
  let baseUrl = '';
  const $ = (id) => document.getElementById(id);

  function say(text, ok) {
    const m = $('msg');
    m.textContent = text;
    m.className = 'msg' + (ok ? ' ok' : '');
  }
  function clearHide() { if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; } }
  function scheduleHide() {
    clearHide();
    if (paused) return;
    hideTimer = setTimeout(() => window.close(), HIDE_MS);
  }

  function fill(l) {
    $('loading').style.display = 'none';
    $('form').style.display = 'block';
    $('title').value = l.title || '';
    $('url').value = l.url || '';
    $('tags').value = Array.isArray(l.tags) ? l.tags.join(' ') : (l.tags || '');
    $('description').value = l.description || '';
    $('private').checked = !!l.private;
    $('statusLine').textContent = '刚收藏成功，可直接修改标题、标签和备注。';
    clearHide();
    scheduleHide();
  }

  async function boot() {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'openAction' });
      if (r && r.ok && r.removed) { window.close(); return; } // click-again = silent remove
      if (!r || !r.ok) {
        say((r && r.error) || '收藏失败', false);
        $('loading').style.display = 'none';
        $('form').style.display = 'block';
        $('save').disabled = true;
        // Not a bookmarkable page (e.g. blank/new tab): show a neutral header,
        // keep "My bookmarks" usable so the user can still open Shaarli.
        const h = document.querySelector('h3');
        if (h) h.textContent = 'Add to Shaarli';
        const sl = $('statusLine');
        if (sl) sl.textContent = '当前页面无法收藏,可从下方按钮打开你的书签。';
        return;
      }
      link = r.link;
      baseUrl = r.base || '';
      fill(link);
    } catch (e) {
      say('出错了:' + (e && e.message || e), false);
    }
  }

  $('bookmarks').addEventListener('click', async () => {
    // Read the configured Shaarli URL at click time so this works even when
    // openAction failed (blank/internal pages never populate baseUrl).
    let url = baseUrl;
    try {
      const res = await chrome.storage.sync.get(['shaarliUrl']);
      if (res && res.shaarliUrl) url = res.shaarliUrl;
    } catch (e) { /* fall back to baseUrl */ }
    if (url) window.open(url, '_blank', 'noopener');
    else say('请先在设置里填 Shaarli 地址', false);
    window.close();
  });
  $('gear').addEventListener('click', () => {
    try { chrome.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
    window.close();
  });
  $('close').addEventListener('click', () => window.close());

  $('save').addEventListener('click', async () => {
    if (!link || link.id == null) { say('没有可修改的书签 ID', false); return; }
    clearHide();
    const tags = $('tags').value.split(/[\s,，]+/).filter(Boolean);
    say('正在保存…', true);
    try {
      const r = await chrome.runtime.sendMessage({
        type: 'updateLink', id: link.id, url: $('url').value, title: $('title').value,
        tags, description: $('description').value, private: $('private').checked,
      });
      if (r && r.ok) { say('已保存', true); setTimeout(() => window.close(), 500); }
      else say('保存失败:' + ((r && r.error) || '未知错误'), false);
    } catch (e) { say('保存失败:' + (e && e.message || e), false); }
    scheduleHide();
  });

  document.body.addEventListener('mouseenter', () => { paused = true; clearHide(); });
  document.body.addEventListener('mouseleave', () => { paused = false; scheduleHide(); });

  boot();
})();
