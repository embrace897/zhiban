"""RFC5545 VTODO 导出。所有截止时间从校园UTC+8转换为UTC。"""
from datetime import datetime, timezone
from .planning import CAMPUS_TZ, due_datetime


def escape(value):
    value = ''.join(c for c in value if c in '\r\n\t' or (ord(c) >= 32 and ord(c) != 127))
    return value.replace('\\', '\\\\').replace('\r\n', '\n').replace('\r', '\n').replace('\n', '\\n').replace(';', '\\;').replace(',', '\\,')


def fold(line):
    # 单行不超过75个UTF-8字节；折行延续空格也计入75字节。
    parts = []
    current = ''
    for char in line:
        if len((current+char).encode('utf-8')) > 75:
            parts.append(current)
            current = ' '
        current += char
    parts.append(current)
    return '\r\n'.join(parts)


def export_tasks(affair, tasks):
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Milk Dragon//Zhiban//ZH', 'CALSCALE:GREGORIAN']
    for task in tasks:
        due = due_datetime(task['due']).replace(tzinfo=CAMPUS_TZ).astimezone(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        lines += ['BEGIN:VTODO', 'UID:'+task['id']+'@zhiban', 'DTSTAMP:'+stamp, 'DUE:'+due,
                  'SUMMARY:'+escape(task['title']), 'DESCRIPTION:'+escape(affair['title']+'；办理渠道：'+affair['location']),
                  'STATUS:'+('COMPLETED' if task['done'] else 'NEEDS-ACTION'),
                  'PERCENT-COMPLETE:'+('100' if task['done'] else '0'), 'END:VTODO']
    lines.append('END:VCALENDAR')
    return '\r\n'.join(fold(line) for line in lines)+'\r\n'
