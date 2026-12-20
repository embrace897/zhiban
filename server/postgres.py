"""Optional PostgreSQL storage; SQLite remains the default for local demos.

SQL comes only from the application's static statements. The transaction-wide
advisory lock preserves the original SQLite single-writer semantics, including
plan execution idempotency. This is deliberately a small-demo adapter.
"""
import os
from pathlib import Path
import threading

_slots = threading.BoundedSemaphore(4)
LOCK_ID = 8750974


class Row(dict):
    def __getitem__(self, key):
        return list(self.values())[key] if isinstance(key, int) else super().__getitem__(key)


def row_factory(cursor):
    names = [col.name for col in cursor.description] if cursor.description else []
    return lambda values: Row(zip(names, values))


class Connection:
    dialect = 'postgresql'

    def __init__(self, dsn):
        from psycopg import connect
        from psycopg.conninfo import conninfo_to_dict
        params = conninfo_to_dict(dsn)
        if params.get('sslmode') != 'verify-full' and not (
            os.getenv('ZHIBAN_PG_LOCAL_TEST') == '1' and params.get('host') == '127.0.0.1'):
            raise ValueError('PostgreSQL requires sslmode=verify-full (loopback tests may opt out)')
        if not _slots.acquire(timeout=10):
            raise RuntimeError('Database connections busy')
        self.closed = False
        try:
            self.db = connect(dsn, connect_timeout=10, row_factory=row_factory,
                              options='-c search_path=zhiban -c statement_timeout=15000 -c lock_timeout=10000')
        except Exception:
            _slots.release()
            raise

    def execute(self, sql, params=()):
        if sql == 'BEGIN IMMEDIATE':
            return self.db.execute('SELECT pg_advisory_xact_lock(%s)', (LOCK_ID,))
        return self.db.execute(sql.replace('?', '%s'), params)

    def executescript(self, unused):
        # Never put application tables in public, where PostgREST may expose them.
        self.db.execute('SELECT pg_advisory_xact_lock(%s)', (LOCK_ID,))
        self.db.execute('CREATE SCHEMA IF NOT EXISTS zhiban')
        self.db.execute('REVOKE ALL ON SCHEMA zhiban FROM PUBLIC')
        schema = Path(__file__).with_name('schema.sql').read_text(encoding='utf-8')
        for sql in schema.split(';'):
            if sql.strip() and not sql.strip().startswith('PRAGMA'):
                self.db.execute(sql)
        for table in ('users', 'sessions', 'affairs', 'plans', 'executions', 'tasks',
                      'messages', 'memories', 'knowledge', 'audit_logs'):
            self.db.execute('ALTER TABLE zhiban.' + table + ' ENABLE ROW LEVEL SECURITY')
            self.db.execute('REVOKE ALL ON TABLE zhiban.' + table + ' FROM PUBLIC')

    def commit(self):
        self.db.commit()

    def rollback(self):
        self.db.rollback()

    def close(self):
        if not self.closed:
            self.closed = True
            try:
                self.db.close()
            finally:
                _slots.release()

    def __enter__(self):
        return self

    def __exit__(self, kind, value, traceback):
        try:
            self.rollback() if kind else self.commit()
        finally:
            self.close()
