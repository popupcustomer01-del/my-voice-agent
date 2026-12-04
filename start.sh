#!/bin/sh
# Mac用：このフォルダを http://localhost:8765 で開く
cd "$(dirname "$0")"
[ -f agent.config.json ] || cp agent.config.sample.json agent.config.json
( sleep 1; open "http://localhost:8765" ) &
python3 -m http.server 8765 --bind 127.0.0.1
