"""正式环境预检，只输出检查结论；不输出凭证，不申请域名、不上传微信。

默认离线；--probe 仅向配置的HTTPS服务发送GET /health。
退出码0：所选检查通过；1：配置缺失或检查失败。不等于微信上线验收。
"""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]


def public_https(value):
    try:
        u = urlsplit(value)
        return bool(u.scheme == 'https' and u.hostname and '.' in u.hostname and
                    not re.fullmatch(r'[\d.]+', u.hostname) and u.hostname != 'localhost' and
                    not u.hostname.endswith(('.localhost', '.local', '.invalid', '.example')) and
                    not u.username and not u.password and not u.query and not u.fragment and
                    u.path in ('', '/') and u.port in (None, 443) and u.hostname != 'api.example.com')
    except ValueError:
        return False


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def inspect(env=None, root=ROOT, probe=False):
    env = os.environ if env is None else env
    checks = []
    def add(name, ok, detail, required=True):
        checks.append({'name': name, 'status': 'pass' if ok else 'missing', 'required': required, 'detail': detail})
    add('production_mode', env.get('ZHIBAN_MODE') == 'production', '服务端应设置ZHIBAN_MODE=production')
    appid = env.get('WX_APPID', '')
    add('wechat_credentials', bool(re.fullmatch(r'wx[a-fA-F0-9]{16}', appid) and env.get('WX_SECRET')), '仅检查微信凭证格式和是否存在，未调用微信')
    add('demo_admin_disabled', env.get('ZHIBAN_DEMO_ADMIN', '') != '1', '正式环境不启用演示管理员')
    db = env.get('ZHIBAN_DB', '')
    add('persistent_database', bool(db and Path(db).is_absolute()), '使用持久卷中的绝对路径；需另行验证卷和权限')
    add('python_version', sys.version_info >= (3, 11), '需要Python 3.11+')
    add('sqlite_version', sqlite3.sqlite_version_info >= (3, 24), '需要SQLite UPSERT支持')
    config = (root/'miniprogram/config.js').read_text(encoding='utf-8')
    match = re.search(r'baseUrl\s*:\s*[\"\']([^\"\']+)', config)
    url = match.group(1) if match else ''
    add('client_production', bool(re.search(r'\bdemo\s*:\s*false\b', config)), '小程序config.js需demo:false')
    add('client_https', public_https(url), '小程序应配置实际HTTPS根域名，不接受占位地址')
    local_appid = json.loads((root/'miniprogram/project.config.json').read_text(encoding='utf-8-sig')).get('appid')
    add('client_appid_matches', bool(appid and local_appid == appid), '检查小程序和服务端AppID一致，不输出实际值')
    model = [bool(env.get(k)) for k in ('LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL')]
    add('model_configuration', all(model), '未配置则保留规则辅助，配置齐备也需真实模型验收', required=False)
    add('docker_available', shutil.which('docker') is not None, '仅检测命令可用，不代表镜像构建通过', required=False)
    if probe:
        passed = False
        if public_https(url):
            try:
                with build_opener(NoRedirect).open(Request(url.rstrip('/')+'/health', headers={'Accept': 'application/json'}), timeout=10) as res:
                    data = json.loads(res.read(8192))['data']
                    passed = data.get('status') == 'ok' and data.get('mode') == 'production'
            except Exception:
                pass
        add('https_health', passed, '证书验证开启，拒绝跳转；检查/health处于production')
    return {'ready_for_next_validation': all(c['status'] == 'pass' for c in checks if c['required']),
            'scope': 'configuration-and-optional-https-health-only', 'checks': checks,
            'not_verified': ['真实微信登录', '真实模型效果', '真机多账号及多机型', '合法域名配置', '服务器备份恢复', '微信审核']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--probe', action='store_true')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    report = inspect(probe=args.probe)
    raw = json.dumps(report, ensure_ascii=False, indent=2)+'\n'
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(raw, encoding='utf-8')
    print(raw)
    return 0 if report['ready_for_next_validation'] else 1


if __name__ == '__main__':
    sys.exit(main())
