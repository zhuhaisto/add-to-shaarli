// options.js — settings UI. URL stays in sync (backward compatible with 1.5.2);
// the API secret and toggles stay in local storage and never leave this browser.
document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const result = $('result');

  function show(text, isError) {
    result.textContent = text;
    result.style.display = 'block';
    result.style.color = isError ? '#a00' : '#075';
  }

  chrome.storage.sync.get(['shaarliUrl'], (res) => {
    if (res.shaarliUrl && res.shaarliUrl !== 'https://your-shaarli-url.example.com') {
      $('url').value = res.shaarliUrl;
    }
  });
  chrome.storage.local.get(['apiSecret', 'defaultPrivate', 'autoCheck'], (res) => {
    if (res.apiSecret) $('secret').value = res.apiSecret;
    if (typeof res.defaultPrivate === 'boolean') $('private').checked = res.defaultPrivate;
    if (typeof res.autoCheck === 'boolean') $('autocheck').checked = res.autoCheck;
  });

  function validUrl(raw) {
    try {
      const u = new URL(raw);
      return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password;
    } catch (e) {
      return false;
    }
  }

  function readForm() {
    return {
      base: $('url').value.trim().replace(/\/+$/, ''),
      secret: $('secret').value.trim(),
      defaultPrivate: $('private').checked,
      autoCheck: $('autocheck').checked,
    };
  }

  $('save').addEventListener('click', async () => {
    const v = readForm();
    if (!validUrl(v.base)) {
      show('请输入有效的 http:// 或 https:// 地址（不要带用户名/密码）。', true);
      return;
    }
    if (!v.secret) {
      show('请填 API 密钥。位置：Shaarli → 工具 → 配置 → API 密钥。', true);
      return;
    }
    // Ask for the concrete host while still inside the click gesture.
    let granted = true;
    try {
      granted = await chrome.permissions.request({ origins: [new URL(v.base).origin + '/*'] });
    } catch (e) {
      granted = false;
    }
    await chrome.storage.sync.set({ shaarliUrl: v.base });
    await chrome.storage.local.set({
      apiSecret: v.secret,
      defaultPrivate: v.defaultPrivate,
      autoCheck: v.autoCheck,
    });
    await chrome.runtime.sendMessage({ type: 'reload' }).catch(() => {});
    show(granted
      ? '已保存。点工具栏图标收藏当前页；已收藏的再点一下即取消收藏，图标 ✓ 会同步消失。'
      : '已保存，但站点权限被拒绝：请到扩展详情 → 站点访问权限，允许访问你的 Shaarli 域名。', !granted);
  });

  $('test').addEventListener('click', async () => {
    const v = readForm();
    if (!validUrl(v.base) || !v.secret) {
      show('请先填好地址和 API 密钥再测试。', true);
      return;
    }
    // MV3 needs host permission before fetch; grant it here too (Save is not required first).
    let granted = true;
    try {
      granted = await chrome.permissions.request({ origins: [new URL(v.base).origin + '/*'] });
    } catch (e) {
      granted = false;
    }
    if (!granted) {
      show('未授予站点权限。请在弹窗中允许访问你的 Shaarli 域名后重试。', true);
      return;
    }
    show('正在连接…', false);
    try {
      const r = await chrome.runtime.sendMessage({ type: 'test', base: v.base, secret: v.secret });
      if (!r || !r.ok) {
        show('连接失败：' + ((r && r.error) || '未知错误'), true);
        return;
      }
      const info = r.info || {};
      const count = (info.global_counter != null) ? '\n书签总数：' + info.global_counter : '';
      const title = (info.settings && info.settings.title) ? '\n站点标题：' + info.settings.title : '';
      show('连接成功。REST API 可用。' + count + title, false);
    } catch (e) {
      show('连接失败：' + ((e && e.message) || e), true);
    }
  });
});
