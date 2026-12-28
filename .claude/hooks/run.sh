#!/bin/bash
# hook 실행기: node를 찾아 .claude/hooks/<이름>.mjs를 돌린다.
# 예전 hook은 jq에 기대다가 jq가 없는 PC(Windows Git Bash)에서 조용히 통과했다(2026-12-28 발견).
# 그래서 node를 못 찾으면 조용히 넘어가지 않고 stderr에 알리고 exit 2로 멈춘다.
name="$1"
dir="$(cd "$(dirname "$0")" && pwd)"
node_bin="$(command -v node 2>/dev/null)"
if [ -z "$node_bin" ]; then
  for c in "/c/Program Files/nodejs/node.exe" "/usr/local/bin/node" "/opt/homebrew/bin/node"; do
    [ -x "$c" ] && node_bin="$c" && break
  done
fi
if [ -z "$node_bin" ]; then
  echo "hook $name: node를 찾지 못해 검사를 돌리지 못했습니다. PATH에 node를 넣어 주세요." >&2
  exit 2
fi
exec "$node_bin" "$dir/$name.mjs"
