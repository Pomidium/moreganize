#!/bin/zsh
# Double-click to stop the reader: ends its schedule, forgets the sign-in, deletes what it left online.
cd "$(dirname "$0")"
node reader/read.ts stop
