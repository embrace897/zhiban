"""生成独立提审准备包；不修改运行中的小程序，不部署、不上传、不复制密钥。

python scripts/prepare_submission.py --output-dir <新目录>
填写生成的submission-settings.json后，可用--settings <文件>重新生成到另一个新目录。
"""
import argparse
import json
from pathlib import Path
import re
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.check_production import public_https

ROOT = Path(__file__).resolve().parents[1]


def prepare(output, settings=None, root=ROOT):
    output = Path(output)
    config = {'api_origin': '', 'operator': '', 'support_email': '', 'privacy_email': '',
              'server_deployment': '', 'retention_policy': '', 'data_rights_process': '',
              'model_provider': '', 'model_data_policy': ''}
    if settings:
        supplied = json.loads(Path(settings).read_text(encoding='utf-8-sig'))
        if not isinstance(supplied, dict) or set(supplied) - set(config):
            raise ValueError('只接受准备包列出的公开配置字段；不要填写任何密钥。')
        if any(not isinstance(value, str) or '\n' in value or '\r' in value for value in supplied.values()):
            raise ValueError('配置值必须是单行文字。')
        config.update({key: value.strip() for key, value in supplied.items()})
    origin = config['api_origin'].rstrip('/')
    if origin and not public_https(origin):
        raise ValueError('API地址必须为实际HTTPS根域名，不能使用本机、占位地址或携带凭证。')
    for key in ('support_email', 'privacy_email'):
        if config[key] and not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', config[key]):
            raise ValueError('请核对联系邮箱格式。')
    project = json.loads((root/'miniprogram/project.config.json').read_text(encoding='utf-8-sig'))
    version = json.loads((root/'package.json').read_text(encoding='utf-8'))['version']
    # 新目录一次性生成，避免覆盖已填写内容、部署文件或私密配置。
    output.mkdir(parents=True, exist_ok=False)
    (output/'submission-settings.json').write_text(json.dumps(config, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    appid = project.get('appid', '')
    appid_ok = isinstance(appid, str) and bool(re.fullmatch(r'wx[a-fA-F0-9]{16}', appid))
    env = ['# 待配置模板；WX_SECRET必须在服务器填写，不能放入小程序或公开材料。',
           'ZHIBAN_MODE=production', 'ZHIBAN_HOST=0.0.0.0', 'PORT=8787',
           'ZHIBAN_DOMAIN='+origin.removeprefix('https://'), 'ZHIBAN_IMAGE_TAG='+version,
           'ZHIBAN_DB=/data/zhiban.db', 'WX_APPID='+(appid if appid_ok else ''),
           'WX_SECRET=', 'ZHIBAN_ADMIN_OPENIDS=', 'LLM_BASE_URL=', 'LLM_MODEL=', 'LLM_API_KEY=']
    (output/'server.env.example').write_text('\n'.join(env)+'\n', encoding='utf-8')
    if origin:
        (output/'client.config.js').write_text('module.exports = '+json.dumps({'baseUrl': origin, 'demo': False})+';\n', encoding='utf-8')
    missing = [key for key, value in config.items() if not value]
    result = {'status': 'draft-not-submittable', 'missing_public_settings': missing,
              'client_config_generated': bool(origin), 'appid_format_valid': appid_ok,
              'not_verified': ['服务器部署与备份恢复', '真实微信登录', '后台备案/类目/合法域名/隐私指引',
                               '正式环境用户数据导出/注销及备份/第三方副本处理', '正式环境真机验收', '审核与发布'],
              'scope': 'Local preparation only; generated settings do not prove ownership, deployment or review readiness.'}
    (output/'preparation-status.json').write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    shutil.copyfile(root/'docs/assignment-4/提审配置操作单.md', output/'提审配置操作单.md')
    shutil.copyfile(root/'docs/assignment-4/审核路径与隐私信息草稿.md', output/'审核路径与隐私信息草稿.md')
    shutil.copyfile(root/'docs/assignment-4/用户数据获取与注销.md', output/'用户数据获取与注销.md')
    for name in ('隐私保护指引草稿.md', '数据保留与注销处理规则.md', '隐私后台填报核对表.md', '客户端隐私与数据管理接入.md'):
        shutil.copyfile(root/'docs/assignment-4'/name, output/name)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--settings', type=Path)
    parser.add_argument('--output-dir', required=True, type=Path)
    args = parser.parse_args()
    try:
        report = prepare(args.output_dir, args.settings)
    except (OSError, ValueError) as error:
        parser.exit(1, '未生成准备包：'+str(error)+'\n')
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    # 支持python scripts/prepare_submission.py，不要求安装项目包。
    main()
