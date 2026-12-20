"""Python 3.11+ / SQLite 单实例 Alpha API。python -m server.app"""
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, urlencode
from urllib.request import urlopen
import hmac
import json
import logging
import os
import re
import secrets
import sqlite3
import time
import uuid
import ipaddress
import threading

from .agent_service import answer, extract, skill_for
from .planning import build_actions, due_datetime, campus_now, CAMPUS_TZ
from .calendar_export import export_tasks
from .rate_limit import RateLimiter

VERSION = '0.2.0-beta.2'


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def ident():
    return uuid.uuid4().hex


def dump(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def digest(value):
    return sha256(dump(value).encode()).hexdigest()


class ApiError(Exception):
    def __init__(self, code, message):
        self.code, self.message = code, message


def require(condition, message, code=400):
    if not condition:
        raise ApiError(code, message)


def lan_expiry(value=None, current=None):
    """默认两小时；显式截止必须带时区，且在启动时未来24小时内。"""
    current = time.time() if current is None else current
    if not value:
        return current + 7200
    try:
        stamp = datetime.fromisoformat(value)
        require(stamp.tzinfo is not None, '演示截止时间必须包含时区')
        expires = stamp.timestamp()
    except (ValueError, TypeError):
        raise ApiError(400, '演示截止时间格式无效')
    require(current < expires <= current + 86400, '演示截止时间必须在未来24小时内')
    return expires


def text(data, key, limit=1000, optional=False):
    value = data.get(key, '')
    require(isinstance(value, str), key + '必须为文字')
    value = value.strip()
    require((optional or bool(value)) and len(value) <= limit, key + '为空或长度超限')
    return value


def deadline(value):
    require(isinstance(value, str), '截止时间格式错误')
    require(bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?', value)), '截止时间请填写 YYYY-MM-DD 或 YYYY-MM-DD HH:mm')
    try:
        datetime.fromisoformat(value)
    except ValueError:
        raise ApiError(400, '截止时间不存在')
    return value


def materials(data):
    value = data.get('materials', [])
    require(isinstance(value, list) and len(value) <= 30 and all(isinstance(v, str) and 0 < len(v.strip()) <= 200 for v in value), '材料清单格式错误')
    return list(dict.fromkeys(v.strip() for v in value))


class Connection(sqlite3.Connection):
    def __exit__(self, *args):
        try:
            return super().__exit__(*args)
        finally:
            self.close()


class Service:
    def __init__(self, path=None, mode=None, lan_key=None):
        self.path = str(path or os.getenv('ZHIBAN_DB', 'server/data/zhiban.db'))
        self.database_url = os.getenv('ZHIBAN_DATABASE_URL', '') if path is None else ''
        self.postgres = bool(self.database_url)
        if os.getenv('ZHIBAN_CLOUDBASE') == '1' and not self.postgres:
            require(
                os.getenv('ZHIBAN_ALLOW_EPHEMERAL_DEMO') == '1',
                'CloudBase必须配置持久PostgreSQL，禁止回退容器临时SQLite（若仅用于临时虚构演示，请显式设置 ZHIBAN_ALLOW_EPHEMERAL_DEMO=1）',
                503,
            )
            print('WARNING: ZHIBAN_ALLOW_EPHEMERAL_DEMO=1 enabled; CloudBase container SQLite is ephemeral and resets on restart.', flush=True)
        self.mode = mode or os.getenv('ZHIBAN_MODE', 'demo')
        require(self.mode in ('demo', 'production', 'lan-demo'), 'ZHIBAN_MODE配置无效')
        self.lan_key = lan_key if lan_key is not None else os.getenv('ZHIBAN_LAN_KEY', '')
        if self.mode == 'lan-demo':
            require(isinstance(self.lan_key, str) and bool(re.fullmatch(r'[A-Za-z0-9_-]{24,128}',self.lan_key)), '局域网演示必须配置24至128位英文、数字或横线组成的临时访问码')
        self.lan_expires = lan_expiry(os.getenv('ZHIBAN_LAN_EXPIRES_AT')) if self.mode == 'lan-demo' else time.time() + 7200
        self.limiter = RateLimiter()
        if not self.postgres:
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.executescript(Path(__file__).with_name('schema.sql').read_text(encoding='utf-8'))

    def connect(self):
        if self.postgres:
            from .postgres import Connection as PostgresConnection
            return PostgresConnection(self.database_url)
        db = sqlite3.connect(self.path, timeout=15, factory=Connection)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        db.execute('PRAGMA journal_mode=WAL')
        return db

    @contextmanager
    def transaction(self):
        db = self.connect()
        try:
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def audit(self, db, uid, action, target):
        db.execute('INSERT INTO audit_logs VALUES(?,?,?,?,?)', (ident(), uid, action, target, now()))

    def owned(self, db, table, uid, key):
        # table 仅由静态代码传入。
        row = db.execute(f'SELECT * FROM {table} WHERE id=? AND user_id=?', (key, uid)).fetchone()
        require(row is not None, '记录不存在或无权访问', 404)
        return dict(row)

    def login(self, data, *, guest=False):
        require(not guest or self.mode in ('demo', 'lan-demo'), '正式环境不提供演示身份', 404)
        if self.mode in ('demo', 'lan-demo'):
            # 每次新登录创建隔离身份；令牌由小程序持久保存。禁止公开暴露此模式。
            uid = 'demo_' + ident()
        else:
            code = text(data, 'code', 256)
            require(os.getenv('WX_APPID') and os.getenv('WX_SECRET'), '微信登录尚未配置', 503)
            query = urlencode({'appid': os.environ['WX_APPID'], 'secret': os.environ['WX_SECRET'],
                               'js_code': code, 'grant_type': 'authorization_code'})
            try:
                with urlopen('https://api.weixin.qq.com/sns/jscode2session?' + query, timeout=10) as res:
                    payload = json.load(res)
                require(bool(payload.get('openid')), '微信登录失败，请重试', 401)
                uid = payload['openid']
            except ApiError:
                raise
            except Exception:
                raise ApiError(503, '微信登录服务暂不可用')
        role = 'admin' if uid in os.getenv('ZHIBAN_ADMIN_OPENIDS', '').split(',') else 'student'
        if self.mode == 'demo' and os.getenv('ZHIBAN_DEMO_ADMIN') == '1' and not guest:
            role = 'admin'
        if guest:
            role = 'student'
        ttl = min(7200, max(1, int(self.lan_expires-time.time()))) if guest and self.mode == 'lan-demo' else (7200 if guest else 86400*7)
        token = secrets.token_urlsafe(32)
        with self.transaction() as db:
            db.execute('INSERT INTO users VALUES(?,?) ON CONFLICT(id) DO UPDATE SET role=excluded.role', (uid, role))
            db.execute('DELETE FROM sessions WHERE expires<?', (int(time.time()),))
            db.execute('INSERT INTO sessions VALUES(?,?,?)', (sha256(token.encode()).hexdigest(), uid, int(time.time()) + ttl))
        return {'token': token, 'role': role, 'mode': self.mode, 'expires_in': ttl}

    def authenticate(self, token):
        with self.connect() as db:
            row = db.execute('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?',
                             (sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
        require(row is not None, '请重新登录', 401)
        return dict(row)

    def call(self, method, path, data=None, token='', demo_key=''):
        data = {} if data is None else data
        require(isinstance(data, dict), '请求体必须为JSON对象')
        if method == 'GET' and path == '/health':
            return {'status': 'ok', 'version': VERSION, 'mode': self.mode}
        if self.mode == 'lan-demo':
            require(time.time() < self.lan_expires, '本次局域网演示已到期，请在电脑重新启动', 403)
            require(isinstance(demo_key, str) and demo_key.isascii() and hmac.compare_digest(demo_key, self.lan_key), '局域网访问码错误或未填写', 403)
        if method == 'POST' and path == '/api/login':
            return self.login(data)
        user = self.authenticate(token)
        uid = user['id']
        if self.mode == 'production':
            require(self.limiter.allow(('user', uid), 120), '请求过于频繁，请稍后再试', 429)
        if method == 'POST' and path == '/api/logout':
            with self.transaction() as db:
                db.execute('DELETE FROM sessions WHERE token_hash=?', (sha256(token.encode()).hexdigest(),))
            return {'ok': True}
        if method == 'POST' and path == '/api/demo/experience':
            require(self.mode in ('demo', 'lan-demo'), '正式环境不提供演示身份', 404)
            require(data.get('confirmed') is True, '请确认使用独立的虚构体验身份')
            return dict(self.login({}, guest=True), experience=True)
        if method == 'POST' and path == '/api/parse':
            return extract(text(data, 'source', 16000))
        # 模型网络调用放在数据库写事务之外。
        if method == 'POST' and re.fullmatch('/api/affairs/[^/]+/ask', path):
            if self.mode == 'production':
                require(self.limiter.allow(('ask', uid), 6), '提问过于频繁，请稍后再试', 429)
            with self.connect() as db:
                affair = self.owned(db, 'affairs', uid, path.split('/')[3])
                return answer(db, uid, affair, text(data, 'question', 1500))
        with self.transaction() as db:
            if path in ('/api/account/export', '/api/account'):
                # 在持有写锁后重新核验会话，避免排队中的旧请求越过注销。
                session = db.execute('SELECT user_id FROM sessions WHERE token_hash=? AND expires>?',
                                     (sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
                require(session is not None and session['user_id'] == uid, '请重新登录', 401)
                tables = ('affairs', 'plans', 'executions', 'tasks', 'messages', 'memories', 'audit_logs')
                if path == '/api/account/export' and method == 'GET':
                    records = {table: [dict(row) for row in db.execute(f'SELECT * FROM {table} WHERE user_id=?', (uid,))]
                               for table in tables}
                    for rows in records.values():
                        for row in rows:
                            row.pop('user_id', None)
                    return {'filename': 'zhiban-personal-data.json',
                            'content': dump({'schema_version': 1, 'exported_at': now(), 'records': records})}
                if path == '/api/account' and method == 'DELETE':
                    require(data.get('confirmed') is True and data.get('confirmation') == 'DELETE_MY_ACCOUNT',
                            '注销账号需要本人明确确认')
                    for table in ('executions', 'tasks', 'plans', 'affairs', 'messages', 'memories', 'audit_logs', 'sessions'):
                        db.execute(f'DELETE FROM {table} WHERE user_id=?', (uid,))
                    db.execute('DELETE FROM users WHERE id=?', (uid,))
                    return {'ok': True, 'account_deleted': True}
            if path == '/api/me' and method == 'GET':
                result = {'role': user['role'], 'mode': self.mode}
                if self.mode == 'lan-demo':
                    result['demo_expires_at'] = datetime.fromtimestamp(self.lan_expires, CAMPUS_TZ).isoformat(timespec='seconds')
                return result
            if path == '/api/affairs':
                if method == 'GET':
                    return [dict(r) for r in db.execute('SELECT * FROM affairs WHERE user_id=? ORDER BY created DESC', (uid,))]
                if method == 'POST':
                    require(data.get('reviewed') is True, '请先核对通知字段')
                    key = ident()
                    db.execute('INSERT INTO affairs VALUES(?,?,?,?,?,?,?,1,?,?)',
                               (key, uid, text(data, 'title', 100), text(data, 'source', 16000), deadline(data.get('deadline')),
                                text(data, 'location', 300, True), dump(materials(data)), 'active', now()))
                    self.audit(db, uid, 'affair.create', key)
                    return self.owned(db, 'affairs', uid, key)
            if path == '/api/tasks' and method == 'GET':
                return [dict(r) for r in db.execute('SELECT t.*,a.title AS affair_title,a.status AS affair_status FROM tasks t JOIN affairs a ON a.id=t.affair_id WHERE t.user_id=? ORDER BY t.due,t.title', (uid,))]
            if re.fullmatch('/api/tasks/[^/]+', path) and method == 'PATCH':
                key = path.split('/')[3]
                task = self.owned(db, 'tasks', uid, key)
                affair = self.owned(db, 'affairs', uid, task['affair_id'])
                require(affair['status'] == 'active', '事务已办结，不能修改任务', 409)
                require(isinstance(data.get('done'), bool), '任务状态必须为布尔值')
                if bool(task['done']) != data['done']:
                    db.execute('UPDATE tasks SET done=? WHERE id=?', (int(data['done']), key))
                    db.execute('UPDATE affairs SET revision=revision+1 WHERE id=?', (task['affair_id'],))
                    self.audit(db, uid, 'task.update', task['affair_id'])
                return {'ok': True}
            if path == '/api/messages' and method == 'GET':
                return [dict(r) for r in db.execute('SELECT * FROM messages WHERE user_id=? ORDER BY created DESC', (uid,))]
            if re.fullmatch('/api/messages/[^/]+', path) and method == 'PATCH':
                key = path.split('/')[3]
                self.owned(db, 'messages', uid, key)
                db.execute('UPDATE messages SET is_read=1 WHERE id=?', (key,))
                return {'ok': True}
            if path == '/api/memories':
                if method == 'GET':
                    return [dict(r) for r in db.execute('SELECT * FROM memories WHERE user_id=? ORDER BY created DESC', (uid,))]
                if method == 'POST':
                    require(data.get('confirmed') is True, '保存偏好需要明确确认')
                    require(db.execute('SELECT count(*) FROM memories WHERE user_id=?', (uid,)).fetchone()[0] < 30, '最多保存30条偏好')
                    key = ident()
                    db.execute('INSERT INTO memories VALUES(?,?,?,?)', (key, uid, text(data, 'content', 300), now()))
                    self.audit(db, uid, 'memory.create', key)
                    return {'id': key}
            if path.startswith('/api/memories/') and method == 'DELETE':
                key = path.split('/')[-1]
                self.owned(db, 'memories', uid, key)
                db.execute('DELETE FROM memories WHERE id=?', (key,))
                self.audit(db, uid, 'memory.delete', key)
                return {'ok': True}
            if path.startswith('/api/admin/'):
                require(user['role'] == 'admin', '仅管理员可访问', 403)
                if path == '/api/admin/audit' and method == 'GET':
                    return [dict(r) for r in db.execute('SELECT id,action,target_id,created FROM audit_logs ORDER BY created DESC LIMIT 100')]
                if path == '/api/admin/knowledge':
                    if method == 'GET':
                        return [dict(r) for r in db.execute('SELECT * FROM knowledge ORDER BY created DESC')]
                    if method == 'POST':
                        key = ident()
                        source = text(data, 'source_url', 500)
                        require(source.startswith('https://'), '来源必须为https链接')
                        expiry = deadline(text(data, 'valid_until', 10))
                        db.execute('INSERT INTO knowledge VALUES(?,?,?,?,?,?,?)', (key, text(data, 'title', 100), text(data, 'content', 12000), source, 'draft', expiry, now()))
                        self.audit(db, uid, 'knowledge.create', key)
                        return {'id': key}
                if re.fullmatch('/api/admin/knowledge/[^/]+', path) and method == 'PATCH':
                    key = path.split('/')[-1]
                    require(data.get('status') in ('draft', 'published', 'disabled'), '资料状态无效')
                    require(db.execute('SELECT id FROM knowledge WHERE id=?', (key,)).fetchone(), '资料不存在', 404)
                    db.execute('UPDATE knowledge SET status=? WHERE id=?', (data['status'], key))
                    self.audit(db, uid, 'knowledge.' + data['status'], key)
                    return {'ok': True}
            if re.fullmatch('/api/affairs/[^/]+(?:/(?:plans|changes|complete|calendar))?', path):
                key = path.split('/')[3]
                affair = self.owned(db, 'affairs', uid, key)
                if len(path.split('/')) == 4 and method == 'GET':
                    affair['materials'] = json.loads(affair['materials'])
                    affair['tasks'] = [dict(r) for r in db.execute('SELECT * FROM tasks WHERE affair_id=?', (key,))]
                    affair['executions'] = [dict(r) for r in db.execute('SELECT e.id,e.plan_id,e.created FROM executions e JOIN plans p ON p.id=e.plan_id WHERE p.affair_id=? ORDER BY e.created DESC', (key,))]
                    return affair
                if path.endswith('/calendar') and method == 'GET':
                    tasks = [dict(r) for r in db.execute('SELECT * FROM tasks WHERE affair_id=? ORDER BY due,title', (key,))]
                    require(bool(tasks), '请先确认执行方案，再导出待办日历')
                    return {'filename': '知办待办.ics', 'content': export_tasks(affair, tasks)}
                require(affair['status'] == 'active', '事务已办结，不能继续规划', 409)
                if path.endswith('/complete') and method == 'POST':
                    require(data.get('confirmed') is True, '需要本人确认办结')
                    require(not db.execute('SELECT 1 FROM tasks WHERE affair_id=? AND done=0', (key,)).fetchone(), '仍有未完成任务', 409)
                    db.execute("UPDATE affairs SET status='completed',revision=revision+1 WHERE id=?", (key,))
                    self.audit(db, uid, 'affair.complete', key)
                    return {'ok': True}
                if method == 'POST' and (path.endswith('/plans') or path.endswith('/changes')):
                    skill = skill_for(affair['title'])
                    payload = {'kind': 'initial', 'skill': skill['name'], 'steps': skill['steps'],
                               'deadline': affair['deadline'], 'outline': skill['outline'],
                               'materials': json.loads(affair['materials']), 'location': affair['location']}
                    if path.endswith('/changes'):
                        require(data.get('reviewed') is True, '请先核对补充通知')
                        new_deadline = deadline(data.get('deadline'))
                        new_materials = materials(data)
                        new_location = text(data, 'location', 300, True)
                        payload.update(kind='change', source=text(data, 'source', 16000), deadline=new_deadline,
                                       materials=new_materials, location=new_location,
                                       diff={'deadline': [affair['deadline'], new_deadline],
                                             'materials': [json.loads(affair['materials']), new_materials],
                                             'location': [affair['location'], new_location]},
                                       affected_tasks=[dict(r) for r in db.execute('SELECT id,title,due,done FROM tasks WHERE affair_id=?', (key,))])
                    plan_id = ident()
                    tasks = [dict(r) for r in db.execute('SELECT * FROM tasks WHERE affair_id=? ORDER BY due,title', (key,))]
                    actions, warnings = build_actions(affair, payload, tasks)
                    payload.update(actions=actions, warnings=warnings, scheduling='staged-v1')
                    # 将事务版本纳入摘要，执行必须同时核对摘要和版本。
                    payload.update(affair_id=key, base_revision=affair['revision'], title=affair['title'])
                    hashed = digest(payload)
                    db.execute('INSERT INTO plans VALUES(?,?,?,?,?,?,?,?)', (plan_id, uid, key, affair['revision'], dump(payload), hashed, 'pending', now()))
                    self.audit(db, uid, 'plan.create', plan_id)
                    return {'id': plan_id, 'digest': hashed, 'payload': payload, 'status': 'pending'}
            if re.fullmatch('/api/plans/[^/]+(?:/execute)?', path):
                key = path.split('/')[3]
                plan = self.owned(db, 'plans', uid, key)
                if method == 'GET' and not path.endswith('/execute'):
                    result = db.execute('SELECT result FROM executions WHERE plan_id=?', (key,)).fetchone()
                    payload = json.loads(plan['payload'])
                    affair = self.owned(db, 'affairs', uid, plan['affair_id'])
                    stale = result is None and ('actions' not in payload or affair['revision'] != plan['base_revision'] or affair['status'] != 'active')
                    return dict(plan, payload=payload, stale=stale, result=json.loads(result['result']) if result else None)
                if method == 'PATCH' and not path.endswith('/execute'):
                    require(plan['status'] == 'pending', '已执行方案不能再编辑', 409)
                    require(isinstance(data.get('digest'), str) and hmac.compare_digest(data['digest'], plan['digest']), '方案已更新，请刷新后再编辑', 409)
                    affair = self.owned(db, 'affairs', uid, plan['affair_id'])
                    require(affair['status'] == 'active' and affair['revision'] == plan['base_revision'], '事务或任务已变化，请重新生成方案', 409)
                    payload = json.loads(plan['payload'])
                    require('actions' in payload, '旧版方案需要重新生成', 409)
                    dates = data.get('dates')
                    require(isinstance(dates, dict) and 0 < len(dates) <= 100, '请提交待调整的任务日期')
                    by_key = {a['key']: a for a in payload['actions']}
                    for action_key, value in dates.items():
                        require(action_key in by_key, '方案不包含此任务')
                        action = by_key[action_key]
                        require(not action['done'], '已完成任务日期不能修改')
                        value = deadline(value)
                        require(len(value) == 16, '任务日期需精确到分钟')
                        require(due_datetime(value) <= due_datetime(payload['deadline']), '任务日期不能晚于通知截止时间')
                        action['due'] = value
                    payload['warnings'] = [w for w in payload['warnings'] if w != '存在未完成且日期已过的任务，请在确认前调整。']
                    if any(not a['done'] and due_datetime(a['due']) < campus_now() for a in payload['actions']):
                        payload['warnings'].append('存在未完成且日期已过的任务，请在确认前调整。')
                    hashed = digest(payload)
                    db.execute('UPDATE plans SET payload=?,digest=? WHERE id=?', (dump(payload), hashed, key))
                    self.audit(db, uid, 'plan.dates', key)
                    return {'id': key, 'digest': hashed, 'payload': payload, 'status': 'pending', 'result': None}
                if method == 'POST' and path.endswith('/execute'):
                    require(data.get('confirmed') is True, '执行前请明确确认')
                    require(isinstance(data.get('digest'), str) and hmac.compare_digest(data['digest'], plan['digest']), '确认摘要不匹配', 409)
                    existing = db.execute('SELECT result FROM executions WHERE plan_id=?', (key,)).fetchone()
                    if existing:
                        return dict(json.loads(existing['result']), replayed=True)
                    affair = self.owned(db, 'affairs', uid, plan['affair_id'])
                    require(affair['revision'] == plan['base_revision'] and affair['status'] == 'active', '事务已变化，请重新生成方案', 409)
                    payload = json.loads(plan['payload'])
                    require('actions' in payload, '此方案来自旧版本，请重新生成后确认', 409)
                    if payload['kind'] == 'change':
                        db.execute('UPDATE affairs SET deadline=?,materials=?,location=?,source=source||?,revision=revision+1 WHERE id=?',
                                   (payload['deadline'], dump(payload['materials']), payload['location'], '\n\n【补充通知】\n' + payload['source'], affair['id']))
                    else:
                        db.execute('UPDATE affairs SET revision=revision+1 WHERE id=?', (affair['id'],))
                    for action in payload['actions']:
                        db.execute('INSERT INTO tasks VALUES(?,?,?,?,?,?,0) ON CONFLICT(step_key) DO UPDATE SET due=excluded.due',
                                   (ident(), uid, affair['id'], action['key'], action['title'], action['due']))
                    outline = '# ' + affair['title'] + ' · 材料提纲\n\n' + '\n'.join('## ' + v + '\n待本人填写\n' for v in payload['outline'])
                    result = {'id': ident(), 'plan_id': key, 'status': 'succeeded', 'replayed': False,
                              'task_count': db.execute('SELECT count(*) FROM tasks WHERE affair_id=?', (affair['id'],)).fetchone()[0],
                              'artifact': {'filename': '材料提纲.md', 'content': outline},
                              'message': '平台任务及内部消息已生成。请本人到通知指定渠道提交。'}
                    db.execute('INSERT INTO executions VALUES(?,?,?,?,?)', (result['id'], key, uid, dump(result), now()))
                    db.execute("UPDATE plans SET status='executed' WHERE id=?", (key,))
                    db.execute('INSERT INTO messages VALUES(?,?,?,?,0,?)', (ident(), uid, affair['title'], '方案已执行；截止：' + payload['deadline'] + '。请在小程序查看待办。', now()))
                    self.audit(db, uid, 'plan.execute', key)
                    return result
            raise ApiError(404, '接口不存在')


def make_handler(service):
    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(10)

        def log_message(self, fmt, *args):
            # 不记录查询、令牌和用户正文。
            logging.info('%s %s', self.command, urlparse(self.path).path)

        def handle_api(self):
            try:
                if service.mode == 'production' and urlparse(self.path).path == '/api/login':
                    # 不信任任意调用方伪造的X-Forwarded-For；代理后按代理入口合计。
                    require(service.limiter.allow(('login', self.client_address[0]), 20), '登录请求过于频繁，请稍后再试', 429)
                length = int(self.headers.get('Content-Length', '0'))
                require(0 <= length <= 65536, '请求过大', 413)
                data = json.loads(self.rfile.read(length)) if length else {}
                auth = self.headers.get('Authorization', '')
                token = auth[7:] if auth.startswith('Bearer ') else ''
                result = service.call(self.command, urlparse(self.path).path, data, token,
                                      demo_key=self.headers.get('X-Zhiban-Demo-Key', ''))
                status = 200
                payload = {'data': result}
            except ApiError as exc:
                status, payload = exc.code, {'error': exc.message}
            except (ValueError, UnicodeError):
                status, payload = 400, {'error': '请求格式无效'}
            except Exception:
                logging.exception('API内部异常')
                status, payload = 500, {'error': '服务暂不可用，请稍后重试'}
            body = dump(payload).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.wfile.write(body)

        do_GET = do_POST = do_PATCH = do_DELETE = handle_api
    return Handler


def validate_host(mode, host):
    require(mode != 'demo' or host in ('127.0.0.1', 'localhost', '::1'), '演示模式只允许监听本机；公开部署必须使用production')
    if mode == 'lan-demo':
        try:
            address = ipaddress.ip_address(host)
            allowed = any(address in ipaddress.ip_network(net) for net in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'))
        except ValueError:
            allowed = False
        require(allowed, '局域网演示只能绑定具体RFC1918私有IPv4地址，不能绑定公网或0.0.0.0')


def main():
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(message)s')
    service = Service()
    if service.mode == 'production':
        require(bool(re.fullmatch(r'wx[a-fA-F0-9]{16}', os.getenv('WX_APPID', ''))) and bool(os.getenv('WX_SECRET')), '正式启动前必须配置有效格式的WX_APPID和WX_SECRET', 503)
    host = os.getenv('ZHIBAN_HOST', '127.0.0.1')
    validate_host(service.mode, host)
    server = ThreadingHTTPServer((host, int(os.getenv('PORT', '8787'))), make_handler(service))
    mirror = None
    if service.mode == 'lan-demo':
        # 同一服务的本机入口供电脑模拟器使用；手机访问上方具体Wi-Fi地址。
        mirror = ThreadingHTTPServer(('127.0.0.1', server.server_port), make_handler(service))
        threading.Thread(target=mirror.serve_forever, daemon=True).start()
    logging.info('知办 %s http://%s:%s mode=%s', VERSION, host, server.server_port, service.mode)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if mirror:
            mirror.shutdown()
            mirror.server_close()


if __name__ == '__main__':
    main()
