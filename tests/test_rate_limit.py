import os
from pathlib import Path
import tempfile
from unittest import TestCase
from unittest.mock import patch
from server.app import Service, ApiError
from server.rate_limit import RateLimiter


class RateLimitTests(TestCase):
    def test_window_expiry_capacity_and_independent_keys(self):
        now = [100]
        limiter = RateLimiter(capacity=2, clock=lambda: now[0])
        self.assertTrue(limiter.allow('a', 1))
        self.assertFalse(limiter.allow('a', 1))
        self.assertTrue(limiter.allow('b', 1))
        self.assertFalse(limiter.allow('c', 1))
        now[0] += 60
        self.assertTrue(limiter.allow('c', 1))
        self.assertEqual(len(limiter.buckets), 1)

    def test_production_question_rate_limit_keeps_normal_reads_available(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {'LLM_API_KEY': ''}):
            service = Service(Path(tmp)/'rate.db', 'demo')
            token = service.login({})['token']
            affair = service.call('POST', '/api/affairs', {'title': '竞赛报名', 'source': '虚构通知',
                                  'deadline': '2099-01-01', 'reviewed': True}, token)
            service.mode = 'production'
            # 断言限流本身，不重复启动外部进程。
            with patch('server.app.answer', return_value={'mode': 'rules'}) as answer:
                for _ in range(6):
                    service.call('POST', '/api/affairs/'+affair['id']+'/ask', {'question': '材料'}, token)
                with self.assertRaises(ApiError) as exc:
                    service.call('POST', '/api/affairs/'+affair['id']+'/ask', {'question': '材料'}, token)
                self.assertEqual(exc.exception.code, 429)
                self.assertEqual(answer.call_count, 6)
            self.assertEqual(len(service.call('GET', '/api/affairs', token=token)), 1)
