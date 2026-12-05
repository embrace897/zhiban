"""在仓库根目录运行：python scripts/run_checks.py。更新真实检查记录。"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import hashlib
import json
import platform
import subprocess
import sys

root=Path(__file__).resolve().parents[1]
output=root/'docs/assignment-3'
output.mkdir(parents=True,exist_ok=True)
record=['Checked at '+datetime.now(timezone(timedelta(hours=8))).isoformat(timespec='seconds'),
        'Python '+platform.python_version(),platform.platform(),
        'Scope: local source/API/page-JS checks; no WeChat compiler or device verification.']
ok=True
for command in [[sys.executable,'-m','unittest','discover','-s','tests','-v'],
                ['node','scripts/check_miniprogram.js'],['node','scripts/check_templates.js'],
                [sys.executable,'-m','compileall','-q','server']]:
    result=subprocess.run(command,cwd=root,capture_output=True,text=True,encoding='utf-8',errors='replace')
    record.extend(['\n$ '+' '.join(command),result.stdout,result.stderr,'Exit code: '+str(result.returncode)])
    print(result.stdout,end='');print(result.stderr,end='')
    ok=ok and result.returncode==0
(output/'test-results.txt').write_text('\n'.join(record),encoding='utf-8')
manifest={str(p.relative_to(root)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest()
          for directory in ['server','miniprogram','tests','scripts']
          for p in sorted((root/directory).rglob('*'))
          if p.is_file() and '__pycache__' not in p.parts and 'data' not in p.relative_to(root/directory).parts
          and p.suffix not in ['.pyc','.db'] and p.name not in ['.env','project.private.config.json']}
for filename in ['package.json','package-lock.json']:
    # npm可能按Windows环境重写换行；摘要与Git归档的LF规范保持一致。
    manifest[filename]=hashlib.sha256((root/filename).read_bytes().replace(b'\r\n',b'\n')).hexdigest()
(output/'source-sha256.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
sys.exit(0 if ok else 1)
