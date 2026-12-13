#!/bin/zsh
# Use Composio's own interactive sign-in. Never request a new Gmail grant.
cli="$HOME/.local/bin/composio"
if "$cli" whoami >/dev/null 2>&1; then
  echo 'Already signed in to Composio. Gmail access still needs to be checked.'
  exit 0
fi
echo 'Use the Composio account where you connected school Gmail in For You. Compare any confirmation code here with the browser before approving.'
exec "$cli" login --no-skill-install
