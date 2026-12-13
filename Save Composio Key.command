#!/bin/zsh
set -eu
cd "${0:A:h}"
dir="$HOME/Library/Application Support/Moreganize"
mkdir -p "$dir"
if [[ ! -x "$dir/ComposioKey" || composio/key-prompt.swift -nt "$dir/ComposioKey" ]]; then
  /usr/bin/swiftc composio/key-prompt.swift -o "$dir/ComposioKey"
fi
exec "$dir/ComposioKey"
