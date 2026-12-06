import concurrent.futures
import json
import tempfile
import threading
import unittest
import os
from unittest.mock import patch
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from server.app import Service, ApiError, make_handler, sha256, time


class AlphaFixture:
    def setUp(self):
        self.env=patch.dict(os.environ,{'LLM_API_KEY':'','LLM_BASE_URL':'','LLM_MODEL':'','ZHIBAN_DEMO_ADMIN':''})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.tmp = tempfile.TemporaryDirectory()
        self.s = Service(Path(self.tmp.name)/'test.db', 'demo')
        self.token = self.s.login({})['token']
        self.other = self.s.login({})['token']
        self.data = {'title':'创新竞赛报名','source':'创新竞赛报名\n截止时间：2026-12-20 18:00\n材料：报名表、作品说明',
                     'deadline':'2026-12-20 18:00','materials':['报名表','作品说明'],'location':'学院平台','reviewed':True}
        self.affair = self.call('POST','/api/affairs',self.data)

    def tearDown(self):
        self.tmp.cleanup()

    def call(self, method, path, data=None, token=None):
        return self.s.call(method,path,data,self.token if token is None else token)

    def plan(self):
        return self.call('POST',f"/api/affairs/{self.affair['id']}/plans")

    def execute(self, p):
        return self.call('POST',f"/api/plans/{p['id']}/execute",{'confirmed':True,'digest':p['digest']})

    def assert_api(self, status, method, path, data=None, token=None):
        with self.assertRaises(ApiError) as ctx:
            self.call(method,path,data,token)
        self.assertEqual(ctx.exception.code,status)


