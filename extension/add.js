// add.js — Pro form: custom title / tags / description / private.
document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const status = $('status');

  // Prefill from the context menu query string (url / title / note).
  const q = new URLSearchParams(location.search);
  $('url').value = q.get('url') || '';
  $('title').value = q.get('title') || '';
  $('description').value = q.get('note') || '';

  function say(text, isError) {
    status.textContent = text;
    status.style.color = isError ? '#a00' : '#075';
  }

  $('save').addEventListener('click', async () => {
    const url = $('url').value.trim();
    const title = $('title').value.trim();
    const tags = $('tags').value.trim();
    const description = $('description').value;
    const isPrivate = $('private').checked;

    if (!/^https?:\/\//i.test(url)) {
      say('请填写有效的 http:// 或 https:// 链接。', true);
      return;
    }
    say('正在保存…', false);
    try {
      const r = await chrome.runtime.sendMessage({
        type: 'addPro',
        url, title, tags, description, private: isPrivate,
      });
      if (!r || !r.ok) {
        say('保存失败：' + ((r && r.error) || '未知错误'), true);
        return;
      }
      say('已收藏到 Shaarli，可关闭此标签页。', false);
      setTimeout(() => {
        try { window.close(); } catch (e) { /* opened as tab; leave it */ }
      }, 900);
    } catch (e) {
      say('保存失败：' + ((e && e.message) || e), true);
    }
  });

  $('cancel').addEventListener('click', () => {
    try { window.close(); } catch (e) { /* ignore */ }
  });
});
