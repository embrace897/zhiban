"""Real PostgreSQL integration requires ZHIBAN_TEST_POSTGRES_URL in a disposable DB.

No production credentials or current Aliyun server are used. Default regression
still tests the fail-closed CloudBase startup without an optional dependency.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

from server.app import Service, ApiError


class CloudBaseClient(unittest.TestCase):
    def test_cloudbase_transport(self):
        result = subprocess.run(['node', 'tests/miniprogram_cloudbase.js'],
                                cwd=Path(__file__).resolve().parents[1],
                                capture_output=True, text=True, encoding='utf-8', timeout=20)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_cloudbase_rejects_ephemeral_sqlite(self):
        with patch.dict(os.environ, {'ZHIBAN_CLOUDBASE': '1', 'ZHIBAN_DATABASE_URL': '',
                                     'ZHIBAN_ALLOW_EPHEMERAL_DEMO': ''}):
            with self.assertRaises(ApiError):
                Service()

    def test_cloudbase_allows_ephemeral_sqlite_only_when_explicitly_opted_in(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / 'ephemeral.db'
            with patch.dict(os.environ, {'ZHIBAN_CLOUDBASE': '1', 'ZHIBAN_DATABASE_URL': '',
                                         'ZHIBAN_ALLOW_EPHEMERAL_DEMO': '1'}):
                svc = Service(path=db_path, mode='demo')
                self.assertFalse(svc.postgres)
                tok = svc.login({})['token']
                self.assertEqual(svc.call('GET', '/api/affairs', token=tok), [])


@unittest.skipUnless(os.getenv('ZHIBAN_TEST_POSTGRES_URL'), 'requires disposable local PostgreSQL')
class PostgresPersistence(unittest.TestCase):
    def test_restart_isolation_execute_rollback_logout_and_delete(self):
        with patch.dict(os.environ, {'ZHIBAN_DATABASE_URL': os.environ.get('ZHIBAN_TEST_POSTGRES_URL',''),
                                     'ZHIBAN_CLOUDBASE': '1'}):
            service = Service(mode='demo')
            a, b = service.login({})['token'], service.login({})['token']
            affair = service.call('POST', '/api/affairs', {
                'title':'虚构云托管验收', 'source':'虚构通知', 'deadline':'2099-01-01',
                'location':'虚构平台', 'materials':['报名表'], 'reviewed':True}, a)
            service.call('POST','/api/memories',{'content':'虚构：先看材料清单'},a)
            plan = service.call('POST','/api/affairs/'+affair['id']+'/plans',token=a)
            def execute(_):
                return service.call('POST','/api/plans/'+plan['id']+'/execute',
                                    {'digest':plan['digest'],'confirmed':True},a)
            with ThreadPoolExecutor(max_workers=2) as workers:
                outcomes = list(workers.map(execute, range(2)))
            self.assertEqual(outcomes[0],outcomes[1])
            tasks=service.call('GET','/api/tasks',token=a)
            service.call('PATCH','/api/tasks/'+tasks[0]['id'],{'done':True},a)
            restarted=Service(mode='demo')
            self.assertTrue(restarted.call('GET','/api/tasks',token=a)[0]['done'])
            self.assertEqual(restarted.call('GET','/api/affairs',token=b),[])
            with self.assertRaises(ApiError):
                restarted.call('GET','/api/affairs/'+affair['id'],token=b)
            exported=json.loads(restarted.call('GET','/api/account/export',token=a)['content'])
            self.assertEqual(len(exported['records']['memories']),1)
            self.assertEqual(len(exported['records']['executions']),1)
            with self.assertRaises(ValueError):
                with restarted.transaction() as db:
                    db.execute('UPDATE affairs SET title=? WHERE id=?',('should-rollback',affair['id']))
                    raise ValueError('fixture rollback')
            self.assertEqual(restarted.call('GET','/api/affairs',token=a)[0]['title'],'虚构云托管验收')
            # PostgreSQL retrieval uses the same DB, without the SQLite-only MCP process.
            answer=restarted.call('POST','/api/affairs/'+affair['id']+'/ask',{'question':'材料清单'},a)
            self.assertEqual(answer['mode'],'rules')
            restarted.call('DELETE','/api/account',{'confirmed':True,'confirmation':'DELETE_MY_ACCOUNT'},a)
            with self.assertRaises(ApiError):
                Service(mode='demo').call('GET','/api/memories',token=a)
            self.assertEqual(restarted.call('GET','/api/affairs',token=b),[])
            restarted.call('POST','/api/logout',token=b)
            with self.assertRaises(ApiError):
                Service(mode='demo').call('GET','/api/me',token=b)


if __name__ == '__main__':
    unittest.main()
