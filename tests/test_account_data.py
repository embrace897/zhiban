import json
import sqlite3
from unittest import TestCase

from test_alpha import AlphaFixture
from server.app import sha256


class AccountData(AlphaFixture, TestCase):
    def test_export_only_owns_records_and_never_includes_sessions(self):
        self.execute(self.plan())
        self.call('POST', '/api/memories', {'content': '本人偏好', 'confirmed': True})
        self.call('POST', '/api/affairs', dict(self.data, title='OTHER_PRIVATE_MARKER'), token=self.other)
        artifact = self.call('GET', '/api/account/export')
        content = artifact['content']
        self.assertNotIn('OTHER_PRIVATE_MARKER', content)
        self.assertNotIn(self.token, content)
        self.assertNotIn('token_hash', content)
        records = json.loads(content)['records']
        self.assertEqual(len(records['affairs']), 1)
        self.assertTrue(records['tasks'])
        self.assertEqual(records['memories'][0]['content'], '本人偏好')
        self.assertNotIn('sessions', records)
        self.assertNotIn('user_id', records['affairs'][0])

    def test_confirmation_required_and_delete_revokes_all_sessions(self):
        self.execute(self.plan())
        self.call('POST', '/api/memories', {'content': '本人偏好', 'confirmed': True})
        other_affair = self.call('POST', '/api/affairs', self.data, token=self.other)
        uid = self.s.authenticate(self.token)['id']
        second = 'second-session-fixture'
        with self.s.transaction() as db:
            db.execute('INSERT INTO sessions VALUES(?,?,?)', (sha256(second.encode()).hexdigest(), uid, 4102444800))
        for body in ({}, {'confirmed': True}, {'confirmed': True, 'confirmation': 'wrong'}):
            self.assert_api(400, 'DELETE', '/api/account', body)
        self.assertEqual(len(self.call('GET', '/api/affairs')), 1)
        result = self.call('DELETE', '/api/account', {'confirmed': True, 'confirmation': 'DELETE_MY_ACCOUNT'})
        self.assertTrue(result['account_deleted'])
        for token in (self.token, second):
            self.assert_api(401, 'GET', '/api/account/export', token=token)
            self.assert_api(401, 'POST', '/api/affairs', self.data, token=token)
        with self.s.connect() as db:
            for table in ('sessions','affairs','plans','executions','tasks','messages','memories','audit_logs'):
                self.assertEqual(db.execute(f'SELECT count(*) FROM {table} WHERE user_id=?', (uid,)).fetchone()[0], 0)
            self.assertIsNone(db.execute('SELECT * FROM users WHERE id=?', (uid,)).fetchone())
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(self.call('GET', '/api/affairs', token=self.other)[0]['id'], other_affair['id'])

    def test_delete_failure_rolls_back_every_record_and_session(self):
        self.execute(self.plan())
        with self.s.transaction() as db:
            db.execute("CREATE TRIGGER prevent_test_delete BEFORE DELETE ON affairs BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
        with self.assertRaises(sqlite3.IntegrityError):
            self.call('DELETE', '/api/account', {'confirmed': True, 'confirmation': 'DELETE_MY_ACCOUNT'})
        self.assertEqual(len(self.call('GET', '/api/affairs')), 1)
        self.assertTrue(self.call('GET', '/api/tasks'))
        self.assertTrue(json.loads(self.call('GET', '/api/account/export')['content'])['records']['executions'])
