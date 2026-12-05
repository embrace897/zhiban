"""验证确认日期、并发编辑及通知变更的实际用户边界。"""
from datetime import datetime
from unittest import TestCase
from server.planning import build_actions, due_datetime
from server.calendar_export import export_tasks
from server.app import dump, digest
from tests.test_alpha import AlphaFixture


class SchedulingUnit(TestCase):
    def test_staged_order_and_short_deadline_warning(self):
        affair={'id':'a','deadline':'2026-12-10 18:00'}
        payload={'deadline':affair['deadline'],'kind':'initial','steps':['资格核对','材料自查','本人提交'],'materials':['报名表','作品']}
        actions,warnings=build_actions(affair,payload,[],current=datetime(2026,12,4,10))
        self.assertEqual([a['title'] for a in actions],['资格核对','准备材料：报名表','准备材料：作品','材料自查','本人提交'])
        self.assertEqual(len(set(a['due'] for a in actions)),5)
        self.assertLess(actions[-1]['due'],affair['deadline'])
        payload['deadline']='2026-12-04 10:05'
        _,warnings=build_actions(affair,payload,[],current=datetime(2026,12,4,10))
        self.assertTrue(any('不足24小时' in w for w in warnings))

    def test_date_only_deadline_and_expired_notice(self):
        self.assertEqual(due_datetime('2026-12-04'),datetime(2026,12,4,23,59))
        affair={'id':'a','deadline':'2026-12-03'}
        payload={'deadline':affair['deadline'],'kind':'initial','steps':['核对','准备','提交'],'materials':[]}
        actions,warnings=build_actions(affair,payload,[],current=datetime(2026,12,4,10))
        self.assertTrue(all(a['due']=='2026-12-03 23:59' for a in actions))
        self.assertTrue(any('已过' in w for w in warnings))
        self.assertTrue(any('23:59' in w for w in warnings))

    def test_calendar_utf8_folding_escaping_and_timezone(self):
        affair={'title':'竞赛,报名;核对\n通知','location':'学院'}
        tasks=[{'id':'one','title':'长中文材料'*30+'\nBEGIN:VTODO','due':'2026-12-20 18:00','done':False}]
        result=export_tasks(affair,tasks)
        self.assertIn('DUE:20261220T100000Z',result)
        self.assertIn('STATUS:NEEDS-ACTION',result)
        self.assertEqual(result.count('\r\nBEGIN:VTODO\r\n'),1)
        self.assertTrue(all(len(line.encode('utf-8'))<=75 for line in result.split('\r\n')))
        unfolded=result.replace('\r\n ','')
        self.assertIn('竞赛\\,报名\\;核对\\n通知',unfolded)


def test_edit_updates_digest_without_creating_tasks(self):
    p=self.plan()
    key=p['payload']['actions'][0]['key']
    updated=self.call('PATCH','/api/plans/'+p['id'],{'digest':p['digest'],'dates':{key:'2026-12-10 12:00'}})
    self.assertNotEqual(updated['digest'],p['digest'])
    self.assertEqual(self.call('GET','/api/tasks'),[])
    self.assert_api(409,'POST','/api/plans/'+p['id']+'/execute',{'confirmed':True,'digest':p['digest']})
    self.execute(updated)
    task=next(t for t in self.call('GET','/api/tasks') if t['step_key']==key)
    self.assertEqual(task['due'],'2026-12-10 12:00')
    self.assert_api(409,'PATCH','/api/plans/'+p['id'],{'digest':updated['digest'],'dates':{key:'2026-12-11 12:00'}})

def test_bad_dates_and_unknown_tasks_are_atomic(self):
    p=self.plan();key=p['payload']['actions'][0]['key']
    for dates in [{key:'2026-12-21 12:00'},{key:'not-a-date'},{'unknown':'2026-12-10 12:00'},
                  {key:'2026-12-10 12:00','unknown':'2026-12-10 12:00'}]:
        self.assert_api(400,'PATCH','/api/plans/'+p['id'],{'digest':p['digest'],'dates':dates})
        self.assertEqual(self.call('GET','/api/plans/'+p['id'])['digest'],p['digest'])
    self.assert_api(404,'PATCH','/api/plans/'+p['id'],{'digest':p['digest'],'dates':{key:'2026-12-10 12:00'}},self.other)

def test_task_change_invalidates_pending_plan_but_noop_is_safe(self):
    self.execute(self.plan())
    pending=self.plan();task=self.call('GET','/api/tasks')[0]
    self.call('PATCH','/api/tasks/'+task['id'],{'done':False})
    self.assertEqual(self.call('GET','/api/affairs/'+self.affair['id'])['revision'],pending['payload']['base_revision'])
    self.call('PATCH','/api/tasks/'+task['id'],{'done':True})
    self.assert_api(409,'POST','/api/plans/'+pending['id']+'/execute',{'confirmed':True,'digest':pending['digest']})
    self.assert_api(409,'PATCH','/api/plans/'+pending['id'],{'digest':pending['digest'],'dates':{task['step_key']:'2026-12-10 12:00'}})

def test_calendar_requires_ownership_and_real_tasks(self):
    path='/api/affairs/'+self.affair['id']+'/calendar'
    self.assert_api(400,'GET',path)
    self.execute(self.plan())
    result=self.call('GET',path)
    self.assertTrue(result['filename'].endswith('.ics'))
    self.assertEqual(result['content'].count('BEGIN:VTODO'),5)
    self.assert_api(404,'GET',path,token=self.other)

# 给独立TestCase绑定公共夹具和助手；测试方法显式登记。
class PlanEditTests(AlphaFixture, TestCase):
    test_edit_updates_digest_without_creating_tasks=test_edit_updates_digest_without_creating_tasks
    test_bad_dates_and_unknown_tasks_are_atomic=test_bad_dates_and_unknown_tasks_are_atomic
    test_task_change_invalidates_pending_plan_but_noop_is_safe=test_task_change_invalidates_pending_plan_but_noop_is_safe
    test_calendar_requires_ownership_and_real_tasks=test_calendar_requires_ownership_and_real_tasks

    def test_legacy_pending_plan_can_be_read_but_requires_regeneration(self):
        p=self.plan()
        old_payload=dict(p['payload'])
        old_payload.pop('actions')
        old_digest=digest(old_payload)
        with self.s.transaction() as db:
            db.execute('UPDATE plans SET payload=?,digest=? WHERE id=?',(dump(old_payload),old_digest,p['id']))
        visible=self.call('GET','/api/plans/'+p['id'])
        self.assertTrue(visible['stale'])
        self.assert_api(409,'POST','/api/plans/'+p['id']+'/execute',{'confirmed':True,'digest':old_digest})
        self.assertEqual(self.call('GET','/api/tasks'),[])
        self.execute(self.plan())

    def test_execution_history_stays_available_after_task_or_notice_changes(self):
        p=self.plan()
        result=self.execute(p)
        task=self.call('GET','/api/tasks')[0]
        self.call('PATCH','/api/tasks/'+task['id'],{'done':True})
        visible=self.call('GET','/api/plans/'+p['id'])
        self.assertFalse(visible['stale'])
        self.assertEqual(visible['result']['artifact'],result['artifact'])
        self.assertEqual(self.execute(p)['id'],result['id'])
