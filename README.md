# Add to Shaarli

把网页**一键收藏到你自己的 Shaarli 书签服务器**的浏览器扩展。支持 **Chrome / Edge / Firefox**,Manifest V3。只跟你配置的服务器通信,不经过第三方,没有账号,没有追踪。

## 下载 / 安装

### 推荐:从商店安装(自动签名,最省事)

| 浏览器 | 商店 | 直链 |
|---|---|---|
| Chrome / Edge | Microsoft Edge Add-ons | [Add to Shaarli](https://microsoftedge.microsoft.com/addons/detail/iibgoecnmlpdjklcilbfecekeadfllbk) |
| Firefox | Firefox Add-ons (AMO) | [Add to Shaarli](https://addons.mozilla.org/firefox/addon/add-to-shaarli/) |

> 1.9.2 已在两个商店上架通过审核。商店版带官方签名,装了能一直用、能自动更新。

### 备用:直接下载安装包

| 浏览器 | 文件 | 说明 |
|---|---|---|
| Firefox | [Add-to-Shaarli-firefox-1.9.2.xpi](../../releases/download/v1.9.2/Add-to-Shaarli-firefox-1.9.2.xpi) | **Mozilla 官方签名版**,拖入 Firefox 即可安装 |
| Chrome / Edge | [Add-to-Shaarli-chromium-1.9.2.crx](../../releases/download/v1.9.2/Add-to-Shaarli-chromium-1.9.2.crx) | **Microsoft Edge 商店签名版**,可直接拖入 Edge 安装 |

### 源码
| 文件 | 说明 |
|---|---|
| [Add-to-Shaarli-source-1.9.2.zip](../../releases/download/v1.9.2/Add-to-Shaarli-source-1.9.2.zip) | 完整工程源码(src/platforms/build),可自己构建或审阅 |

## 功能

- **点工具栏图标** → 立即收藏当前页(`POST /api/v1/links`),并在图标正下方弹出原生菜单(标题/网址/标签/备注可改)。
- **已收藏再点一下** → 静默取消收藏,不弹菜单(星标式开关)。
- 菜单底部三按钮:**我的书签**(打开 Shaarli 首页)、**关闭**、**保存修改**;右上角 ⚙ 打开设置。
- **保存修改**走 `PUT /api/v1/links/{id}`,只改这一条,不重复收藏。
- 已收藏页面图标显示 ✓ 角标。
- 网页右键:「我的收藏」/「添加收藏 Pro」(选中文字自动填入说明)。

## 首次配置

1. 点图标右上角 ⚙ 打开设置。
2. 填 **Shaarli 地址**(如 `https://shaarli.example.com`)和 **API 密钥**(Shaarli → 工具 → 配置 → API secret)。
3. 点保存,允许访问你的 Shaarli 站点;点「测试连接」确认 REST API 可用。
4. 回任意网页点图标即可收藏。

> 需要你自己的 Shaarli 开启 REST API 和 URL rewriting(新版默认支持);浏览器与服务器时间保持同步(NTP),因为 API 令牌基于时间。

## 隐私

API 密钥只存在浏览器 `chrome.storage.local`,不同步、不上传,只发往你自己配置的 Shaarli。没有统计、广告、追踪、远程代码。详见 [隐私政策](https://zhuhaisto.github.io/add-to-shaarli/privacy-policy.html)。

## 从源码构建

```
node build.cjs            # 出所有平台包到 out/
node build.cjs firefox    # 只出 Firefox 包
```

结构:
```
src/                    # 共享源码(js/html/icons/locales)
platforms/chromium/     # Chrome/Edge manifest
platforms/firefox/      # Firefox manifest
out/                    # 构建产物
build.cjs / pack.py     # 构建脚本
extension/              # 旧的单平台源码(兼容保留)
```

## 许可

MIT,见 [LICENSE](LICENSE)。版本历史见 [CHANGELOG.md](CHANGELOG.md)。
