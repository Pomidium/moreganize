#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>=24||(a===22&&b>=18)?0:1)' 2>/dev/null; then
  osascript -e 'display dialog "Install the latest Node.js LTS for macOS, then double-click Connect Composio again. No Terminal commands needed." buttons {"Cancel", "Open download"} default button 2' && open https://nodejs.org/en/download
  exit 1
fi
node composio/setup.mjs
