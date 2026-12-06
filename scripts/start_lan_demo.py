"""同Wi-Fi隔离演示：python scripts/start_lan_demo.py --host 192.168.1.100。

只绑定具体私有IP及本机入口，不修改防火墙。访问码和连接文件仅本地生成。
"""
import argparse
from datetime import datetime,timedelta,timezone
import json
import os
import re
from pathlib import Path
import secrets
import subprocess
import sys

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from server.app import validate_host, lan_expiry, ApiError


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host',required=True)
    parser.add_argument('--port',type=int,default=8788)
    parser.add_argument('--until',help='北京时间截止，如 "2026-12-07 12:00"；须在未来24小时内，默认两小时')
    parser.add_argument('--key-file',type=Path,help='从本机私有文件复用访问码；不传则生成新码')
    args=parser.parse_args()
    validate_host('lan-demo',args.host)
    if not 1024<=args.port<=65535:parser.error('端口应在1024至65535之间')
    try:
        key=args.key_file.read_text(encoding='utf-8-sig').strip() if args.key_file else secrets.token_urlsafe(18)
        if not re.fullmatch(r'[A-Za-z0-9_-]{24,128}',key):parser.error('访问码文件格式无效')
        campus=timezone(timedelta(hours=8))
        expiry=datetime.strptime(args.until,'%Y-%m-%d %H:%M').replace(tzinfo=campus) if args.until else datetime.now(campus)+timedelta(hours=2)
        lan_expiry(expiry.isoformat())
    except (ValueError,OSError,ApiError):
        parser.error('截止时间必须为未来24小时内的北京时间 YYYY-MM-DD HH:mm，且访问码文件必须可读')
    directory=root/'server/data'
    directory.mkdir(parents=True,exist_ok=True)
    connection={'baseUrl':f'http://{args.host}:{args.port}','key':key,'expires_at':expiry.isoformat(timespec='seconds')}
    (directory/'lan-connection.json').write_text(json.dumps(connection,ensure_ascii=False,indent=2),encoding='utf-8')
    print('手机与电脑连接同一Wi-Fi后，在小程序“同 Wi-Fi 真机联调设置”填写：',flush=True)
    print('服务地址：'+connection['baseUrl'],flush=True)
    print('临时访问码：'+key,flush=True)
    print('有效期至：'+connection['expires_at'],flush=True)
    print('配置仅保存在已忽略的server/data/lan-connection.json；只用虚构数据。',flush=True)
    env=dict(os.environ,ZHIBAN_MODE='lan-demo',ZHIBAN_HOST=args.host,PORT=str(args.port),
             ZHIBAN_LAN_KEY=key,ZHIBAN_LAN_EXPIRES_AT=connection['expires_at'],ZHIBAN_DB=str(directory/'wechat-validation-lan.db'))
    try:
        sys.exit(subprocess.call([sys.executable,'-m','server.app'],cwd=root,env=env))
    except KeyboardInterrupt:
        pass
