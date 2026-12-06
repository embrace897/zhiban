"""只读校园资料 MCP 服务，stdio / JSON-RPC 2.0，固定 2025-11-25 协议。

独立子进程只打开已指定数据库的只读连接，不加载模型密钥或学生会话。
不提供任意 SQL、文件、shell 或写入工具。
"""
import json
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

from .planning import CAMPUS_TZ
from .retrieval import passage, terms

PROTOCOL = '2025-11-25'
TOOL = {'name': 'campus_knowledge_search', 'description': '检索尚未过期且已发布的校园办理资料',
        'inputSchema': {'type': 'object', 'properties': {'query': {'type': 'string', 'maxLength': 1800}},
                        'required': ['query'], 'additionalProperties': False},
        'annotations': {'readOnlyHint': True, 'destructiveHint': False, 'openWorldHint': False}}


def search(db, query):
    tokens = terms(query)
    ranked = []
    today = datetime.now(CAMPUS_TZ).date().isoformat()
    for row in db.execute("SELECT * FROM knowledge WHERE status='published' AND valid_until>=?", (today,)):
        doc = dict(row)
        found = passage(doc['content'], query)
        score = found['score'] + 2 * sum(t in doc['title'].lower() for t in tokens)
        if score:
            ranked.append((score, {'id': doc['id'], 'title': doc['title'], 'url': doc['source_url'],
                                   **found}))
    return [doc for _, doc in sorted(ranked, key=lambda x: (-x[0], x[1]['id']))[:3]]


def dispatch(db, message, initialized):
    if not isinstance(message, dict) or message.get('jsonrpc') != '2.0':
        raise ValueError('invalid request')
    method, params = message.get('method'), message.get('params', {})
    if not isinstance(params, dict):
        raise ValueError('invalid params')
    if method == 'initialize':
        if params.get('protocolVersion') != PROTOCOL:
            raise ValueError('unsupported protocol')
        return {'protocolVersion': PROTOCOL, 'capabilities': {'tools': {}},
                'serverInfo': {'name': 'zhiban-campus-knowledge', 'version': '1.0.0'}}
    if not initialized:
        raise ValueError('not initialized')
    if method == 'tools/list':
        return {'tools': [TOOL]}
    if method == 'tools/call':
        arguments = params.get('arguments', {})
        if params.get('name') != TOOL['name'] or not isinstance(arguments, dict) or set(arguments) != {'query'}:
            raise ValueError('tool not allowed')
        query = arguments['query']
        if not isinstance(query, str) or not 0 < len(query.strip()) <= 1800:
            raise ValueError('invalid query')
        docs = search(db, query)
        return {'content': [{'type': 'text', 'text': json.dumps({'sources': docs}, ensure_ascii=False)}],
                'structuredContent': {'sources': docs}, 'isError': False}
    raise ValueError('method not allowed')


def main():
    # mode=ro禁止创建/修改；客户端只传服务自身配置路径。
    uri = Path(sys.argv[1]).resolve().as_uri() + '?mode=ro'
    db = sqlite3.connect(uri, uri=True)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA query_only=ON')
    initialized = False
    handshake = False
    try:
        for line in sys.stdin.buffer:
            if len(line) > 16384:
                break
            message = None
            try:
                message = json.loads(line)
                if isinstance(message, dict) and message.get('method') == 'notifications/initialized':
                    initialized = handshake
                    continue
                result = dispatch(db, message, initialized)
                if message.get('method') == 'initialize':
                    handshake = True
                reply = {'jsonrpc': '2.0', 'id': message.get('id'), 'result': result}
            except (ValueError, TypeError, sqlite3.Error):
                reply = {'jsonrpc': '2.0', 'id': message.get('id') if isinstance(message, dict) else None,
                         'error': {'code': -32602, 'message': 'Invalid or unavailable request'}}
            sys.stdout.buffer.write(json.dumps(reply, ensure_ascii=False).encode() + b'\n')
            sys.stdout.buffer.flush()
    finally:
        db.close()


if __name__ == '__main__':
    main()
