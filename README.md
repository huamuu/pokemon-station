# 宝可梦同人资源站 (pokemon-station)

纯静态、零依赖的宝可梦同人游戏资源站模板，直接托管于 **GitHub Pages**。

## 功能特性

- **零构建纯静态**：直接托管 `index.html`、`app.css`、`app.js` 与 `games.json`，无需任何后端或打包工具
- **搜索与标签筛选**：按名称、平台、标签快速查找游戏
- **本地收藏 & 主题切换**：支持收藏常用资源、深色/浅色模式持久化
- **版本更新提醒**：修改 `games.json` 中游戏的 `version` 字段，用户端自动亮起「有更新」角标
- **一键复制提取码**：详情页点击下载按钮自动复制提取码并打开网盘链接
- **PWA 支持**：手机浏览器可「添加到主屏幕」作为独立应用打开

## 如何新增或更新游戏资源

直接编辑根目录下的 `games.json` 文件，在 `games` 数组中添加或修改条目即可：

```json
{
  "id": "my-game",
  "title": "游戏名称",
  "subtitle": "英文名或版本说明",
  "version": "v1.0.0",
  "updatedAt": "2026-12-20",
  "platform": "PC / RPG Maker XP",
  "tags": ["PC同人", "中文汉化"],
  "cover": "封面图片相对路径或外链（可留空）",
  "authors": { "original": "原作者", "translation": "汉化者" },
  "description": "游戏简介",
  "features": ["特色1", "特色2"],
  "links": [
    { "name": "百度网盘", "url": "https://pan.baidu.com/...", "code": "1234" }
  ]
}
```

保存并提交到 `main` 分支后，GitHub Pages 会在约 1 分钟内自动更新线上页面。
