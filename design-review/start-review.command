#!/bin/bash
# 双击启动评审页（避免 file:// 下浏览器限制 localStorage）
cd "$(dirname "$0")" || exit 1
PORT=8765
echo "PIMS 架构设计评审  →  http://localhost:$PORT"
(sleep 1 && open "http://localhost:$PORT") &
python3 -m http.server $PORT
