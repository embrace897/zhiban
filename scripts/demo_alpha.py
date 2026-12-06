"""无需AppID的本机业务演示；python scripts/demo_alpha.py --output demo-output。

使用临时隔离数据库，不读取或修改真实用户数据。所有通知均为虚构示例。
"""
import argparse
from datetime import timedelta
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server.app import Service, ApiError, VERSION
from server.planning import campus_now


def demonstrate(output):
    output.mkdir(parents=True, exist_ok=True)
    events = []
    with tempfile.TemporaryDirectory(prefix='zhiban-demo-') as directory:
        service = Service(Path(directory) / 'demo.db', 'demo')
        token = service.login({})['token']
        def call(method, path, data=None):
            return service.call(method, path, data, token)
        finish = (campus_now() + timedelta(days=10)).replace(hour=18, minute=0)
        due = finish.strftime('%Y-%m-%d %H:%M')
        source = f'校园创新竞赛报名（虚构演示）\n截止时间：{due}\n提交平台：学院教学平台\n材料：报名表、作品说明'
        parsed = call('POST', '/api/parse', {'source': source})
        affair = call('POST', '/api/affairs', dict(parsed, source=source, reviewed=True))
        base = '/api/affairs/' + affair['id']
        plan = call('POST', base + '/plans')
        first = plan['payload']['actions'][0]
        edit = (campus_now() + timedelta(days=1)).strftime('%Y-%m-%d %H:%M')
        plan = call('PATCH', '/api/plans/' + plan['id'], {'digest': plan['digest'], 'dates': {first['key']: edit}})
        confirm = {'digest': plan['digest'], 'confirmed': True}
        result = call('POST', '/api/plans/' + plan['id'] + '/execute', confirm)
        replay = call('POST', '/api/plans/' + plan['id'] + '/execute', confirm)
        assert replay['id'] == result['id'] and replay['replayed']
        events.append({'step': '确认及重放', 'tasks': result['task_count'], 'duplicate_created': False})
        task = call('GET', '/api/tasks')[0]
        pending = call('POST', base + '/plans')
        call('PATCH', '/api/tasks/' + task['id'], {'done': True})
        try:
            call('POST', '/api/plans/' + pending['id'] + '/execute', {'digest': pending['digest'], 'confirmed': True})
        except ApiError as exc:
            assert exc.code == 409
            events.append({'step': '旧方案保护', 'status': exc.code})
        else:
            raise AssertionError('旧方案未失效')
        new_due = (finish + timedelta(days=2)).strftime('%Y-%m-%d %H:%M')
        change = call('POST', base + '/changes', {'source': '补充通知（虚构）：顺延两天，增加承诺书。',
                      'deadline': new_due, 'location': '学院教学平台', 'materials': ['报名表', '作品说明', '承诺书'], 'reviewed': True})
        assert call('GET', base)['deadline'] == due
        final = call('POST', '/api/plans/' + change['id'] + '/execute', {'digest': change['digest'], 'confirmed': True})
        detail = call('GET', base)
        assert detail['deadline'] == new_due
        assert next(t for t in detail['tasks'] if t['id'] == task['id'])['done']
        calendar = call('GET', base + '/calendar')
        for artifact in [result['artifact'], calendar]:
            (output / artifact['filename']).write_bytes(artifact['content'].encode('utf-8'))
        events.append({'step': '变更确认', 'tasks': final['task_count'], 'completed_task_preserved': True})
        record = {'version': VERSION, 'data': 'fictional', 'scope': 'local service, not WeChat device',
                  'events': events, 'before_deadline': due, 'after_deadline': new_due,
                  'actions': change['payload']['actions'], 'result': 'passed'}
        (output / '演示结果.json').write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding='utf-8')
    print('PASS: 通知 → 日期调整 → 确认执行 → 重复请求 → 旧方案保护 → 补充通知 → 日历导出')
    print('Artifacts:', output.resolve())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('demo-output'))
    demonstrate(parser.parse_args().output)
