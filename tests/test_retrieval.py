from unittest import TestCase
from server.retrieval import passage
from tests.test_alpha import AlphaFixture


class PassageTests(TestCase):
    def test_late_relevant_text_and_source_offsets(self):
        content='与报名无关的背景介绍。'*160+'资格条件：仅限在校本科生参加创新竞赛，报名必须提交指导老师签字。'+'附录说明。'*100
        found=passage(content,'本科生报名需要指导老师签字吗？')
        self.assertIn('指导老师签字',found['excerpt'])
        self.assertGreater(found['start_char'],800)
        self.assertEqual(content[found['start_char']:found['end_char']],found['excerpt'])

    def test_short_empty_and_no_match_are_bounded(self):
        for content in ('','说明文本','x'*5000):
            found=passage(content,'不存在的资格要求')
            self.assertEqual(found['start_char'],0)
            self.assertLessEqual(len(found['excerpt']),800)


class RetrievalIntegration(AlphaFixture, TestCase):
    def test_knowledge_and_updated_notice_use_relevant_passages(self):
        uid=self.s.authenticate(self.token)['id']
        with self.s.transaction() as db:
            db.execute("UPDATE users SET role='admin' WHERE id=?",(uid,))
        body='背景信息。'*300+'竞赛报名需要指导老师签字，提交电子签章文件。'
        doc=self.call('POST','/api/admin/knowledge',{'title':'竞赛报名指南','content':body,'source_url':'https://example.edu/rules','valid_until':'2099-01-01'})
        self.call('PATCH','/api/admin/knowledge/'+doc['id'],{'status':'published'})
        result=self.call('POST','/api/affairs/'+self.affair['id']+'/ask',{'question':'报名要指导老师签字吗？'})
        source=next(s for s in result['sources'] if s['id']==doc['id'])
        self.assertIn('指导老师签字',source['excerpt'])
        self.assertEqual(body[source['start_char']:source['end_char']],source['excerpt'])
        self.assertEqual(result['confirmed_fields']['deadline'],self.data['deadline'])
        self.call('PATCH','/api/admin/knowledge/'+doc['id'],{'status':'disabled'})
        result=self.call('POST','/api/affairs/'+self.affair['id']+'/ask',{'question':'指导老师签字？'})
        self.assertEqual(len(result['sources']),1)
