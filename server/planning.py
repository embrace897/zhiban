"""可解释的日期建议：任务分阶段安排，执行前由学生调整和确认。

不推断课表空闲，也不把用户偏好文本直接解释为授权。
"""
from datetime import datetime, timedelta, timezone
from hashlib import sha256

CAMPUS_TZ = timezone(timedelta(hours=8))


def campus_now():
    return datetime.now(CAMPUS_TZ).replace(tzinfo=None, second=0, microsecond=0)


def due_datetime(value):
    # 只有日期的通知按当日23:59处理，并在页面明确展示该约定。
    return datetime.fromisoformat(value + (' 23:59' if len(value) == 10 else ''))


def key_for(affair_id, title):
    return affair_id + ':' + sha256(title.encode()).hexdigest()


def build_actions(affair, payload, tasks, current=None):
    current = current or campus_now()
    finish = due_datetime(payload['deadline'])
    steps = payload['steps']
    titles = [steps[0]] + ['准备材料：' + m for m in payload['materials']] + steps[1:]
    titles = list(dict.fromkeys(titles))
    current_by_key = {t['step_key']: t for t in tasks}
    delta = finish - due_datetime(affair['deadline'])
    # 最晚在截止前30分钟安排最终检查/提交；不足30分钟则明确提示。
    end = max(current, finish - timedelta(minutes=30)) if finish >= current else finish
    interval = max(timedelta(0), end - current)
    actions = []
    warnings = []
    if finish <= current:
        warnings.append('通知截止时间已过，建议日期仍在过去，请先确认是否仍可办理。')
    elif finish-current < timedelta(hours=24):
        warnings.append('距离截止不足24小时，请核实是否有足够准备时间。')
    if len(payload['deadline']) == 10:
        warnings.append('原通知仅有日期，安排上限暂按校园时间当日23:59计算；请核对具体时刻。')
    for index, title in enumerate(titles):
        key = key_for(affair['id'], title)
        old = current_by_key.pop(key, None)
        due = min(finish, current + interval * (index / max(1, len(titles)-1)))
        due = due.replace(second=0, microsecond=0)
        if old:
            due = due_datetime(old['due'])
            if payload['kind'] == 'change' and not old['done']:
                due = min(finish, due + delta)
        actions.append({'key': key, 'title': title, 'due': due.strftime('%Y-%m-%d %H:%M'),
                        'done': bool(old and old['done']), 'existing': bool(old),
                        'old_due': old['due'] if old else '', 'retained': False})
    # 材料被移除时不替用户删除已有工作，明确标记待核实。
    for old in current_by_key.values():
        due = due_datetime(old['due'])
        if payload['kind'] == 'change' and not old['done']:
            due = min(finish, due + delta)
        actions.append({'key': old['step_key'], 'title': old['title'], 'due': due.strftime('%Y-%m-%d %H:%M'),
                        'done': bool(old['done']), 'existing': True, 'old_due': old['due'], 'retained': True})
    if any(a['retained'] for a in actions):
        warnings.append('部分旧任务已不在新清单中，仍保留供人工核实。')
    if any(not a['done'] and due_datetime(a['due']) < current for a in actions):
        warnings.append('存在未完成且日期已过的任务，请在确认前调整。')
    return actions, list(dict.fromkeys(warnings))
