import json
from unittest import TestCase
from unittest.mock import patch
from server.mcp_client import knowledge_search
from server.mcp_knowledge import dispatch
from tests.test_alpha import AlphaFixture


class CampusMCP(AlphaFixture, TestCase):
    def publish(self, status='published', valid='2099-01-01'):
        with self.s.transaction() as db:
            uid = self.s.authenticate(self.token)['id']
            db.execute('UPDATE users SET role=\'admin\' WHERE id=?', (uid,))
        doc = self.call('POST', '/api/admin/knowledge', {'title': '竞赛报名流程', 'content': '竞赛报名材料应准备指导老师签字。',
                        'source_url': 'https://school.edu.cn/notice', 'valid_until': valid})
        self.call('PATCH', '/api/admin/knowledge/'+doc['id'], {'status': status})
        return doc['id']

    def test_actual_stdio_initialize_discover_and_call_filter_sources(self):
        expected = self.publish()
        self.publish('draft')
        self.publish('disabled')
        self.publish(valid='2020-01-01')
        result = knowledge_search(self.s.path, '竞赛报名材料')
        self.assertEqual([s['id'] for s in result], [expected])
        self.assertIn('指导老师', result[0]['excerpt'])
        self.assertNotIn('user_id', result[0])

    def test_unregistered_tools_and_calls_before_initialization_rejected(self):
        with self.s.connect() as db:
            for method, params, ready in [('tools/call', {'name': 'shell', 'arguments': {'cmd': 'ls'}}, True),
                                          ('tools/list', {}, False),
                                          ('tools/call', {'name': 'campus_knowledge_search', 'arguments': {'query': '材料', 'sql': 'select 1'}}, True)]:
                with self.assertRaises(ValueError):
                    dispatch(db, {'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}, ready)

    def test_relevant_memories_scoped_and_tool_failure_falls_back(self):
        self.publish()
        self.call('POST', '/api/memories', {'content': '材料优先准备', 'confirmed': True})
        self.call('POST', '/api/memories', {'content': '食堂喜欢清淡口味', 'confirmed': True})
        self.call('POST', '/api/memories', {'content': '材料属于其他账号', 'confirmed': True}, self.other)
        with patch('server.agent_service.knowledge_search', side_effect=TimeoutError):
            result = self.call('POST', '/api/affairs/'+self.affair['id']+'/ask', {'question': '材料需要签字吗'})
        self.assertEqual(result['memories_used'], ['材料优先准备'])
        self.assertEqual(len(result['sources']), 2)
        self.assertEqual(result['tool_trace'][1]['status'], 'fallback')
        self.assertIn('回退', result['warning'])
        self.assertEqual(self.call('GET', '/api/tasks'), [])

    def test_normal_answer_records_real_mcp_trace_without_automatic_writes(self):
        result = self.call('POST', '/api/affairs/'+self.affair['id']+'/ask', {'question': '材料？'})
        self.assertEqual(result['tool_trace'][1]['status'], 'completed')
        self.assertIn('MCP', result['tool_trace'][1]['detail'])
        self.assertEqual(self.call('GET', '/api/tasks'), [])
