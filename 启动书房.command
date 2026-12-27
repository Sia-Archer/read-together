#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
# Finder may have a shorter PATH than Terminal.
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH
if command -v node >/dev/null 2>&1 && node -e 'process.exit(+process.versions.node.split(".")[0]<24?1:0)' 2>/dev/null; then
  exec node start.cjs "$@"
fi
version=v24.24.0
case "$(uname -s)-$(uname -m)" in
 Darwin-arm64) os=darwin-arm64; sha=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14;;
 Darwin-x86_64) os=darwin-x64; sha=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272;;
 Linux-aarch64) os=linux-arm64; sha=b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8;;
 Linux-x86_64) os=linux-x64; sha=dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937;;
 *) echo '请安装 Node.js 24，再打开书房。' >&2; exit 1;;
esac
base="$HOME/.read-together/runtime"
name="node-$version-$os"
if [ ! -x "$base/$name/bin/node" ]; then
  echo "本机没有可用的 Node.js 24，将从 nodejs.org 下载到 $base，不修改系统。"
  mkdir -p "$base"
  tmp=$(mktemp -d "$base/.install.XXXXXX")
  trap 'rm -f "$tmp/node.tar.gz"' EXIT
  curl -fsS --proto '=https' --connect-timeout 15 --max-time 240 "https://nodejs.org/dist/$version/$name.tar.gz" -o "$tmp/node.tar.gz"
  if command -v sha256sum >/dev/null; then digest=$(sha256sum < "$tmp/node.tar.gz"); else digest=$(shasum -a 256 < "$tmp/node.tar.gz"); fi
  [ "${digest%% *}" = "$sha" ] || { echo '运行环境校验不通过，已停止。' >&2; exit 1; }
  tar -xzf "$tmp/node.tar.gz" -C "$tmp" "$name/bin/node" "$name/LICENSE"
  rm -f "$tmp/node.tar.gz"
  [ ! -e "$base/$name" ] && mv "$tmp/$name" "$base/$name"
  rmdir "$tmp"
fi
exec "$base/$name/bin/node" start.cjs "$@"
