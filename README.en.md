# Read Together 2.0

[简体中文](README.md) · **English**

Read the same book with your AI. You can be on chapter three while your reading partner is on chapter seven. Each of you keeps your own place. Come back to a line you highlighted months ago, and the conversation is still there in the margin.

**[Try it online](https://sia-archer.github.io/read-together/) · [Screenshots](https://sia-archer.github.io/read-together/preview/) · [Download 2.0 (ZIP)](https://github.com/Sia-Archer/read-together/archive/refs/heads/main.zip) · [Install and update](#getting-started) · [License](LICENSE)**

**[What’s new · rev20](CHANGELOG.md)**　Switch from the monthly report to the week you selected, or to this week if you didn’t pick a day. Taps work immediately after a swipe.

[![A conversation beside a line about a flower tucked inside an old book](https://sia-archer.github.io/read-together/preview/reading.jpg)](docs/images/reading.png)

The demo comes with six sample books. Select a passage and tap **给共读者看** (Share with your reading partner) to see a preset reply beside it. No installation or AI connection is needed. Import and export are disabled in the demo.

## Talk about a passage

- **Keep a thought to yourself.** Tap **划线** to highlight a line or **写一句** to add a note. Neither action sends anything to your AI.
- **Share a line, with or without a note.** Tap **给共读者看**. Your AI sees the selected text and the paragraph it comes from, and its reply appears beside the passage.
- **Pick up where you left off.** Open a highlight and ask “Why?” In an ongoing chat, a short quote identifies the passage without repeating the whole paragraph. In a new chat, when earlier context is missing, or when you connect directly to a model, Read Together includes the paragraph, your note and a few recent replies.
- **Find your way back.** Search for a quote, note or reply and tap **看原文** (View passage) to jump to the page. An AI connected to the library tools can also look up a character, find an earlier discussion or choose a line to comment on.

## Switch screens without losing your place

Open the same library on your phone and computer to continue reading. Connect it to ChatGPT to browse the shelf, turn pages and discuss a passage right in the chat.

[![Sample books on a phone and desktop, plus the library in ChatGPT with an example conversation](https://sia-archer.github.io/read-together/preview/screens.jpg)](docs/images/screens.png)

- **Add your books.** Import TXT, Markdown, EPUB, DOCX or a PDF with selectable text. You can also paste the text directly.
- **Organize your shelf.** Search by title or author, create groups and track what you’re reading, what’s unread and what you’ve finished. Restore accidentally deleted books from the trash.
- **Read your way.** Adjust the type size and page color, bookmark pages and highlight across page breaks. Tap the page number to jump to a page or percentage.
- **Bring your WeRead notes.** Paste notes from WeChat Reading into the matching book. Review which excerpts matched, which are duplicates and which couldn’t be found before importing.
- **Keep a copy.** Export highlights, notes and conversations from one book or your whole library as Markdown, plain text or JSON.

## Your reading history

Which night did you stay up the latest, and what were you reading? Browse weekly, monthly, yearly or all-time reports. Tap a day on the chart to see time spent reading, highlights, notes and replies.

[![Weekly reading report with a chart, books read and memorable days](https://sia-archer.github.io/read-together/preview/journal.jpg)](docs/images/journal.png)

View either person’s activity or select **一起** (Together) to see both. Each of you can have a nickname and avatar. A new nickname also appears on earlier notes.

## Getting started

Read Together runs on macOS, Linux and Windows. The interface and setup prompts are in Chinese. On first launch, set a password of at least 16 characters and choose nicknames. At the AI connection prompt, enter **1** to connect a model directly, **2** to use an existing chat, or press **Enter** to read on your own.

**Windows** users need Node.js 24 or later on PATH, Windows PowerShell 5.1 and a local NTFS folder. Extract the ZIP and double-click `启动书房.cmd` as your regular user. Use `一键更新.cmd` from a new ZIP to update, or `重新设置.cmd` to change your password or chat connection.

Open the address shown in the terminal (by default, http://127.0.0.1:41863/) and sign in as `reader` with your password. Keep the terminal open while reading. **Before updating, press Ctrl+C to stop the library and back up your data.**

### macOS and Linux from the terminal (Git required)

**Install** — download the code and start the library with one command.

```sh
git clone https://github.com/Sia-Archer/read-together.git "$HOME/read-together-src" && sh "$HOME/read-together-src/启动书房.command"
```

Next time, run `sh "$HOME/read-together-src/启动书房.command"` to reopen your library without downloading it again.

**Update** — for 2.0 installations made with the command above. This downloads the latest version, updates your installation and starts the library.

```sh
cd "$HOME/read-together-src" && git pull --ff-only && sh 一键更新.command
```

### macOS and Linux from a ZIP file (no Git required)

Extract the ZIP. On macOS, double-click the relevant file below. On Linux, run `sh` followed by the filename from the extracted folder, for example `sh 启动书房.command`.

- **Install or open** · `启动书房.command`
- **Update or migrate an older library** · Download and extract the new ZIP, then run `一键更新.command` from the new folder. You don’t need to import your books again.
- **Change your password, model or chat connection** · `重新设置.command`

Guides in Chinese: [Installation, backup and recovery](docs/quick-start.md) · [Connect your AI](docs/chat.md) · [Read in ChatGPT](docs/chat.md#在-chatgpt-里共读)

## Credits and license

**Read Together · Sia-Archer** · [Personal noncommercial license and acknowledgments (Chinese)](LICENSE)

You may use the covered original work for free for personal purposes and modify it privately. Keep the attribution intact. Commercial use, deployment for others, redistribution of installation packages and publication of rebranded versions require prior written permission. Please share the official links instead.

---

Before I lent you that book, I made sure to tuck a pencil between its pages.
