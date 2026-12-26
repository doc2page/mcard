#!/usr/bin/env bash
# 镜像 push 前的硬性检查（发版流程「构建推送」一步）。任何一项不过就禁止 push，先排查再重建。
#   1 依赖能加载：better-sqlite3（原生模块，v1.4.1 翻车教训）、undici
#   2 node_modules 体积在基准附近（明显超标 = npm 缓存 / 编译中间产物又进层，Dockerfile 三清失效）
#   3 以镜像默认用户（node，非 root）读得全源码、入口模块能加载——0600 的文件被 COPY 进镜像后 node 用户读不了，容器起不来
#   4 镜像内 package.json 的版本号 = 期望版本（防 tag 打错）
# 用法：scripts/release/verify-image.sh <镜像> <期望版本号>
#      例：scripts/release/verify-image.sh doc2page/mcard:1.8.2 1.8.2
set -euo pipefail

img="${1:?用法: verify-image.sh <镜像> <期望版本号>}"
want="${2:?用法: verify-image.sh <镜像> <期望版本号>}"
max_kb=$((30 * 1024))   # node_modules 体积上限；基准约 21MB（v1.8.0 起）

echo "== 1/4 依赖加载"
docker run --rm "$img" node -e "require('better-sqlite3'); require('undici'); console.log('better-sqlite3 / undici 加载 OK')"

echo "== 2/4 node_modules 体积"
kb="$(docker run --rm "$img" du -sk /app/node_modules | cut -f1)"
echo "$((kb / 1024))MB（上限 $((max_kb / 1024))MB）"
if [ "$kb" -gt "$max_kb" ]; then
  echo "体积超标：停下排查 Dockerfile 的三清" >&2
  exit 1
fi

echo "== 3/4 源码可读 + 入口可加载（镜像默认用户）"
docker run --rm "$img" node --input-type=module -e "
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = [...walk('/app/src'), ...walk('/app/public')];
for (const f of files) readFileSync(f);   // 任何一个是 0600（root 专属）这里就 EACCES
await import('/app/src/server.js');       // 入口及其全部依赖：语法、模块解析、原生模块
console.log('源码 ' + files.length + ' 个文件可读，入口模块加载 OK');
"

echo "== 4/4 版本号"
got="$(docker run --rm "$img" node -p "require('/app/package.json').version")"
echo "镜像内 $got，期望 $want"
if [ "$got" != "$want" ]; then
  echo "版本号不符：禁止 push" >&2
  exit 1
fi

echo "== 全部通过，可以 push"
