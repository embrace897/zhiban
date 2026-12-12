"""Beta自动化与真实HTML报告：python scripts/run_beta_checks.py。

不运行微信上传，不读取真实数据库；截图对象是由实际测试结果生成的报告页面。
"""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import html
import io
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


class RecordedResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.records = []

    def startTest(self, test):
        super().startTest(test)
        self.started = time.monotonic()

    def record(self, test, status):
        self.records.append({'id': test.id(), 'status': status, 'seconds': round(time.monotonic()-self.started, 3)})

    def addSuccess(self, test):
        super().addSuccess(test)
        self.record(test, 'passed')

    def addFailure(self, test, err):
        super().addFailure(test, err)
        self.record(test, 'failed')

    def addError(self, test, err):
        super().addError(test, err)
        self.record(test, 'error')

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self.record(test, 'skipped')


def report_html(report):
    esc = html.escape
    groups = {}
    for row in report['tests']:
        name = row['id'].split('.')[0]
        groups.setdefault(name, []).append(row)
    names = {'test_alpha': '确认执行与通知变更', 'test_demo_experience': '嘉宾身份与权限',
             'test_miniprogram_flow': '页面状态与真实HTTP集成', 'test_lan_demo': '局域网访问与期限',
             'test_planning': '日期规划、幂等与日历', 'test_mcp': 'MCP与偏好筛选',
             'test_integrations': '微信及模型适配', 'test_operations': '备份恢复及部署预检',
             'test_rate_limit': '接口限流', 'test_retrieval': '资料片段与来源'}
    cards = ''.join('<div class="module"><strong>'+esc(names.get(name, name))+'</strong><span>'+str(sum(r['status']=='passed' for r in rows))+'/'+str(len(rows))+' 通过</span></div>' for name, rows in groups.items())
    rows = ''.join('<tr><td>'+str(i+1)+'</td><td>'+esc(r['id'])+'</td><td class="'+r['status']+'">'+esc(r['status'])+'</td><td>'+str(r['seconds'])+' s</td></tr>' for i, r in enumerate(report['tests']))
    checks = ''.join('<div class="check">'+esc(c['name'])+'：'+('通过' if c['exit_code']==0 else '失败')+'</div>' for c in report['checks'])
    return '''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>知办 Beta 自动化测试报告</title>
<style>*{box-sizing:border-box}body{margin:0;padding:40px 52px;background:#f3f7f5;color:#203b35;font:17px "Microsoft YaHei",sans-serif}header{background:#113f37;color:white;padding:32px;border-radius:20px}h1{margin:8px 0 12px;font-size:32px}.kicker{letter-spacing:2px;color:#b7dfd1}.muted{color:#5b726c;font-size:15px}.metrics{display:flex;gap:24px;margin:24px 0}.metric{flex:1;background:white;border:1px solid #d8e8e0;border-radius:14px;padding:20px}.number{font-size:42px;font-weight:700;color:#16776f}.modules{display:grid;grid-template-columns:repeat(5,1fr);gap:12px}.module{padding:16px;background:white;border-radius:12px;border:1px solid #d8e8e0}.module strong{display:block;font-size:15px}.module span{display:block;margin-top:10px;color:#16776f}.checks{display:flex;gap:20px;margin:20px 0}.check{background:#e4f1eb;padding:10px 16px;border-radius:10px}table{width:100%;border-collapse:collapse;background:white;table-layout:fixed}th,td{padding:11px 12px;text-align:left;border-bottom:1px solid #e1eae6;font-size:14px;overflow-wrap:anywhere}th{background:#e5eeea}th:first-child{width:5%}th:nth-child(2){width:76%}th:nth-child(3){width:10%}.passed{color:#16776f;font-weight:bold}.failed,.error{color:#b54135}footer{margin-top:24px;font-size:14px;color:#5b726c}</style>
<header><div class="kicker">ZHIBAN / BETA RELEASE EVIDENCE</div><h1>知办 Beta 自动化测试报告</h1><div>实际执行结果 · '''+esc(report['checked_at'])+'''</div></header>
<div class="metrics"><div class="metric"><div class="number">'''+str(report['tests_run'])+'''</div>逻辑 / 集成测试</div><div class="metric"><div class="number">'''+str(report['passed'])+'''</div>通过</div><div class="metric"><div class="number">'''+str(report['failures']+report['errors'])+'''</div>失败 / 错误</div><div class="metric"><div class="number">'''+str(report['template_cases'])+'''</div>模板渲染断言</div></div>
<div class="modules">'''+cards+'''</div><div class="checks">'''+checks+'''</div>
<p class="muted">环境：'''+esc(report['python'])+'''；'''+esc(report['node'])+'''。临时数据库及本机HTTP夹具；微信和外部模型使用的桩已在用例中标明。</p>
<table><thead><tr><th>#</th><th>实际测试标识</th><th>结果</th><th>耗时</th></tr></thead><tbody>'''+rows+'''</tbody></table><footer>此页面由test-report.json中的实际执行记录生成，可与test-results.txt及源码摘要对照；不代替手机实测、真实同学试用或生产验收。</footer></html>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir', type=Path, default=ROOT/'docs/assignment-4')
    args = parser.parse_args()
    out = args.output_dir.resolve()
    out.mkdir(parents=True, exist_ok=True)
    stream = io.StringIO()
    suite = unittest.defaultTestLoader.discover(str(ROOT/'tests'))
    result = unittest.TextTestRunner(stream=stream, verbosity=2, resultclass=RecordedResult).run(suite)
    logs = [stream.getvalue()]
    print(stream.getvalue(), end='')
    checks = []
    env = dict(os.environ, ZHIBAN_CHECK_OUTPUT=str(out/'template-checks.json'))
    for label, command in [('页面源码检查', ['node', 'scripts/check_miniprogram.js']),
                           ('WXML/WXSS编译', ['node', 'scripts/check_templates.js']),
                           ('Python语法', [sys.executable, '-m', 'compileall', '-q', 'server', 'scripts'])]:
        run = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True, encoding='utf-8', errors='replace')
        checks.append({'name': label, 'exit_code': run.returncode})
        logs.append('$ '+' '.join(command)+'\n'+run.stdout+run.stderr+'\nExit code: '+str(run.returncode))
        print(run.stdout+run.stderr, end='')
    template = json.loads((out/'template-checks.json').read_text()) if (out/'template-checks.json').exists() else {}
    report = {'checked_at': datetime.now(timezone(timedelta(hours=8))).isoformat(timespec='seconds'),
              'python': platform.python_version(), 'node': subprocess.check_output(['node', '--version'], text=True).strip(),
              'tests_run': result.testsRun, 'passed': sum(r['status']=='passed' for r in result.records),
              'failures': len(result.failures), 'errors': len(result.errors), 'skipped': len(result.skipped),
              'tests': result.records, 'checks': checks, 'template_cases': template.get('render_cases', 0),
              'scope': 'local unit/integration/template checks; no phone or real participant validation'}
    (out/'test-results.txt').write_text('\n'.join(logs), encoding='utf-8')
    (out/'test-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    (out/'test-report.html').write_text(report_html(report), encoding='utf-8')
    manifest = {p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes().replace(b'\r\n', b'\n') if p.suffix in ('.py','.js','.json','.wxml','.wxss','.sql','.example') else p.read_bytes()).hexdigest()
                for directory in ('server','miniprogram','scripts','tests','deploy')
                for p in sorted((ROOT/directory).rglob('*')) if p.is_file() and '__pycache__' not in p.parts
                and 'data' not in p.relative_to(ROOT/directory).parts and p.name not in ('.env','project.private.config.json')
                and (p.suffix in ('.py','.js','.json','.wxml','.wxss','.sql','.example','.png') or directory=='deploy')}
    try:
        public = subprocess.run(['git','show','HEAD:miniprogram/project.config.json'],cwd=ROOT,capture_output=True,check=True).stdout
        manifest['miniprogram/project.config.json'] = hashlib.sha256(public).hexdigest()
    except (FileNotFoundError,subprocess.CalledProcessError):
        # 无法读取Git公开模板时，不把可能含本机AppID的配置当成发布基线。
        manifest.pop('miniprogram/project.config.json', None)
    for name in ('package.json','package-lock.json','Dockerfile','compose.yaml'):
        manifest[name] = hashlib.sha256((ROOT/name).read_bytes().replace(b'\r\n',b'\n')).hexdigest()
    (out/'source-sha256.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    return 0 if result.wasSuccessful() and all(c['exit_code']==0 for c in checks) else 1


if __name__ == '__main__':
    sys.exit(main())
