# Add to Shaarli

一个把网页**一键收藏到你自己的 Shaarli 书签服务器**的浏览器扩展(Chrome / Edge,Manifest V3)。

核心特点:**点一下就收藏**,图标下方立刻弹出原生菜单(就是 Chrome/Edge 其他插件那种)——标题、网址、标签、备注都能改,改完点「保存修改」是直接修改这条收藏,不会重复新建。点页面别处或按 Esc,菜单立刻消失(浏览器原生行为)。鼠标移进菜单会暂停自动关闭,移开 6 秒后自动消失。

---

## 它解决什么问题

Shaarli 官方/老版插件的做法是:点图标 → 弹出一个窗口 → 在 Shaarli 页面里再点一次「保存」。两步,而且没法在收藏时顺手改标题和标签。

这个扩展改成(v2.0.0):

1. **点图标 = 已收藏**(直接调 Shaarli REST API `POST /api/v1/links`),同时**图标正下方弹出原生菜单**。
2. 菜单里就是可编辑表单:标题、网址、标签、备注、私有。保存走 `PUT /api/v1/links/{id}`,是修改,不会重复新建。
3. **点页面别处 / 按 Esc → 菜单立刻消失**(浏览器原生 popup 行为);鼠标移入暂停自动关闭,移开 6 秒后自动消失。
4. 工具栏图标对**已收藏**的页面显示 ✓ 角标;菜单里也有「取消收藏」按钮(`DELETE`)。
4. 网页里右键:
   - 「我的收藏(打开 Shaarli)」
   - 「添加收藏 Pro(自定义标题/标签/说明)」——选中文字会自动填进说明。

## 安装

### 方式一:直接加载本仓库源码(开发模式)
1. 下载/克隆本仓库。
2. Chrome / Edge 打开 `chrome://extensions`(Edge 是 `edge://extensions`),打开「开发者模式」。
3. 点「加载已解压的扩展程序」,选择本仓库的 `extension/` 目录。

### 方式二:安装打包好的 zip
见 [Releases](../../releases) 里的 zip(解压后按方式一加载,或在支持 zip 安装的分支浏览器里直接选 zip)。

## 首次配置(必须)

1. 点插件图标 → 「选项」,或 `chrome://extensions` → 详情 → 扩展程序选项。
2. 填:
   - **Shaarli 地址**:例如 `https://shaarli.example.com`
   - **API 密钥**:Shaarli → 工具/管理 → 配置 → API secret
3. 点「保存」,并在弹窗中允许访问你的 Shaarli 站点。
4. 点「测试连接」确认成功。

> 需要你的 Shaarli 开启 REST API(新版默认开启)和 URL rewriting;浏览器与服务器时间保持同步(NTP),因为 API 令牌基于时间。

## 隐私

- API 密钥只存在浏览器 `chrome.storage.local`,**不同步、不上传**,只用于向你自己配置的 Shaarli 发请求。
- 扩展不收集、不分析、不出售任何数据,没有远程代码,没有统计脚本。
- 完整说明见 [PRIVACY.md](PRIVACY.md),公开页面版见 [privacy-policy.html](privacy-policy.html)(可放到 GitHub Pages 作为商店的隐私政策 URL)。

## 目录结构

```
extension/        # 扩展源码(可直接"加载已解压")
  manifest.json
  background.js   # 服务端逻辑:JWT、增删改查、右键菜单、状态角标
  card.html/js    # 工具栏原生弹窗(图标正下方):打开即收藏 + 可编辑表单
  options.*       # 设置页
  add.*           # Pro 表单页
  icons/          # 图标
  _locales/       # 语言资源
releases/         # 各版本发布包与回退基线
```

## 版本

见 [CHANGELOG.md](CHANGELOG.md)。

## 许可

见 [LICENSE](LICENSE)。
