"""固定本地只读 MCP 工具；不接受用户或模型提供的启动命令。"""
import json
import os
from pathlib import Path
import subprocess
import sys
import queue
import threading
import time
from .mcp_knowledge import PROTOCOL, TOOL


def knowledge_search(db_path, query):
    def request(key, method, params):
        return {'jsonrpc': '2.0', 'id': key, 'method': method, 'params': params}
    # 子进程不继承WX/LLM密钥、访问码或登录令牌。
    env = {k: v for k, v in os.environ.items() if k.upper() in
           {'SYSTEMROOT', 'WINDIR', 'PATH', 'TEMP', 'TMP', 'LANG', 'LC_ALL'}}
    env['PYTHONUTF8'] = '1'
    proc = subprocess.Popen([sys.executable, '-m', 'server.mcp_knowledge', str(Path(db_path).resolve())],
                            cwd=Path(__file__).resolve().parents[1], env=env,
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            text=True, encoding='utf-8',
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
    replies = queue.Queue(maxsize=4)
    finish = time.monotonic()+5
    def reader():
        try:
            for _ in range(3):
                replies.put_nowait(proc.stdout.readline(50001))
        except (OSError, ValueError, queue.Full):
            pass
    worker = threading.Thread(target=reader, daemon=True)
    worker.start()
    def send(message):
        proc.stdin.write(json.dumps(message, ensure_ascii=False)+'\n')
        proc.stdin.flush()
    def exchange(message):
        send(message)
        raw = replies.get(timeout=max(0.001, finish-time.monotonic()))
        if not raw or len(raw) > 50000:
            raise RuntimeError('Invalid MCP response')
        value = json.loads(raw)
        if value.get('jsonrpc') != '2.0' or value.get('id') != message['id'] or 'error' in value:
            raise RuntimeError('MCP request failed')
        return value['result']
    try:
        # 收到初始化响应并验证版本后，才通知就绪并发现/调用工具。
        init = exchange(request(1, 'initialize', {'protocolVersion': PROTOCOL, 'capabilities': {},
                        'clientInfo': {'name': 'zhiban', 'version': '1.0.0'}}))
        if init.get('protocolVersion') != PROTOCOL:
            raise RuntimeError('MCP protocol mismatch')
        send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
        tools = exchange(request(2, 'tools/list', {}))
        if not any(t.get('name') == TOOL['name'] for t in tools.get('tools', [])):
            raise RuntimeError('MCP tool missing')
        value = exchange(request(3, 'tools/call', {'name': TOOL['name'], 'arguments': {'query': query}}))
    finally:
        proc.stdin.close()
        if proc.poll() is None:
            proc.kill()
        proc.wait(timeout=2)
        worker.join(timeout=1)
        proc.stdout.close()
    if value.get('isError'):
        raise RuntimeError('MCP tool failed')
    sources = value['structuredContent']['sources']
    if not isinstance(sources, list) or len(sources) > 3:
        raise RuntimeError('Invalid MCP sources')
    return sources
