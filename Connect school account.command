#!/bin/zsh
# Double-click to connect a school account through the reader on this Mac (Settings → Google → Reader on a Mac).
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
node reader/read.ts connect
