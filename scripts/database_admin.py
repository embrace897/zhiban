"""在线SQLite备份及恢复到新文件；绝不覆盖现有数据库。

python scripts/database_admin.py backup --source server/data/zhiban.db --output <受限目录>/backup.db
python scripts/database_admin.py restore --source <备份文件> --output <新数据库路径>
恢复自动撤销历史会话；核对新文件后停服切换ZHIBAN_DB，不覆盖运行中的WAL。
"""
import argparse
import json
import os
from pathlib import Path
import sqlite3


def validate(db):
    if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
        raise ValueError('数据库完整性检查失败')
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not {'users', 'sessions', 'affairs', 'plans', 'executions', 'tasks', 'messages', 'memories', 'knowledge', 'audit_logs'} <= tables:
        raise ValueError('不是知办运行数据库')
    if db.execute('PRAGMA user_version').fetchone()[0] != 1:
        raise ValueError('数据库版本不兼容')
    if db.execute('PRAGMA foreign_key_check').fetchone() is not None:
        raise ValueError('数据库引用检查失败')


def copy_database(source, output, restore=False):
    source, output = Path(source).resolve(), Path(output).resolve()
    if not source.is_file() or source == output:
        raise ValueError('源文件不存在，或目标与源文件相同')
    # 只读连接，不会因路径拼错创建空库。backup()能包含已提交的WAL内容。
    src = sqlite3.connect(source.as_uri()+'?mode=ro', uri=True, timeout=15)
    created = False
    try:
        validate(src)
        output.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with output.open('xb'):
            created = True
        if os.name != 'nt':
            output.chmod(0o600)
        dst = sqlite3.connect(output)
        try:
            src.backup(dst)
            if restore:
                with dst:
                    dst.execute('DELETE FROM sessions')
            # 独立备份文件不依赖源库WAL文件。
            dst.execute('PRAGMA journal_mode=DELETE')
            validate(dst)
            result = {'status': 'ok', 'operation': 'restore' if restore else 'backup',
                      'schema_version': 1, 'integrity_check': 'ok',
                      'sessions_revoked': restore,
                      'affairs': dst.execute('SELECT count(*) FROM affairs').fetchone()[0],
                      'tasks': dst.execute('SELECT count(*) FROM tasks').fetchone()[0]}
        finally:
            dst.close()
        return result
    except Exception:
        if created:
            output.unlink(missing_ok=True)
        raise
    finally:
        src.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=['backup', 'restore'])
    parser.add_argument('--source', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(copy_database(args.source, args.output, args.operation == 'restore'), ensure_ascii=False))
    except (ValueError, OSError, sqlite3.Error):
        parser.exit(1, '操作失败：源库无效、目标已存在或文件不可访问。现有文件不会被覆盖。\n')


if __name__ == '__main__':
    main()
