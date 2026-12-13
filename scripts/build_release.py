"""从指定Git提交打包公共源码，并核对报告和源码摘要；不打包工作区私有文件。"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def build(ref='HEAD', output=None):
    if ref.startswith('-'):
        raise ValueError('提交标识不能以横线开头')
    commit = git('rev-parse', '--verify', ref+'^{commit}').decode().strip()
    archive = git('archive', '--format=zip', commit)
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        names = z.namelist()
        for name in names:
            p = Path(name)
            if ('..' in p.parts or name.startswith('/') or
                p.name in ('.env', '.env.local', 'project.private.config.json') or
                p.suffix.lower() in ('.db', '.key', '.pem', '.rar') or
                p.name.endswith(('.db-wal', '.db-shm', '.db-journal')) or
                any(part in ('node_modules', '__pycache__', '.git', 'outputs') for part in p.parts)):
                raise ValueError('归档包含不应发布的路径：'+name)
        project = json.loads(z.read('miniprogram/project.config.json'))
        if project.get('appid') != 'touristappid':
            raise ValueError('公共源码包必须使用占位AppID')
        package = json.loads(z.read('package.json'))
        version = package['version']
        if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?', version):
            raise ValueError('版本格式无效')
        lock = json.loads(z.read('package-lock.json'))
        app = z.read('server/app.py').decode('utf-8')
        if lock['version'] != version or lock['packages']['']['version'] != version or f"VERSION = '{version}'" not in app:
            raise ValueError('服务端、包描述与锁文件版本不一致')
        report = json.loads(z.read('docs/assignment-4/test-report.json'))
        if report['failures'] or report['errors'] or report['passed'] != report['tests_run'] or any(c['exit_code'] for c in report['checks']):
            raise ValueError('提交中的测试报告未全部通过')
        manifest = json.loads(z.read('docs/assignment-4/source-sha256.json'))
        for name, digest in manifest.items():
            content = z.read(name)
            if Path(name).suffix.lower() != '.png':
                content = content.replace(b'\r\n', b'\n')
            if hashlib.sha256(content).hexdigest() != digest:
                raise ValueError('归档源码与报告摘要不一致：'+name)
        info = {'version': version, 'commit': commit, 'sha256': hashlib.sha256(archive).hexdigest(),
                'file_count': len([n for n in names if not n.endswith('/')]), 'source_hashes_verified': len(manifest),
                'reported_tests': report['tests_run'], 'report_checked_at': report['checked_at'],
                'scope': 'Committed public source archive; report matching does not replace phone or production acceptance'}
    output = Path(output) if output else ROOT/'outputs/releases'
    output.mkdir(parents=True, exist_ok=True)
    filename = f'zhiban-v{version}.zip'
    (output/filename).write_bytes(archive)
    (output/(filename+'.sha256')).write_text(info['sha256']+'  '+filename+'\n', encoding='utf-8')
    (output/'release-info.json').write_text(json.dumps(info, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    return info


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ref', default='HEAD')
    parser.add_argument('--output-dir', type=Path)
    args = parser.parse_args()
    print(json.dumps(build(args.ref, args.output_dir), ensure_ascii=False, indent=2))
