import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts import start_local_demo
from server.app import VERSION, ApiError


class LocalDemoStartup(unittest.TestCase):
    def test_defaults_saved_port_and_invalid_public_target(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(start_local_demo, 'ROOT', Path(tmp)):
            port, key, db = start_local_demo.configuration()
            self.assertEqual((port, key, db.name), (8787, '', 'zhiban-local.db'))
            config = Path(tmp)/'server/data/lan-connection.json'
            value = {'baseUrl': 'http://192.168.1.2:8788', 'key': 'fixture-only-key-12345678901234'}
            config.write_text(json.dumps(value))
            port, key, db = start_local_demo.configuration(True)
            self.assertEqual(port, 8788)
            self.assertEqual(db.name, 'wechat-validation-lan.db')
            value['baseUrl'] = 'http://8.8.8.8:8788'
            config.write_text(json.dumps(value))
            with self.assertRaises(ApiError):
                start_local_demo.configuration(True)

    def test_health_checks_real_envelope_version_and_malformed_responses(self):
        for value, expected in [({'data': {'status': 'ok', 'version': VERSION}}, True),
                                ({'data': {'status': 'ok', 'version': 'wrong'}}, False),
                                ({'data': None}, False), ([], False), ({}, False)]:
            response = io.BytesIO(json.dumps(value).encode())
            response.status = 200
            with patch.object(start_local_demo, 'urlopen', side_effect=[response, HTTPError('http://127.0.0.1/api/me', 401, 'login required', {}, None)]):
                self.assertEqual(start_local_demo.healthy(8788, ''), expected)
        for code in (403, 500):
            response = io.BytesIO(json.dumps({'data': {'status': 'ok', 'version': VERSION}}).encode())
            response.status = 200
            with patch.object(start_local_demo, 'urlopen', side_effect=[response, HTTPError('http://127.0.0.1/api/me', code, 'fixture', {}, None)]):
                self.assertFalse(start_local_demo.healthy(8788, ''))
