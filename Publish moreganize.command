#!/bin/zsh
# Publish committed main only. The Mac's LaunchAgent builds from the private Forgejo repository.
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ $(git remote get-url --push forgejo 2>/dev/null) != 'http://127.0.0.1:3035/pomid/moreganize.git' ]]; then
  echo 'The local Forgejo remote is not configured. Nothing published.'; exit 1
fi
if [[ $(git branch --show-current) != main || -n $(git status --porcelain) ]]; then
  echo 'Switch to main and commit the changes you want to publish first. Nothing published.'; exit 1
fi
rev=$(git rev-parse HEAD)
git push forgejo main:main
root="$HOME/.local/share/moreganize-forge"
if [[ -f "$root/failed" && $(cat "$root/failed") == "$rev" ]]; then rm "$root/failed"; fi
launchctl kickstart "gui/$(id -u)/local.moreganize.deploy" >/dev/null 2>&1 || true
echo 'Waiting for the local build…'
for i in {1..120}; do
  if [[ -f "$root/verified" && $(cat "$root/verified") == "$rev" && $(curl -fs --max-time 1 http://localhost:4173/deployed.txt) == "$rev" ]]; then
    echo "Verified in Chrome: http://localhost:4173/ · Build ${rev[1,12]}"; exit 0
  fi
  if [[ -f "$root/failed" && $(cat "$root/failed") == "$rev" ]]; then break; fi
  sleep 1
done
echo "Deployment not confirmed. See $root/deploy.log"; exit 1
