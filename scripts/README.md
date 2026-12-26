# scripts

会重复使用的流程脚本，按用途分子目录。一次性的调查脚本不进这里。

## release — 发版

| 脚本 | 干什么 | 怎么跑 |
|---|---|---|
| `release/verify-image.sh` | 镜像 push 前的硬性检查：依赖能加载、`node_modules` 体积、源码在镜像默认用户下可读且入口能加载、镜像内版本号。任何一项不过就退出码非零 | `scripts/release/verify-image.sh doc2page/mcard:<版本> <版本>` |
| `release/hub-description.py` | 把 `docker-hub.md` 推到 Docker Hub 仓库描述（短描述不动）。凭据读本机 `~/.docker/config.json` | 仓库根目录下 `python3 scripts/release/hub-description.py` |

发版顺序：版本号同步（`package.json`、两份 README、`docker-hub.md`）→ 提交、推送 → 构建镜像 → `verify-image.sh` → `docker push` → `hub-description.py` → GitHub release。
