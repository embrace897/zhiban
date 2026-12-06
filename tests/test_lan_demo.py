from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
import tempfile
import threading
import json
import time
from datetime import datetime,timezone
from http.server import ThreadingHTTPServer
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from server.app import Service, ApiError, validate_host,make_handler,lan_expiry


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
                req=Request(url.rsplit('/',1)[0]+'/me',headers={'X-Zhiban-Demo-Key':key,'Authorization':'Bearer '+result['token']})
                with urlopen(req) as response:
                    expires=json.load(response)['data']['demo_expires_at']
                self.assertAlmostEqual(datetime.fromisoformat(expires).timestamp(),service.lan_expires,delta=1)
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
        current=time.time()
        self.assertEqual(lan_expiry(current=1000),8200)
        target=int(current)+3600
        fixed=datetime.fromtimestamp(target,timezone.utc).isoformat()
        self.assertEqual(lan_expiry(fixed,current=current),target)
        self.assertEqual(lan_expiry(fixed,current=current+60),target)
        for invalid in ('invalid','2026-12-07T12:00:00',datetime.fromtimestamp(current-1,timezone.utc).isoformat(),
                        datetime.fromtimestamp(current+86401,timezone.utc).isoformat()):
            with self.assertRaises(ApiError):lan_expiry(invalid,current=current)
        with tempfile.TemporaryDirectory() as tmp:
            with patch.dict('os.environ',{'ZHIBAN_LAN_EXPIRES_AT':fixed}):
                configured=Service(Path(tmp)/'fixed.db','lan-demo',lan_key=key)
                self.assertEqual(configured.lan_expires,target)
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
