# 宝可梦同人资源站 (pokemon-station)

纯静态、零依赖的宝可梦同人游戏资源站，托管于 **GitHub Pages**：https://huamuu.github.io/pokemon-station/

## 功能特性

- **零构建纯静态**：`index.html` + `app.css` + `app.js` + `games.json`，无需后端与打包
- **搜索 / 标签 / 排序 / 收藏**：按名称、平台、作者、标签快速查找，支持最近更新、名称、平台三种排序
- **版本更新提醒**：修改游戏的 `version` 字段，用户端自动亮起「NEW 更新」角标并置顶
- **详情页**：截图画廊（点击放大）、网盘下载（一键复制提取码）、安装说明、更新日志、常见问题
- **可分享深链接**：`#/game/<id>` 直接打开指定游戏，手机按返回键即可关闭详情
- **国内访问降级**：GitHub Pages 加载失败时依次切换 jsDelivr → Fastly → GitHub Raw
- **PWA + 离线缓存**：Service Worker 缓存页面，二次访问秒开，可「添加到主屏幕」
- **深色模式、社交分享卡片、自定义 404 页面**

## 如何新增或更新游戏

编辑根目录 `games.json` 的 `games` 数组（除 `id`、`title` 外均为可选字段）：

```json
{
  "id": "my-game",
  "title": "游戏名称",
  "subtitle": "英文名或版本说明",
  "version": "v1.0.0",
  "updatedAt": "2026-12-20",
  "platform": "PC / RPG Maker XP",
  "tags": ["PC同人", "中文汉化"],
  "cover": "images/my-game-cover.webp",
  "authors": { "original": "原作者", "translation": "汉化者" },
  "description": "游戏简介",
  "features": ["特色1", "特色2"],
  "images": ["images/my-game-1.webp", "images/my-game-2.webp"],
  "links": [{ "name": "百度网盘", "url": "https://pan.baidu.com/...", "code": "1234" }],
  "install": ["自定义安装步骤（不填则按平台自动生成）"],
  "changelog": [{ "version": "v1.0.0", "date": "2026-12-20", "items": ["更新内容"] }],
  "faq": [{ "q": "问题", "a": "回答" }]
}
```

提交到 `main` 分支后约 1 分钟线上自动更新。如果修改了 `app.js` / `app.css` 等页面文件，请把 `sw.js` 里的 `CACHE_VERSION` 加 1，方便老用户及时拿到新版本。