class AlphaTests(AlphaFixture, unittest.TestCase):
    def test_parse_requires_human_review(self):
        parsed = self.call('POST','/api/parse',{'source':self.data['source']})
        self.assertEqual(parsed['deadline'],self.data['deadline'])
        self.assertEqual(parsed['materials'],['报名表','作品说明'])
        self.assert_api(400,'POST','/api/affairs',dict(self.data,reviewed=False))
        self.assert_api(400,'POST','/api/affairs',dict(self.data,deadline='2026-02-31'))
        self.assert_api(400,'POST','/api/affairs',dict(self.data,materials='a'))

    def test_ownership_and_roles(self):
        self.assert_api(404,'GET','/api/affairs/'+self.affair['id'],token=self.other)
        p=self.plan()
        self.assert_api(404,'GET','/api/plans/'+p['id'],token=self.other)
        self.assert_api(403,'GET','/api/admin/audit')
        self.assert_api(401,'GET','/api/affairs',token='wrong')

    def test_confirmation_and_idempotent_concurrent_execution(self):
        p=self.plan()
        endpoint='/api/plans/'+p['id']+'/execute'
        self.assert_api(400,'POST',endpoint,{'digest':p['digest']})
        self.assert_api(409,'POST',endpoint,{'confirmed':True,'digest':'bad'})
        self.assertEqual(self.call('GET','/api/tasks'),[])
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            results=list(pool.map(lambda _:self.execute(p),range(6)))
        self.assertEqual(len({r['id'] for r in results}),1)
        self.assertEqual(sum(not r['replayed'] for r in results),1)
        self.assertEqual(len(self.call('GET','/api/tasks')),5)
        self.assertEqual(len(self.call('GET','/api/messages')),1)
        self.assertIn('待本人填写',results[0]['artifact']['content'])

    def test_change_is_preview_then_atomic_and_stale_rejected(self):
        initial=self.plan()
        stale=self.plan()
        self.execute(initial)
        self.assert_api(409,'POST','/api/plans/'+stale['id']+'/execute',{'confirmed':True,'digest':stale['digest']})
        task=self.call('GET','/api/tasks')[0]
        self.call('PATCH','/api/tasks/'+task['id'],{'done':True})
        change=self.call('POST','/api/affairs/'+self.affair['id']+'/changes',
                         {'source':'补充通知：改为21日，增加承诺书','deadline':'2026-12-21 18:00','location':'新平台',
                          'materials':['报名表','作品说明','承诺书'],'reviewed':True})
        detail=self.call('GET','/api/affairs/'+self.affair['id'])
        self.assertEqual(detail['deadline'],self.data['deadline'])
        self.assertEqual(len(change['payload']['affected_tasks']),5)
        self.execute(change)
        detail=self.call('GET','/api/affairs/'+self.affair['id'])
        self.assertEqual(detail['deadline'],'2026-12-21 18:00')
        self.assertEqual(len(detail['tasks']),6)
        self.assertTrue(next(t for t in detail['tasks'] if t['id']==task['id'])['done'])
        expected={a['title']:a['due'] for a in change['payload']['actions']}
        self.assertTrue(all(t['due']==expected[t['title']] for t in detail['tasks']))
        self.assertEqual(next(t for t in detail['tasks'] if t['id']==task['id'])['due'],task['due'])

    def test_memory_consent_delete_and_user_isolation(self):
        self.assert_api(400,'POST','/api/memories',{'content':'先材料后说明'})
        m=self.call('POST','/api/memories',{'content':'先材料后说明','confirmed':True})
        ask='/api/affairs/'+self.affair['id']+'/ask'
        r=self.call('POST',ask,{'question':'报名材料如何准备？'})
        self.assertIn('先材料后说明',r['memories_used'])
        self.assertEqual(self.call('GET','/api/memories',token=self.other),[])
        self.call('DELETE','/api/memories/'+m['id'])
        self.assertEqual(self.call('POST',ask,{'question':'报名？'})['memories_used'],[])

    def test_knowledge_filters_and_admin_audit(self):
        uid=self.s.authenticate(self.token)['id']
        with self.s.transaction() as db:
            db.execute("UPDATE users SET role='admin' WHERE id=?",(uid,))
        for status,valid in [('published','2099-01-01'),('draft','2099-01-01'),('published','2020-01-01'),('disabled','2099-01-01')]:
            d=self.call('POST','/api/admin/knowledge',{'title':'竞赛报名指南','content':'竞赛报名须核对资格，准备报名表。',
                                                   'source_url':'https://example.edu/notice','valid_until':valid})
            self.call('PATCH','/api/admin/knowledge/'+d['id'],{'status':status})
        r=self.call('POST','/api/affairs/'+self.affair['id']+'/ask',{'question':'竞赛报名的材料？'})
        self.assertEqual(len(r['sources']),2)
        logs=self.call('GET','/api/admin/audit')
        self.assertTrue(logs)
        self.assertNotIn('content',logs[0])

    def test_complete_prevents_new_plans(self):
        self.execute(self.plan())
        endpoint='/api/affairs/'+self.affair['id']+'/complete'
        self.assert_api(409,'POST',endpoint,{'confirmed':True})
        for t in self.call('GET','/api/tasks'):
            self.call('PATCH','/api/tasks/'+t['id'],{'done':True})
        self.call('POST',endpoint,{'confirmed':True})
        self.assert_api(409,'POST','/api/affairs/'+self.affair['id']+'/plans')
        self.assert_api(409,'PATCH','/api/tasks/'+t['id'],{'done':False})

    def test_persistence_and_expired_session(self):
        again=Service(self.s.path,'demo')
        self.assertEqual(len(again.call('GET','/api/affairs',token=self.token)),1)
        with self.s.transaction() as db:
            db.execute('UPDATE sessions SET expires=? WHERE token_hash=?',(int(time.time())-1,sha256(self.token.encode()).hexdigest()))
        self.assert_api(401,'GET','/api/affairs')

    def test_http_contract_and_errors(self):
        http=ThreadingHTTPServer(('127.0.0.1',0),make_handler(self.s))
        worker=threading.Thread(target=http.serve_forever,daemon=True)
        worker.start()
        base='http://127.0.0.1:'+str(http.server_port)
        try:
            with urlopen(base+'/health') as r:
                self.assertEqual(json.load(r)['data']['status'],'ok')
                self.assertEqual(r.headers['Cache-Control'],'no-store')
            req=Request(base+'/api/affairs',headers={'Authorization':'Bearer '+self.token})
            with urlopen(req) as r:
                self.assertEqual(len(json.load(r)['data']),1)
            for route,body,expected in [('/api/login',b'{',400),('/api/login',b'[]',400),('/api/affairs',None,401)]:
                with self.assertRaises(HTTPError) as e:
                    urlopen(Request(base+route,data=body))
                self.assertEqual(e.exception.code,expected)
                e.exception.close()
        finally:
            http.shutdown()
            http.server_close()
            worker.join()


if __name__=='__main__':
    unittest.main()
