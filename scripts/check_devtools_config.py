"""检查微信项目的有效本地设置；不输出AppID、凭据或业务数据。"""
import json
from pathlib import Path


def inspect(root=None):
    root = Path(root) if root else Path(__file__).resolve().parents[1] / 'miniprogram'
    project = json.loads((root / 'project.config.json').read_text(encoding='utf-8-sig'))
    private_file = root / 'project.private.config.json'
    private = json.loads(private_file.read_text(encoding='utf-8-sig')) if private_file.exists() else {}
    configured = project.get('libVersion')
    effective = private.get('libVersion', configured)
    settings = {**project.get('setting', {}), **private.get('setting', {})}
    return {
        'project_library': configured,
        'local_library': effective,
        'library_matches_project': effective == configured,
        'url_check_enabled': settings.get('urlCheck', True) is True,
        'hot_reload_enabled': settings.get('compileHotReLoad', False) is True,
        'scope': 'Configuration only; verify actual SDKVersion in DevTools after compiling. Numeric versions are not assumed stable or supported without checking the IDE.',
    }


if __name__ == '__main__':
    result = inspect()
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(0 if result['library_matches_project'] and result['url_check_enabled'] else 1)
