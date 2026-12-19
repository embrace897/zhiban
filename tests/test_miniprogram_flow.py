import os
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from server.app import Service,make_handler


class MiniProgramFlow(unittest.TestCase):
    def test_manual_file_sharing_and_offline_fixture(self):
        result=subprocess.run(['node','tests/miniprogram_file_sharing.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_phone_connection_diagnostics_without_login(self):
        result=subprocess.run(['node','tests/miniprogram_connection_diagnostics.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_privacy_phone_diagnostics_without_data_access(self):
        result=subprocess.run(['node','tests/miniprogram_privacy_diagnostics.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_production_privacy_authorization_before_requests(self):
        result=subprocess.run(['node','tests/miniprogram_privacy_login.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_account_data_export_and_deletion_controls(self):
        result=subprocess.run(['node','tests/miniprogram_account_data.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_release_review_validation_and_profile_operations(self):
        result=subprocess.run(['node','tests/miniprogram_release_client.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_messages_filter_read_and_refresh_races(self):
        result=subprocess.run(['node','tests/miniprogram_messages.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_detail_loading_and_completion_confirmation(self):
        result=subprocess.run(['node','tests/miniprogram_detail.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_affairs_search_filters_and_load_races(self):
        result=subprocess.run(['node','tests/miniprogram_affairs.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_user_facing_clipboard_filters_and_assistant_context(self):
        result=subprocess.run(['node','tests/miniprogram_ux.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_network_failures_and_malformed_responses(self):
        result=subprocess.run(['node','tests/miniprogram_network.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_capture_review_snapshot_and_duplicate_confirmation(self):
        result=subprocess.run(['node','tests/miniprogram_capture.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_guest_experience_client_state_and_stale_responses(self):
        result=subprocess.run(['node','tests/miniprogram_experience.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_rolling_demo_dates_and_change_samples(self):
        result=subprocess.run(['node','tests/miniprogram_demo.js'],cwd=Path(__file__).resolve().parents[1],capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_lan_connection_configuration(self):
        result=subprocess.run(['node','tests/miniprogram_connection.js'],cwd=Path(__file__).resolve().parents[1],
                              capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_mini_program_dates_and_explicit_file_export(self):
        result=subprocess.run(['node','tests/miniprogram_helpers.js'],cwd=Path(__file__).resolve().parents[1],
                              capture_output=True,text=True,encoding='utf-8',timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)

    def test_native_page_js_with_real_http_database(self):
        with tempfile.TemporaryDirectory() as directory:
            service=Service(Path(directory)/'test.db','demo')
            http=ThreadingHTTPServer(('127.0.0.1',0),make_handler(service))
            worker=threading.Thread(target=http.serve_forever,daemon=True)
            worker.start()
            try:
                env=dict(os.environ,TEST_BASE_URL='http://127.0.0.1:'+str(http.server_port))
                result=subprocess.run(['node','tests/miniprogram_flow.js'],cwd=Path(__file__).resolve().parents[1],
                                      env=env,capture_output=True,text=True,encoding='utf-8',timeout=30)
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)
            finally:
                http.shutdown();http.server_close();worker.join()
