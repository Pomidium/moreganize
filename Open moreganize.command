#!/bin/zsh
# Keep the same origin: the board is stored under localhost:4173.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -d node_modules ] || npm install || exit 1
[ -d dist ] || npm run build || exit 1
url=http://localhost:4173
ready() {
  [[ $(curl -s --max-time 1 -o /dev/null -w '%{http_code}' -X POST "$url/__moreganize/account" -H "Origin: $url" -H 'X-Moreganize: account' -H 'X-Account: ?') == 204 ]]
}
if ready; then open "$url"; exit 0; fi
# Replace only an outdated preview of this checkout, never a different service.
pid=$(lsof -nP -t -iTCP:4173 -sTCP:LISTEN | head -1)
if [[ -n $pid ]]; then
  if [[ $(ps -p "$pid" -o command=) != "node $PWD/node_modules/.bin/vite preview --port 4173 --strictPort" ]]; then
    echo 'Another app is using port 4173. Close it and try again.'; exit 1
  fi
  kill -TERM "$pid" || exit 1
  for i in {1..40}; do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
fi
( for i in {1..80}; do if ready; then open "$url"; exit; fi; sleep 0.15; done; echo 'The account service did not start.' ) &
exec node "$PWD/node_modules/.bin/vite" preview --port 4173 --strictPort
