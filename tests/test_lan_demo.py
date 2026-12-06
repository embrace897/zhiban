from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import tempfile
import threading
import json
from http.server import ThreadingHTTPServer
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from server.app import Service, ApiError, validate_host,make_handler


class LanDemoTests(TestCase):
    def test_http_gateway_requires_code_before_login(self):
        key='test-only-key-1234567890123456'
        with tempfile.TemporaryDirectory() as tmp:
            service=Service(Path(tmp)/'http.db','lan-demo',lan_key=key)
            http=ThreadingHTTPServer(('127.0.0.1',0),make_handler(service))
            worker=threading.Thread(target=http.serve_forever,daemon=True);worker.start()
            url='http://127.0.0.1:'+str(http.server_port)+'/api/login'
            try:
                with self.assertRaises(HTTPError) as e:urlopen(Request(url,data=b'{}'))
                self.assertEqual(e.exception.code,403);e.exception.close()
                with urlopen(Request(url,data=b'{}',headers={'X-Zhiban-Demo-Key':key})) as response:
                    result=json.load(response)['data']
                self.assertTrue(result['token']);self.assertEqual(result['mode'],'lan-demo')
            finally:
                http.shutdown();http.server_close();worker.join()

    def test_only_private_specific_host_is_allowed(self):
        for host in ('10.1.2.3','172.16.0.1','192.168.1.2'):
            validate_host('lan-demo',host)
        for host in ('0.0.0.0','8.8.8.8','127.0.0.1','localhost','::','172.32.0.1'):
            with self.assertRaises(ApiError):validate_host('lan-demo',host)
        with self.assertRaises(ApiError):validate_host('demo','192.168.1.2')

    def test_lan_access_code_expiry_and_account_isolation(self):
        key='test-only-key-1234567890123456'
        with tempfile.TemporaryDirectory() as tmp:
            s=Service(Path(tmp)/'lan.db','lan-demo',lan_key=key)
            self.assertEqual(s.call('GET','/health')['mode'],'lan-demo')
            for bad in ('','wrong'):
                with self.assertRaises(ApiError) as e:s.call('POST','/api/login',{},demo_key=bad)
                self.assertEqual(e.exception.code,403)
            first=s.call('POST','/api/login',{},demo_key=key)
            second=s.call('POST','/api/login',{},demo_key=key)
            self.assertNotEqual(s.authenticate(first['token'])['id'],s.authenticate(second['token'])['id'])
            with self.assertRaises(ApiError):s.call('GET','/api/affairs',token=first['token'])
            self.assertEqual(s.call('GET','/api/affairs',token=first['token'],demo_key=key),[])
            with patch('server.app.time.time',return_value=s.lan_expires+1):
                with self.assertRaises(ApiError) as e:s.call('GET','/api/affairs',token=first['token'],demo_key=key)
                self.assertEqual(e.exception.code,403)

    def test_lan_key_is_required_and_never_an_admin_shortcut(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ApiError):Service(Path(tmp)/'bad.db','lan-demo',lan_key='short')
            key='test-only-key-1234567890123456'
            with patch.dict('os.environ',{'ZHIBAN_DEMO_ADMIN':'1'}):
                s=Service(Path(tmp)/'ok.db','lan-demo',lan_key=key)
                result=s.call('POST','/api/login',{},demo_key=key)
                self.assertEqual(result['role'],'student')
