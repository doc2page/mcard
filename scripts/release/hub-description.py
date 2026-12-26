#!/usr/bin/env python3
"""把 docker-hub.md 推到 Docker Hub 仓库描述（发版流程「Hub 描述」一步）。

凭据：本机 ~/.docker/config.json 里 Docker Hub 的 auth（docker login 写入的 base64 user:token），
只在内存里用，不打印。只更新 full_description；短描述不含版本号，不动。

用法（仓库根目录）：python3 scripts/release/hub-description.py
"""
import base64
import json
import os
import sys
import urllib.request

REPO = 'doc2page/mcard'


def send(method, url, body=None, token=None):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'JWT ' + token
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(),
                                 headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.status, resp.read()


def main():
    with open(os.path.expanduser('~/.docker/config.json'), encoding='utf-8') as f:
        auths = json.load(f).get('auths', {})
    auth = auths.get('https://index.docker.io/v1/', {}).get('auth')
    if not auth:
        sys.exit('没找到 Docker Hub 凭据：先 docker login（config.json 若用凭据助手，本脚本不支持）')
    user, _, password = base64.b64decode(auth).decode().partition(':')

    _, body = send('POST', 'https://hub.docker.com/v2/users/login/', {'username': user, 'password': password})
    token = json.loads(body)['token']

    with open('docker-hub.md', encoding='utf-8') as f:
        full = f.read()
    status, body = send('PATCH', f'https://hub.docker.com/v2/repositories/{REPO}/',
                        {'full_description': full}, token)
    info = json.loads(body)
    print(f'HTTP {status} · full_description {len(full)} 字符 · last_updated {info.get("last_updated")}'
          f' · 短描述未动：{info.get("description")}')


if __name__ == '__main__':
    main()
