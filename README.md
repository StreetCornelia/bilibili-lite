# Bilibili Lite

一个只做三件事的哔哩哔哩桌面网页用户脚本，从 [Bilibili-Evolved](https://github.com/the1812/Bilibili-Evolved) 里挑了最常用的几项，去掉整套组件框架后重写：

- **记住倍速 + 扩展倍速**：在播放器倍速菜单里选一次，之后所有视频都还原这个倍速；菜单按从大到小排列（大的在上），额外提供 1.75x、2.5x、3.0x 档位（可自行配置）。
- **记住播放器模式**：宽屏和网页全屏互斥，上次用的是哪一个，下次进入视频页就还原哪一个；退出到普通模式也会被记住。
- **F 键网页全屏**：按 `F` 直接切换网页全屏，覆盖站点同按键的默认行为。
- **宽屏下标题与右侧栏一起下移**：只在宽屏（播放器盖住右栏）时，标题和整个右侧栏（UP 主卡片、弹幕列表、相关推荐）一起落到播放器下方并保持并排；普通模式和网页全屏保持 B 站原样。
- **播放器置顶**：进入视频页时就已经是「播放器在上、视频标题和 UP 信息在下」的布局，不会先显示原布局再跳动。

## 安装

先安装 [Tampermonkey](https://www.tampermonkey.net/)。

### 从 Greasy Fork 安装（推荐）

<https://greasyfork.org/zh-CN/scripts/607824>

从 Greasy Fork 安装后，脚本更新也走 Greasy Fork，Tampermonkey 会定期检查。本仓库已配置好 Greasy Fork 的 Webhook，推送新版本后会自动同步。

### 从 GitHub 安装

打开下面的 raw 链接，Tampermonkey 会弹出安装页：

```text
https://raw.githubusercontent.com/StreetCornelia/bilibili-lite/refs/heads/main/bilibili-lite.user.js
```

### 手动安装

1. 打开 Tampermonkey 管理面板 →「添加新脚本」。
2. 清空编辑器里的模板，粘贴 [`bilibili-lite.user.js`](./bilibili-lite.user.js) 全文。
3. 保存，然后打开任意 B 站视频页刷新。

## Greasy Fork 自动更新

首次需要在 Greasy Fork 手动发布一次，之后只要推送 GitHub，Greasy Fork 就会自动拉取新版本。

当前状态：脚本已发布（<https://greasyfork.org/zh-CN/scripts/607824>），仓库 Webhook 已配置；只需确认脚本管理页「源代码同步」的链接已填写。

1. 脚本管理页 →「源代码同步」，同步链接填：

   ```text
   https://raw.githubusercontent.com/StreetCornelia/bilibili-lite/refs/heads/main/bilibili-lite.user.js
   ```

   同步方式选「自动」，保存。
2. Webhook 已在仓库 Settings → Webhooks 中配置（push 事件），无需重复添加。
3. 以后发布新版本：更新脚本头部的 `@version` 和 [CHANGELOG](./CHANGELOG.md)，提交并推送。Webhook 检测到脚本文件变化后，Greasy Fork 会自动同步。

## 配置

没有设置菜单。脚本顶部的 `CONFIG` 对象就是配置面，改完刷新页面生效：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `rememberRate` | `true` | 是否记住倍速 |
| `extraRates` | `[1.75, 2.5, 3.0]` | 追加到倍速菜单的档位，范围 0.0625 ~ 16 |
| `rememberPlayerMode` | `true` | 是否记住宽屏 / 网页全屏 |
| `webFullscreenKey` | `'f'` | 切换网页全屏的按键，留空字符串可关闭 |
| `playerOnTop` | `true` | 是否把播放器置顶、标题移到下方 |
| `playerTopMargin` | `20` | 置顶后播放器距页面顶部的留白（px） |

倍速和播放器模式记忆存在站点自己的 `localStorage` 里：

- `bilibili-lite.rate`
- `bilibili-lite.playerMode`（`normal` / `wide` / `web`）

旧版本的 `bilibili-lite.widescreen` 会自动迁移。想恢复默认，删掉这些项再刷新即可。

## 范围

- 注入页面：`www.bilibili.com` 全站（用户脚本管理器里只显示一条站点）；倍速和播放器模式只在包含播放器的页面生效，置顶布局只在 B 站视频页结构（左栏包含播放器）中生效。
- 只在桌面网页端生效。
- 倍速只记录「在倍速菜单里点选」的值，长按播放器的临时加速不会改写记忆。
- 宽屏 / 网页全屏只在播放器处于普通模式时还原；原生全屏和迷你播放器不参与记忆。

## 与 Bilibili-Evolved 的关系

本脚本是精简替代品，不是扩展。若同时安装 Bilibili-Evolved，请关闭它的「记忆倍速」「扩展倍速」「默认播放器模式」「播放器置顶」，否则两边会互相覆盖。

## 许可

MIT
