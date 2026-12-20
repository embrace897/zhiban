"""截取由真实测试JSON生成的本地报告页面；使用独立的无账户Edge配置。"""
import argparse
import json
from pathlib import Path
import subprocess
import os

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', type=Path, default=Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'))
    parser.add_argument('--report-dir', type=Path, default=ROOT/'docs/assignment-4',
                        help='已有报告目录；可保留历史报告并截图独立回归结果')
    args = parser.parse_args()
    folder = args.report_dir.resolve()
    source = folder/'test-report.html'
    report = json.loads((folder/'test-report.json').read_text(encoding='utf-8'))
    if not source.is_file() or not args.browser.is_file():
        parser.error('请先生成HTML报告，并用--browser指定已安装的Chromium浏览器')
    target = folder/'screenshots/test-report.png'
    target.parent.mkdir(parents=True, exist_ok=True)
    profile = ROOT/'server/data/report-render-profile'
    command = [str(args.browser), '--headless=new', '--disable-gpu', '--disable-background-networking',
               '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1440,1400',
               '--user-data-dir='+str(profile), '--screenshot='+str(target), source.as_uri()]
    run = subprocess.run(command, capture_output=True, timeout=60,
                         creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
    if run.returncode or not target.is_file() or target.stat().st_size < 5000:
        raise RuntimeError('报告页面截图失败，请检查浏览器输出')
    (folder/'report-screenshot-info.json').write_text(json.dumps({
        'source': 'test-report.html', 'data_source': 'test-report.json',
        'checked_at': report['checked_at'], 'tests_run': report['tests_run'],
        'passed': report['passed'], 'renderer': 'Microsoft Edge headless; isolated local profile; local file only',
        'screenshot': 'screenshots/test-report.png',
        'scope': 'Screenshot of an actual rendered test report, not a fabricated terminal or phone screenshot'
    },ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('Actual local report screenshot:',target)


if __name__ == '__main__':
    main()
