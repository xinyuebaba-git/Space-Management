#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"
cd "$(dirname "$0")"
export PORT=8791
url="http://127.0.0.1:$PORT/"

ready() {
  /usr/bin/curl --noproxy '*' --silent --fail --max-time 2 "${url}api/demo/manifest" 2>/dev/null |
    .venv/bin/python -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("district_name")=="城南片区" and d.get("synthetic") is True and "walking_network" in d else 1)' 2>/dev/null
}

if ready; then
  echo "空间治理图谱已在运行，正在打开页面。"
  /usr/bin/open "$url"
  exit 0
fi
if /usr/sbin/lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "端口 $PORT 被其他服务占用，请先检查。"
  read -r -p "按回车关闭…"
  exit 1
fi
echo "正在启动空间治理图谱，请稍候…"
echo "启动日志：$PWD/launcher.log"
bash ./start.sh >launcher.log 2>&1 &
server_pid=$!
cleanup() { kill "$server_pid" 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT TERM

for ((attempt=0; attempt<180; attempt++)); do
  if ready; then
    /usr/bin/open "$url"
    echo "演示已启动。保留此窗口运行；按 Control+C 停止服务。"
    wait "$server_pid" || true
    exit 0
  fi
  if ! kill -0 "$server_pid" 2>/dev/null; then break; fi
  sleep 1
done
echo "启动未完成，请查看日志："
tail -n 30 launcher.log
read -r -p "按回车关闭…"
exit 1
