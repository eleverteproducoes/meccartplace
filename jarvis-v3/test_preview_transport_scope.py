"""P10A.1 canonical scoped request in the actual local transport. No sockets."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import preview_transport as p

APPROVED='aaaaaaaa-1111-4111-8111-111111111111'
OTHER='bbbbbbbb-2222-4222-8222-222222222222'


class ScopedWireTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dry,_=p.b._verified_modules()
        cls.now=cls.dry.FIXTURE_NOW

    def peer(self, ident=APPROVED):
        envelope=self.dry.make_fixture('J02',now_ms=self.now,id=ident,claim_token=p.CLAIM_ID)
        envelope['task']['payload']={'schema':p.SCHEMA,'case':'J02'}
        return p.FakePeer(envelope,self.dry)

    def session(self):
        return p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)

    def test_canonical_scoped_target_never_plain_next(self):
        wire=p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT,expected_id=APPROVED)
        self.assertEqual(wire.expected_task_id,APPROVED)
        self.assertEqual(wire.path,p.NEXT)
        self.assertEqual(wire.target,p.NEXT+'?expected_task_id='+APPROVED)
        self.assertEqual(wire.headers()['Authorization'],'Bearer '+p._FAKE_TOKEN)
        self.assertNotIn(p._FAKE_TOKEN,repr(wire))
        # Historical fixture helper still defaults to synthetic TASK_ID, never
        # an unscoped request. Operational input must use explicit approved ID.
        old=p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT)
        self.assertEqual(old.target,p.NEXT+'?expected_task_id='+p.TASK_ID)

    def test_explicit_missing_injection_or_noncanonical_id_denied(self):
        for value in (None,'','wrong',APPROVED.upper(),APPROVED+'&x=y',APPROVED+'%0A',APPROVED+'\n'):
            with self.subTest(value=value):
                with self.assertRaises(p.PilotError) as exc:
                    p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT,expected_id=value)
                self.assertEqual(exc.exception.code,'REQUEST_INVALID')
        with self.assertRaises(p.PilotError):
            p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT+'?expected_task_id='+APPROVED)

    def test_forged_bare_wire_cannot_reach_target(self):
        for value in (None,APPROVED+'&expected_task_id='+OTHER):
            wire=p.Wire(p.PREVIEW,'GET',p.NEXT,'Bearer '+p._FAKE_TOKEN,None,value)
            with self.assertRaises(p.PilotError):
                p.checked_wire(wire)
            with self.assertRaises(p.PilotError):
                _=wire.target

    def test_complete_has_no_query_and_rejects_extra_id(self):
        wire=p.request(p.PREVIEW,p._FAKE_TOKEN,'POST',p.COMPLETE,{'fixture':'only'})
        self.assertIsNone(wire.expected_task_id)
        self.assertEqual(wire.target,p.COMPLETE)
        with self.assertRaises(p.PilotError):
            p.request(p.PREVIEW,p._FAKE_TOKEN,'POST',p.COMPLETE,{'fixture':'only'},expected_id=APPROVED)
        forged=p.Wire(p.PREVIEW,'POST',p.COMPLETE,'Bearer '+p._FAKE_TOKEN,b'{}',APPROVED)
        with self.assertRaises(p.PilotError):
            _=forged.target

    def test_actual_one_shot_session_passes_approved_query_once(self):
        seen=[]
        actual=p.FakePeer.exchange
        def record(peer,wire):
            seen.append((wire.method,wire.target))
            return actual(peer,wire)
        peer=self.peer()
        with patch.object(p.FakePeer,'exchange',record):
            session=self.session()
            result=session.run_mock(peer,expected_id=APPROVED)
            self.assertTrue(result['simulated_completion_verified'],result)
            self.assertEqual(session.run_mock(peer,expected_id=APPROVED)['error'],'REPLAY_CONFLICT')
        self.assertEqual(seen,[('GET',p.NEXT+'?expected_task_id='+APPROVED),('POST',p.COMPLETE)])
        self.assertFalse(result['network_executed'])
        self.assertFalse(result['model_executed'])

    def test_even_wrong_server_claim_after_scoped_query_fails_closed(self):
        seen=[]
        actual=p.FakePeer.exchange
        def record(peer,wire):
            seen.append((wire.method,wire.target))
            return actual(peer,wire)
        peer=self.peer(OTHER)
        with patch.object(p.FakePeer,'exchange',record):
            result=self.session().run_mock(peer,expected_id=APPROVED)
        self.assertEqual(result['error'],'CLAIM_UNEXPECTED')
        self.assertEqual(peer.complete_calls,0)
        self.assertEqual(seen,[('GET',p.NEXT+'?expected_task_id='+APPROVED)])

    def test_scoped_live_and_model_remain_off(self):
        wire=p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT,expected_id=APPROVED)
        with patch.object(p.http.client,'HTTPSConnection',side_effect=AssertionError('network forbidden')),\
             patch.object(p.subprocess,'run',side_effect=AssertionError('child forbidden')):
            for call in (p.run_remote,lambda:p._future_exchange(wire)):
                with self.assertRaises(p.PilotError) as exc:
                    call()
                self.assertEqual(exc.exception.code,'REAL_NETWORK_DISABLED')
        self.assertFalse(p._REAL_NETWORK_ENABLED)
        self.assertFalse(p._REAL_MODEL_ENABLED)


if __name__=='__main__':
    unittest.main(verbosity=2)
