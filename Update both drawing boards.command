#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
npm run build
echo 'Build complete. Reopen the local board and reload the iPad page.'
