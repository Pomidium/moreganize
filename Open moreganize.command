#!/bin/zsh
# Double-click to open moreganize on this Mac. Close the Terminal window to stop it.
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
[ -d dist ] || npx vite build
(sleep 1.5; open "http://localhost:4173") &
npx vite preview --port 4173 --strictPort
