"""开发工具本机服务：python scripts/start_local_demo.py --saved-connection --background。

只监听127.0.0.1，不开放Wi-Fi或公网。兼容旧联调端口和访问码，原数据库保持不变。
"""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import threading
import re
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from http.server import ThreadingHTTPServer
from server.app import Service, make_handler, VERSION, validate_host, ApiError


def configuration(saved=False):
    directory = ROOT/'server/data'
    directory.mkdir(parents=True, exist_ok=True)
    if saved:
        value = json.loads((directory/'lan-connection.json').read_text(encoding='utf-8-sig'))
        url = urlsplit(value['baseUrl'])
        if url.scheme != 'http' or not url.port or url.path or url.username:
            raise ValueError('原连接文件格式异常，请先在小程序恢复默认连接')
        validate_host('lan-demo', url.hostname)
        if not re.fullmatch(r'[A-Za-z0-9_-]{24,128}', value.get('key', '')):
            raise ValueError('原访问码格式异常，请重新配置服务连接')
        return url.port, value['key'], directory/'wechat-validation-lan.db'
    return 8787, '', directory/'zhiban-local.db'


def healthy(port, key):
    try:
        req = Request(f'http://127.0.0.1:{port}/health', headers={'X-Zhiban-Demo-Key': key})
        with urlopen(req, timeout=1) as response:
            body = json.load(response)
            data = body.get('data', {}) if isinstance(body, dict) else {}
            if not isinstance(data, dict):
                return False
            if not (response.status == 200 and data.get('status') == 'ok' and data.get('version') == VERSION):
                return False
        # 健康页不检查临时窗口；用无登录身份的业务请求核验网关，避免创建测试账号。
        try:
            with urlopen(Request(f'http://127.0.0.1:{port}/api/me', headers={'X-Zhiban-Demo-Key': key}), timeout=1) as response:
                return response.status == 200
        except HTTPError as error:
            return error.code == 401  # 401说明网关已放行、仅缺登录；403表示窗口或码有误。
    except (OSError, ValueError):
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--saved-connection', action='store_true')
    parser.add_argument('--background', action='store_true')
    args = parser.parse_args()
    try:
        port, key, db = configuration(args.saved_connection)
    except (OSError, ValueError, TypeError, KeyError, ApiError):
        parser.error('无法准备本机服务配置。首次使用请运行npm run start:local；旧联调配置异常时，请先在小程序恢复默认连接。')
    directory = ROOT/'server/data'
    if args.background:
        if healthy(port, key):
            print(f'本机服务已可用：http://127.0.0.1:{port}（请在小程序点击重新连接）')
            return 0
        command = [sys.executable, str(Path(__file__).resolve())]
        if args.saved_connection:
            command.append('--saved-connection')
        with (directory/'local-demo.log').open('ab') as log:
            flags = (subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP) if os.name == 'nt' else 0
            child = subprocess.Popen(command, cwd=ROOT, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                     creationflags=flags, start_new_session=os.name != 'nt',
                                     **({'startupinfo': hidden_startup()} if os.name == 'nt' else {}))
        for _ in range(30):
            if healthy(port, key):
                print(f'本机服务已启动：http://127.0.0.1:{port}，PID {child.pid}。关闭终端不会停止服务。')
                return 0
            if child.poll() is not None:
                break
            time.sleep(.2)
        print('启动未通过健康检查，请查看本机server/data/local-demo.log；不需要关闭域名或证书校验。')
        return 1
    until = datetime.now(timezone(timedelta(hours=8))) + timedelta(hours=2)
    if key:
        os.environ['ZHIBAN_LAN_EXPIRES_AT'] = until.isoformat()
    service = Service(db, mode='lan-demo' if key else 'demo', lan_key=key)
    server = ThreadingHTTPServer(('127.0.0.1', port), make_handler(service))
    (directory/'local-demo-status.json').write_text(json.dumps({
        'pid': os.getpid(), 'baseUrl': f'http://127.0.0.1:{port}',
        'scope': 'loopback only; no LAN listener',
        'expires_at': until.isoformat() if key else None,
        'database': db.name,
    }, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'知办本机服务：http://127.0.0.1:{port}；仅此电脑可访问。', flush=True)
    if key:
        expiry_timer = threading.Timer(max(1, (until-datetime.now(until.tzinfo)).total_seconds()), server.shutdown)
        expiry_timer.daemon = True
        expiry_timer.start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if key:
            expiry_timer.cancel()
        server.server_close()
    return 0


def hidden_startup():
    info = subprocess.STARTUPINFO()
    info.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    info.wShowWindow = subprocess.SW_HIDE
    return info


if __name__ == '__main__':
    raise SystemExit(main())
