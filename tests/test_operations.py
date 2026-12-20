import json
import os
from pathlib import Path
import sqlite3
import tempfile
from contextlib import closing
from unittest import TestCase
from unittest.mock import patch

from scripts.database_admin import copy_database
from scripts.check_production import inspect, public_https
from scripts.prepare_submission import prepare
from server.app import Service


class DatabaseOperations(TestCase):
    def test_live_wal_backup_and_restore_revoke_sessions_preserve_tasks(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            service = Service(tmp/'live.db', 'demo')
            token = service.login({})['token']
            affair = service.call('POST', '/api/affairs', {'title': '测试报名', 'source': '虚构通知',
                                  'deadline': '2099-01-01', 'materials': ['报名表'], 'reviewed': True}, token)
            p = service.call('POST', '/api/affairs/'+affair['id']+'/plans', token=token)
            service.call('POST', '/api/plans/'+p['id']+'/execute', {'digest': p['digest'], 'confirmed': True}, token)
            tasks = service.call('GET', '/api/tasks', token=token)
            service.call('PATCH', '/api/tasks/'+tasks[0]['id'], {'done': True}, token)
            # 持有源连接，确保在线备份处理WAL，而非只复制主文件。
            with service.connect() as live:
                self.assertEqual(live.execute('PRAGMA journal_mode').fetchone()[0], 'wal')
                result = copy_database(tmp/'live.db', tmp/'backup.db')
            restored = copy_database(tmp/'backup.db', tmp/'restored.db', restore=True)
            self.assertEqual(result['tasks'], len(tasks))
            self.assertTrue(restored['sessions_revoked'])
            with closing(sqlite3.connect(tmp/'restored.db')) as db:
                self.assertEqual(db.execute('SELECT count(*) FROM sessions').fetchone()[0], 0)
                self.assertEqual(db.execute('SELECT sum(done) FROM tasks').fetchone()[0], 1)
            self.assertEqual(len(service.call('GET', '/api/affairs', token=token)), 1)

    def test_invalid_backup_and_existing_target_never_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            service = Service(tmp/'live.db', 'demo')
            target = tmp/'existing.db'
            target.write_bytes(b'keep this file')
            with self.assertRaises(FileExistsError):
                copy_database(service.path, target)
            self.assertEqual(target.read_bytes(), b'keep this file')
            empty = tmp/'not-zhiban.db'
            with closing(sqlite3.connect(empty)):
                pass
            with self.assertRaises(ValueError):
                copy_database(empty, tmp/'invalid-output.db')
            self.assertFalse((tmp/'invalid-output.db').exists())


class ProductionReadiness(TestCase):
    def test_comment_cannot_enable_production_and_local_url_override_is_checked(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'miniprogram').mkdir()
            (root/'miniprogram/config.js').write_text('module.exports={baseUrl:"http://127.0.0.1:8787",demo:true}; // demo:false https://campus.school.edu.cn')
            (root/'miniprogram/project.config.json').write_text(json.dumps({'appid':'wx0123456789abcdef','libVersion':'3.18.1','setting':{'urlCheck':True}}))
            (root/'miniprogram/project.private.config.json').write_text(json.dumps({'libVersion':'3.19.0','setting':{'urlCheck':False}}))
            result = inspect({}, root)
            rows = {row['name']:row['status'] for row in result['checks']}
            for key in ('client_production','client_https','domain_check_enabled','library_consistency'):
                self.assertEqual(rows[key], 'missing')

    def test_missing_configuration_redacts_values_and_does_not_probe(self):
        with patch('scripts.check_production.build_opener') as network:
            result = inspect({'WX_SECRET': 'never-print-fixture-secret'})
        self.assertFalse(result['ready_for_next_validation'])
        self.assertNotIn('never-print-fixture-secret', json.dumps(result))
        network.assert_not_called()

    def test_matching_configuration_passes_only_configuration_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root/'miniprogram').mkdir()
            (root/'miniprogram/config.js').write_text('module.exports={baseUrl:"https://campus.school.edu.cn",demo:false};')
            (root/'miniprogram/project.config.json').write_text(json.dumps({'appid': 'wx0123456789abcdef'}))
            result = inspect({'WX_APPID': 'wx0123456789abcdef', 'WX_SECRET': 'fixture',
                              'ZHIBAN_MODE': 'production', 'ZHIBAN_DB': str(root/'persist/live.db')}, root)
            self.assertTrue(result['ready_for_next_validation'])
            self.assertIn('真实微信登录', result['not_verified'])

    def test_https_rejects_placeholders_and_credentials(self):
        for value in ('http://api.school.edu.cn', 'https://127.0.0.1', 'https://api.example.com',
                      'https://x.local', 'https://u:p@school.edu.cn', 'https://school.edu.cn?key=private',
                      'https://example.com', 'https://other.example.org', 'https://api.test', 'https://-bad.school.edu.cn',
                      'https://bad_name.school.edu.cn'):
            self.assertFalse(public_https(value), value)
        self.assertTrue(public_https('https://campus.school.edu.cn'))


class SubmissionPreparation(TestCase):
    def test_empty_draft_no_client_config_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)/'draft'
            result = prepare(output)
            self.assertEqual(result['status'], 'draft-not-submittable')
            self.assertIn('api_origin', result['missing_public_settings'])
            self.assertFalse((output/'client.config.js').exists())
            self.assertIn('WX_SECRET=\n', (output/'server.env.example').read_text(encoding='utf-8'))
            settings = output/'submission-settings.json'
            original = settings.read_bytes()
            with self.assertRaises(FileExistsError):
                prepare(output)
            self.assertEqual(settings.read_bytes(), original)

    def test_real_format_config_generates_only_draft_and_secrets_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            settings = tmp/'settings.json'
            settings.write_text(json.dumps({'api_origin':'https://campus.school.edu.cn','operator':'Fixture operator','support_email':'support@school.edu.cn'}))
            result = prepare(tmp/'configured', settings)
            self.assertEqual(result['status'], 'draft-not-submittable')
            client = (tmp/'configured/client.config.js').read_text()
            self.assertIn('"demo": false',client)
            self.assertIn('https://campus.school.edu.cn',client)
            for content in ({'WX_SECRET':'not-to-copy'}, {'api_origin':'http://127.0.0.1:8787'}, {'operator':'line\nWX_SECRET=x'}):
                settings.write_text(json.dumps(content))
                with self.assertRaises(ValueError):
                    prepare(tmp/'rejected', settings)
                self.assertFalse((tmp/'rejected').exists())
