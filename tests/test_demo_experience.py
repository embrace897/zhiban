import os
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from server.app import Service, ApiError
from tests.test_alpha import AlphaFixture


class GuestExperience(AlphaFixture, TestCase):
    def guest(self):
        return self.call('POST', '/api/demo/experience', {'confirmed': True})

    def test_confirmation_required_and_production_entry_disabled(self):
        self.assert_api(400, 'POST', '/api/demo/experience', {})
        self.s.mode = 'production'
        self.assert_api(404, 'POST', '/api/demo/experience', {'confirmed': True})
        with self.assertRaises(ApiError):
            self.s.login({}, guest=True)

    def test_two_guests_are_independent_students_without_owner_records(self):
        with patch.dict(os.environ, {'ZHIBAN_DEMO_ADMIN': '1'}):
            one, two = self.guest(), self.guest()
        self.assertNotEqual(one['token'], two['token'])
        self.assertEqual(one['role'], 'student')
        self.assertEqual(two['role'], 'student')
        for guest in (one, two):
            self.assertEqual(self.call('GET', '/api/affairs', token=guest['token']), [])
            self.assert_api(404, 'GET', '/api/affairs/'+self.affair['id'], token=guest['token'])
            self.assert_api(403, 'GET', '/api/admin/knowledge', token=guest['token'])
        record = self.call('POST', '/api/affairs', self.data, token=one['token'])
        self.assert_api(404, 'GET', '/api/affairs/'+record['id'], token=two['token'])
        self.assertEqual(len(self.call('GET', '/api/affairs')), 1)

    def test_guest_session_expires_within_two_hours_and_lan_window(self):
        guest = self.guest()
        self.assertEqual(guest['expires_in'], 7200)
        with patch('server.app.time.time', return_value=time.time()+7201):
            with self.assertRaises(ApiError):
                self.s.authenticate(guest['token'])
            self.assertTrue(self.s.authenticate(self.token))
        with tempfile.TemporaryDirectory() as tmp:
            until = datetime.fromtimestamp(time.time()+90, timezone.utc).isoformat()
            key = 'fixture-lan-code-1234567890123456'
            with patch.dict(os.environ, {'ZHIBAN_LAN_EXPIRES_AT': until}):
                lan = Service(Path(tmp)/'lan.db', 'lan-demo', lan_key=key)
            owner = lan.call('POST', '/api/login', {}, demo_key=key)
            result = lan.call('POST', '/api/demo/experience', {'confirmed': True}, owner['token'], demo_key=key)
            self.assertGreater(result['expires_in'], 0)
            self.assertLessEqual(result['expires_in'], 90)
            with self.assertRaises(ApiError):
                lan.call('POST', '/api/demo/experience', {'confirmed': True}, owner['token'])

    def test_guest_logout_keeps_main_session_and_data(self):
        guest = self.guest()
        self.call('POST', '/api/logout', token=guest['token'])
        self.assert_api(401, 'GET', '/api/affairs', token=guest['token'])
        self.assertEqual(self.call('GET', '/api/affairs')[0]['id'], self.affair['id'])
