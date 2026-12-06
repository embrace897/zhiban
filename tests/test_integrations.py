from io import BytesIO
import json
import os
import tempfile
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading
from server.app import Service, ApiError


class ExternalAdapters(TestCase):
    def test_model_adapter_over_actual_local_http(self):
        seen = []
        class ModelFixture(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass
            def do_POST(self):
                seen.append((self.path, json.loads(self.rfile.read(int(self.headers['Content-Length'])))))
                raw = json.dumps({'choices': [{'message': {'role': 'assistant', 'content': '请核对报名表。[你已核对的通知]'}}]}).encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
        http = ThreadingHTTPServer(('127.0.0.1', 0), ModelFixture)
        worker = threading.Thread(target=http.serve_forever, daemon=True)
        worker.start()
        try:
            with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
                'LLM_BASE_URL': 'http://127.0.0.1:'+str(http.server_port)+'/v1',
                'LLM_API_KEY': 'fixture-only', 'LLM_MODEL': 'fixture', 'AGENT_OFFLINE': '0'}):
                service = Service(Path(tmp)/'test.db', 'demo')
                token = service.login({})['token']
                a = service.call('POST', '/api/affairs', {'title': '竞赛报名', 'source': '虚构通知',
                                 'deadline': '2099-01-01', 'materials': ['报名表'], 'reviewed': True}, token)
                result = service.call('POST', '/api/affairs/'+a['id']+'/ask', {'question': '材料？'}, token)
                self.assertEqual(result['mode'], 'llm')
                self.assertEqual(seen[0][0], '/v1/chat/completions')
                self.assertIn('报名表', seen[0][1]['messages'][1]['content'])
                self.assertEqual(service.call('GET', '/api/tasks', token=token), [])
        finally:
            http.shutdown()
            http.server_close()
            worker.join()

    def test_wechat_exchange_contract_without_real_credentials(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{'WX_APPID':'fixture-app','WX_SECRET':'fixture-secret','ZHIBAN_ADMIN_OPENIDS':'fixture-openid'}):
            service=Service(Path(tmp)/'test.db','production')
            payload=BytesIO(json.dumps({'openid':'fixture-openid','session_key':'must-not-leak'}).encode())
            with patch('server.app.urlopen',return_value=payload) as upstream:
                result=service.login({'code':'temporary-code'})
            self.assertEqual(result['role'],'admin')
            self.assertEqual(service.authenticate(result['token'])['id'],'fixture-openid')
            self.assertNotIn('session_key',result)
            self.assertIn('js_code=temporary-code',upstream.call_args.args[0])

    def test_wechat_error_does_not_issue_session(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{'WX_APPID':'fixture-app','WX_SECRET':'fixture-secret'}):
            service=Service(Path(tmp)/'test.db','production')
            with patch('server.app.urlopen',side_effect=TimeoutError()):
                with self.assertRaises(ApiError) as ctx:service.login({'code':'bad'})
            self.assertEqual(ctx.exception.code,503)
            with service.connect() as db:
                self.assertEqual(db.execute('SELECT count(*) FROM sessions').fetchone()[0],0)

    def test_reused_model_client_answer_and_failure_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            service=Service(Path(tmp)/'test.db','demo')
            token=service.login({})['token']
            affair=service.call('POST','/api/affairs',{'title':'竞赛报名','source':'报名材料：报名表','deadline':'2026-12-20',
                                'location':'学院平台','materials':['报名表'],'reviewed':True},token)
            endpoint='/api/affairs/'+affair['id']+'/ask'
            # 先触发可选路径导入，再对实际复用客户端桩替换；没有真实联网模型效果声明。
            import sys
            sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'3124004444'))
            with patch.dict(os.environ,{'LLM_BASE_URL':'https://fixture.invalid/v1','LLM_API_KEY':'fixture-only','LLM_MODEL':'fixture'}):
                with patch('agent.llm.client.OpenAICompatClient.chat',return_value={'content':'请准备报名表。[你已核对的通知]'}) as client:
                    result=service.call('POST',endpoint,{'question':'材料？'},token)
                    self.assertEqual(result['mode'],'llm')
                    self.assertIn('报名表',client.call_args.args[0][1]['content'])
                with patch('agent.llm.client.OpenAICompatClient.chat',side_effect=TimeoutError()):
                    result=service.call('POST',endpoint,{'question':'材料？'},token)
                    self.assertEqual(result['mode'],'rules')
                    self.assertIn('回退',result['warning'])
