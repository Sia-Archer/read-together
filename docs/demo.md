# 在本机运行 Demo

<details>
<summary><strong>仅体验样书和预设回复，不连接个人书库</strong></summary>

1. 准备好 Python 3.8 或更高版本。在同时包含 `site/` 和 `LICENSE` 的目录打开终端。
2. 在 macOS 或 Linux 上运行：

   ```sh
   python3 -m http.server 8765 --bind 127.0.0.1 --directory site
   ```

   Windows 安装了 Python 启动器时，把开头的 `python3` 换成 `py -3`。
3. 保持终端打开，用**同一台电脑**的浏览器访问 [本机演示页](http://127.0.0.1:8765/)。看到「互动试读」和示例书架就可以开始了。结束时回到终端按 `Ctrl+C`。

**Demo 不支持导入或导出。** 「＋」和带锁的导入、导出菜单只显示说明，不会打开文件选择器或生成下载。使用自己的书请看[自部署版](../README.md#开始使用)。

**试一遍**：打开一本示例书，选中一句话，点「给共读者看」。看到预设回复后，点「看原文」跳回书里。

**演示记录只保存在当前浏览器里。** 更换浏览器、地址或端口不会同步记录；重置演示或清除网站数据会清掉演示改动。旧开发版导入的个人书籍不会出现在样书列表中，请勿为找回旧数据而清除浏览器存储。

</details>

## 演示文件

| 当前演示目录 | 内容 |
| --- | --- |
| `site/index.html`、`site/ink.css` | 演示入口与页面样式 |
| `site/room.js`、`site/reading.js` | 书架、阅读、划线和页边对话 |
| `site/journal.js`、`site/transfer.js` | 共读报告、头像设置、样书限制提示 |
| `site/sample.js`、`site/covers/` | 示例文字与封面 |

Demo 只从 `site/` 提供静态文件。导入与导出功能在 `server/import-ui.js`，仅由自部署服务提供。不要将整个项目目录作为静态站点根目录。
