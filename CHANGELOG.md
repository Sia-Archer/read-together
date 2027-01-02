# 更新日志 · What’s new

[如何更新](docs/quick-start.md) · [Update instructions](README.en.md#getting-started)

本机安装的版本号在安装目录的 `package.json` 里，查看 `kitRevision`。更新前先停止书房、备份数据，再从新版解压目录运行「一键更新」：Windows 用 `.cmd`，macOS 用 `.command`，Linux 用 `sh 一键更新.command`。

For local installs, check `kitRevision` in the installed `package.json`. Stop the server and back up your data before running the update script from the new download.

## rev24 · 手机翻页 / Mobile page turns

自部署网页版按章节加载正文，提前准备前后章节。特别长的章节和没有目录的大书会分成小节，避免手机一次排完整本书。页码按当前小节计算，百分比仍对应全书。原有书籍不用重新导入。

想用手指翻页，点正文中间，打开「主题与设置」→「翻页」→「左右滑动」。原来的「两侧点按」也保留。

The self-hosted web reader now loads chapters on demand and preloads their neighbors. Very long chapters and books without a table of contents are split into smaller sections. Page numbers refer to the current section; percentages still refer to the whole book. No reimport is needed. Tap the center of the page to choose swipe or edge-tap navigation in reading settings.

## rev23 · EPUB 导入 / EPUB imports

部分 EPUB 在书籍信息文件或容器文件里带有简单的文档类型声明，过去会误报 422。现在可以正常提取正文，无需手动改书。仍拒绝包含外部 DTD 或自定义实体的声明。文档提取结果统一使用 UTF-8，避免系统默认编码影响中文。

EPUB files with a simple DOCTYPE in the package or container file no longer fail with a 422 error. External DTDs and custom entities remain blocked. Document extraction now returns UTF-8 regardless of the system’s default encoding.

## rev22 · 书房提示 / Reader messages

新建分组的按钮改为「创建分组」，可以同时选择要加入的书。没有书签或批注时，列表会直接说明。共读记录里，没读过也没有笔记的书不再显示「页边有记录」。

等待回复时只显示三个点。发送失败、未连接或无法确认送达时，仍会显示提醒。

The group editor now says “Select books” and “Create group”. Empty bookmark and note lists have shorter labels. Books without reading time or notes no longer appear to have margin notes.

Three dots replace routine sending and delivery messages. Errors, missing connections, and unconfirmed delivery still show a notice.

## rev21 · 手机输入与试读头像 / Mobile input and demo profiles

调整手机搜索、批注和回复等输入框，避免键盘弹出时整页放大。限制双指缩放，阅读字号仍可在书中调节。

在线试读的头像和名字只在当前页面预览，刷新后恢复默认。新版打开时会从本机样书记录中移除旧头像和名字，保留阅读进度和批注。自部署版仍可保存头像和名字。

Mobile search, notes, and replies now use larger input text to avoid zoom on focus. Pinch zoom is restricted; font size is still adjustable in the reader.

In the online demo, photos and names are temporary and reset on reload. Opening the updated demo removes old profile fields from local sample data without clearing progress or annotations. Self-hosted profiles still persist.

## rev20 · 共读记录 / Reading reports

在月报里点选一天，再点或滑到周报，就能看到那一天所在的整周。没选日期或取消了选择，就回到本周。修复了横滑后马上点按有时没反应的问题。

Pick a day in the monthly report, then tap or swipe to the weekly report to see that week. With no day selected, you’ll see the current week. A tap right after a swipe is no longer ignored.

## rev19 · AI 接着读 / Resume reading

通过普通 MCP 连接、有写权限的 AI 顺读时会自动记住下一段。比如读到第三章，回头查第一章的一句话，接着读时仍从第三章继续。读者自己的进度不变。只读连接和 ChatGPT 组件的行为不变。

更新后重新连接 MCP 客户端，刷新工具列表即可，不需要另开开关。[接入和重试说明](docs/chat.md#mcp-共读者自动续读)

MCP companions with write access now save the next passage automatically. Searches and lookups elsewhere leave the bookmark alone. Your own progress, read-only connections and the ChatGPT component are unchanged. Reconnect your MCP client to refresh its tools.

感谢 / Thanks to [lykketutu · #5](https://github.com/Sia-Archer/read-together/pull/5)

## rev18 · Windows 本机安装 / Windows support

Windows 用户可以双击启动、更新书房或重新设置密码，也可以迁移旧书库。需要 Node.js 24 或更高版本、Windows PowerShell 和本机 NTFS 目录。macOS 和 Linux 的启动方式不变。

Windows users can launch, update, reset the password and migrate an existing library using the included scripts. macOS and Linux startup steps are unchanged.

感谢 / Thanks to [yylinchuan · #4](https://github.com/Sia-Archer/read-together/pull/4)

## rev17 · 等待回复更省流量 / Smaller reply checks

自部署网页版等待 AI 回复时，只刷新当前划线的讨论，不再每次重新下载整个书库。

While waiting for an AI reply, the self-hosted web reader checks only the current discussion instead of fetching the entire library.

感谢 / Thanks to [yylinchuan · #3](https://github.com/Sia-Archer/read-together/pull/3)

## rev16 · 翻页和资料保存 / Page turns and profile edits

修复部分屏幕上连续翻页后文字逐渐偏移的问题。修复部分反向代理下改昵称或头像反复报 412 的问题，仍会拦截真正冲突的修改。

Fixed page drift on some screens and repeated 412 errors when saving names or avatars behind certain proxies. Conflicting edits are still detected.

感谢 / Thanks to [wanyu445 · #1](https://github.com/Sia-Archer/read-together/issues/1) · [#2](https://github.com/Sia-Archer/read-together/issues/2)
