# Read Together 2.0 · 共读书房

**简体中文** · [English](README.en.md)

和自己的 AI 共读一本书。你读到第三章，它读到第七章，各自的进度互不打扰。哪天又翻到那句划过线的话，还能看见当时你们聊了什么。

**[在线试读](https://sia-archer.github.io/read-together/) · [界面预览](https://sia-archer.github.io/read-together/preview/) · [下载 2.0（ZIP）](https://github.com/Sia-Archer/read-together/archive/refs/heads/main.zip) · [安装与更新](#开始使用) · [使用协议](LICENSE)**

**[最近更新 · rev21](CHANGELOG.md)**　修复手机搜索时页面突然放大的问题。在线试读的头像和名字只在当前页面预览。

[![共读书房：在《玫瑰与潮汐》的原句旁，聊起夹在旧书里的花](https://sia-archer.github.io/read-together/preview/reading.jpg)](docs/images/reading.png)

在线试读有 6 本样书，打开就能读。选中一句，点「给共读者看」，就能在原句旁看到预设回复。试读无需安装，不连接你的 AI，也不支持导入或导出。

## 在书里聊一句

- **留给自己**：点「划线」标出喜欢的句子，或点「写一句」记下想法。这两步都不会发给 AI。
- **给它看**：点「给共读者看」，可以只分享原文，也可以附上批注。AI 能看到你选中的句子和它所在的段落，回答就留在原句旁。
- **接着聊**：点开划线，发一句「为什么？」就能继续。能接上前文时，书房只附一小段引文，不重复发整段。换了对话、找不到前文，或直接连接模型时，书房会带上原文所在的段落、批注和最近几条回复。
- **回到原文**：搜一句书摘、一条批注或回复，点「看原文」就能翻回那一页。接入书房工具的 AI 也能帮你找书里的人物、翻出旧讨论，或自己挑一句写下感想。

## 换个屏幕，接着读

手机和电脑打开同一座书房，就能接着上次的进度读。把书房连到 ChatGPT 后，也可以在对话里打开书架、翻页，和它聊起刚读到的那一段。

[![手机、电脑与 ChatGPT 中的书房：手机和电脑展示样书，ChatGPT 展示实机界面与示例对话](https://sia-archer.github.io/read-together/preview/screens.jpg)](docs/images/screens.png)

- **把书放上架**：导入 TXT、Markdown、EPUB、DOCX 或带文字层的 PDF，也可以直接粘贴正文。
- **整理书架**：按书名或作者搜索，自建分组，区分在读、未读和已读。误删的书可以从回收站找回。
- **按自己的习惯读**：调字号、换纸张颜色、加书签、跨页划线。点页码就能按页数或百分比跳转。
- **带上以前的笔记**：在对应的书里粘贴微信读书笔记，先看看哪些摘录找到了原文、哪些重复或没找到，再确认导入。
- **留一份自己的记录**：把一本书或整个书架的划线、批注和对话导出为 Markdown、纯文本或 JSON。

## 一起读过的日子

哪天读得最晚？那天手里是哪本书？从周报、月报翻到年报，或回看全部记录。沿着曲线点一天，就能看到那天的阅读时长、划线、批注和回复。

[![共读周报：阅读曲线、本周书目和特别的日子](https://sia-archer.github.io/read-together/preview/journal.jpg)](docs/images/journal.png)

可以单独看你或共读者的记录，也可以选「一起」。两个人都能设置头像和昵称，改名后，以前的批注也会显示新名字。

## 开始使用

支持 macOS、Linux 和 Windows。首次启动时按提示设置密码和昵称，只想自己读，遇到 AI 连接提示直接回车。更新前先按 `Ctrl+C` 退出书房，备份书库。

**Windows** 请先安装 Node.js 24 或更高版本，解压 ZIP 后双击 `启动书房.cmd`。更新时双击新版包里的 `一键更新.cmd`，修改密码或聊天连接用 `重新设置.cmd`。用普通账户运行即可，详见[安装与备份恢复](docs/quick-start.md)。

### macOS 和 Linux 终端安装与更新（已安装 Git）

**一键安装** · 首次运行会下载代码并启动书房。

```sh
git clone https://github.com/Sia-Archer/read-together.git "$HOME/read-together-src" && sh "$HOME/read-together-src/启动书房.command"
```

以后打开书房，运行 `sh "$HOME/read-together-src/启动书房.command"`，不用重新下载。

**一键更新** · 适用于上面命令安装的 2.0，拉取新版后自动更新并启动。

```sh
cd "$HOME/read-together-src" && git pull --ff-only && sh 一键更新.command
```

### macOS 和 Linux 下载 ZIP（不用 Git）

解压后，Mac 双击下方的文件；Linux 在解压目录运行 `sh 文件名`。

- **安装或打开** · `启动书房.command`
- **更新或迁移旧书库** · 下载并解压新版，运行新版里的 `一键更新.command`，不用重新导书。
- **更换密码、模型或聊天连接** · `重新设置.command`

[安装与备份恢复](docs/quick-start.md) · [连接自己的 AI](docs/chat.md) · [在 ChatGPT 里共读](docs/chat.md#在-chatgpt-里共读)

## 署名与使用协议

**Read Together · Sia-Archer**　[个人非商业使用许可协议与致谢](LICENSE)

协议涵盖的原创内容可供个人免费自用、私下修改，请保留署名。未经书面许可，不得商用、为他人代部署、转发安装包或换皮发布。欢迎分享官方链接。

---

那本书借给你以前，我特意在里面夹了一支铅笔。
