#!/bin/zsh
cd "$(dirname "$0")"
PORT=8765
echo "正在启动「3 种女性能量原型测试」本地服务: http://localhost:${PORT}"
(sleep 0.6 && open "http://localhost:${PORT}") &
python3 -m http.server ${PORT}
