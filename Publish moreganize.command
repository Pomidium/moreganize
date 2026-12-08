#!/bin/zsh
# Double-click to put moreganize online with GitHub Pages (builds it, then publishes the built app).
# Needs the GitHub CLI signed in: if it says you are not, run `gh auth login` once and double-click again.
cd "$(dirname "$0")"
gh auth status >/dev/null 2>&1 || { echo "Not signed in to GitHub. Run: gh auth login   then double-click this again."; exit 1; }
who=$(gh api user -q .login) || exit 1
git remote get-url origin >/dev/null 2>&1 || gh repo create "$who/moreganize" --public --source . --remote origin --description "A whiteboard for school: scans, mail and Classroom as tagged cards, with an agent that organises and never sends." || exit 1
git push -q -u origin HEAD:main || exit 1
[ -d node_modules ] || npm install
npm run build || exit 1
tmp=$(mktemp -d) && cp -R dist/. "$tmp" && touch "$tmp/.nojekyll"
( cd "$tmp" && git init -q -b gh-pages && git add -A && git -c user.name="pomid" -c user.email="274931886+Pomidium@users.noreply.github.com" commit -q -m "Publish" && git push -q -f "$(git -C "$OLDPWD" remote get-url origin)" gh-pages ) || exit 1
rm -rf "$tmp"
repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
gh api "repos/$repo/pages" >/dev/null 2>&1 || gh api -X POST "repos/$repo/pages" -f "source[branch]=gh-pages" -f "source[path]=/" >/dev/null
echo "Published: $(gh api "repos/$repo/pages" -q .html_url)   (the first time, allow a few minutes)"
