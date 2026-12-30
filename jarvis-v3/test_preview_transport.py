"""P10A transport adversarial suite. No network/GPU; fake credentials only."""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import preview_transport as p


class TransportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dry,_=p.b._verified_modules()
        cls.now=cls.dry.FIXTURE_NOW

    def envelope(self,case='J02'):
        e=self.dry.make_fixture(case,now_ms=self.now,id=p.TASK_ID,claim_token=p.CLAIM_ID)
        e['task']['payload']={'schema':p.SCHEMA,'case':case}
        e['task']['rota_solicitada']='local'
        return e

    def peer(self,e=None,**kw):
        return p.FakePeer(self.envelope() if e is None else e,self.dry,**kw)

    def pilot(self,**kw):
        return p.PilotSession(clock=kw.get('clock',lambda:self.now),monotonic=kw.get('monotonic',lambda:0))

    def assert_redacted(self,result):
        raw=json.dumps(result)
        for value in (p._FAKE_TOKEN,p._FAKE_WRONG_TOKEN,p.CLAIM_ID,'claim_token','Authorization','Bearer','DRY_RUN FICTICIO','SECRETO-INVALIDO'):
            self.assertNotIn(value,raw)
        for flag in ('remote_enabled','network_executed','model_executed','cloud_enabled',
                     'execution_allowed','approval_granted','publication_allowed','queue_write_allowed'):
            self.assertIs(result[flag],False)
        self.assertEqual(result['cost_ceiling_brl'],0)

    def rejected(self,result,expected):
        self.assertEqual(result['status'],'rejected',result)
        self.assertEqual(result['error'],expected,result)
        self.assertFalse(result['simulated_completion_verified'])
        self.assertFalse(result['review_ready'])
        self.assertIsNone(result['local_completion_fingerprint'])
        self.assert_redacted(result)

    def test_exact_mock_receipt(self):
        peer=self.peer()
        result=self.pilot().run_mock(peer)
        self.assertEqual(result['status'],'concluido',result)
        self.assertTrue(result['review_ready'])
        self.assertTrue(result['simulated_completion_verified'])
        self.assertEqual(result['local_completion_fingerprint'],peer._fingerprint)
        self.assertEqual((peer.next_calls,peer.complete_calls),(1,1))
        self.assert_redacted(result)

    def test_idle_consumes_session(self):
        peer=self.peer({'task':None});session=self.pilot()
        self.assertEqual(session.run_mock(peer)['status'],'idle')
        self.rejected(session.run_mock(peer),'REPLAY_CONFLICT')
        self.assertEqual((peer.next_calls,peer.complete_calls),(1,0))

    def test_replay_after_success_and_peer_cas(self):
        peer=self.peer();session=self.pilot()
        self.assertTrue(session.run_mock(peer)['simulated_completion_verified'])
        self.rejected(session.run_mock(peer),'REPLAY_CONFLICT')
        self.rejected(self.pilot().run_mock(peer),'CAS_CONFLICT')
        self.assertEqual((peer.next_calls,peer.complete_calls),(2,1))

    def test_invalid_bearer_local(self):
        for bad in (None,'','a'*40,'a'*32+'\r\nAuthorization: bad','spaces are invalid','SECRETO-INVALIDO'):
            with self.subTest(bad_type=type(bad).__name__):
                peer=self.peer();session=self.pilot()
                self.rejected(session.run_mock(peer,credential=bad),'AUTH_INVALID')
                self.rejected(session.run_mock(peer),'REPLAY_CONFLICT')
                self.assertEqual((peer.next_calls,peer.complete_calls),(0,0))

    def test_valid_shape_wrong_auth(self):
        peer=self.peer();session=self.pilot()
        self.rejected(session.run_mock(peer,credential=p._FAKE_WRONG_TOKEN),'AUTH_DENIED')
        self.rejected(session.run_mock(peer),'REPLAY_CONFLICT')
        self.assertEqual((peer.next_calls,peer.complete_calls),(0,0))

    def test_origin_must_be_literal(self):
        for url in ('https://meccartplace.pages.dev','http://'+p.HOST,p.PREVIEW+'/',
                    p.PREVIEW+':443',p.PREVIEW+'.evil.test',p.PREVIEW+'?x=1',
                    'https://'+p.HOST+'@evil.test','https://'+p.HOST.upper(),
                    p.PREVIEW+'#fragment','https://127.0.0.1'):
            with self.subTest(url=url):
                peer=self.peer()
                self.rejected(self.pilot().run_mock(peer,base=url),'ORIGIN_DENIED')
                self.assertEqual(peer.next_calls,0)

    def test_wrong_expected_task_does_not_complete(self):
        peer=self.peer()
        self.rejected(self.pilot().run_mock(peer,expected_id='33333333-3333-4333-8333-333333333333'),'CLAIM_UNEXPECTED')
        self.assertEqual((peer.next_calls,peer.complete_calls),(1,0))

    def test_wrong_case_cannot_complete(self):
        peer=self.peer(self.envelope('J01'))
        self.rejected(self.pilot().run_mock(peer),'CLAIM_UNEXPECTED')
        self.assertEqual(peer.complete_calls,0)

    def test_claim_extra_fields_or_prompt_rejected(self):
        for key,value in [('unexpected','SECRETO-INVALIDO'),('prompt','SECRETO-INVALIDO'),
                          ('rota_solicitada','chatgpt'),('external_confirmed',True)]:
            e=self.envelope();e['task'][key]=value;peer=self.peer(e)
            r=self.pilot().run_mock(peer)
            self.assertEqual(r['status'],'rejected',r);self.assert_redacted(r)
            self.assertEqual(peer.complete_calls,0)

    def test_lease_expired(self):
        e=self.envelope();peer=self.peer(e)
        self.rejected(self.pilot(clock=lambda:e['task']['lease_expires_at']).run_mock(peer),'LEASE_EXPIRED')
        self.assertEqual(peer.complete_calls,0)

    def test_insufficient_combined_reserve(self):
        e=self.envelope();peer=self.peer(e)
        instant=e['task']['lease_expires_at']-p.LEASE_RESERVE_MS
        self.rejected(self.pilot(clock=lambda:instant).run_mock(peer),'LEASE_INSUFFICIENT')
        self.assertEqual(peer.complete_calls,0)

    def test_lease_lost_during_model_never_completes(self):
        e=self.envelope();peer=self.peer(e);clock=[self.now]
        def callback(dry):
            def mock(req):
                clock[0]=e['task']['lease_expires_at']
                return {'raw':dry.fixture_model_output('J02'),'done_reason':'stop','latency_ms':1,
                        'samples':[],'model_executed':False,'ttft_ms':1,'cold':True}
            return mock
        with patch.object(p,'_fake_infer',callback):
            self.rejected(self.pilot(clock=lambda:clock[0]).run_mock(peer),'LEASE_EXPIRED')
        self.assertEqual(peer.complete_calls,0)

    def test_timeout_on_next_never_retries(self):
        peer=self.peer(next_error=TimeoutError('SECRETO-INVALIDO'))
        session=self.pilot()
        self.rejected(session.run_mock(peer),'HTTP_TIMEOUT')
        self.rejected(session.run_mock(peer),'REPLAY_CONFLICT')
        self.assertEqual((peer.next_calls,peer.complete_calls),(1,0))

    def test_timeout_on_complete_never_retries(self):
        peer=self.peer(complete_error=TimeoutError('SECRETO-INVALIDO'))
        session=self.pilot()
        self.rejected(session.run_mock(peer),'HTTP_TIMEOUT')
        self.rejected(session.run_mock(peer),'REPLAY_CONFLICT')
        self.assertEqual((peer.next_calls,peer.complete_calls),(1,1))

    def test_full_exchange_deadline(self):
        peer=self.peer()
        ticks=[0]
        real=p.FakePeer.exchange
        def slow(self,wire):
            ticks[0]+=p.TIMEOUT_SECONDS
            return real(self,wire)
        with patch.object(p.FakePeer,'exchange',slow):
            self.rejected(self.pilot(monotonic=lambda:ticks[0]).run_mock(peer),'HTTP_TIMEOUT')
        self.assertEqual((peer.next_calls,peer.complete_calls),(1,0))

    def test_http_redirects_never_followed(self):
        for status in (301,302,303,307,308):
            peer=self.peer(next_reply=p.Reply(status,b'SECRETO-INVALIDO'))
            self.rejected(self.pilot().run_mock(peer),'HTTP_REDIRECT_DENIED')
            self.assertEqual((peer.next_calls,peer.complete_calls),(1,0))

    def test_unauthorized_and_conflict_receipts(self):
        for status,code in ((401,'AUTH_DENIED'),(403,'AUTH_DENIED'),(409,'CAS_CONFLICT'),(503,'HTTP_STATUS_DENIED')):
            peer=self.peer(complete_reply=p.Reply(status,b'SECRETO-INVALIDO'))
            self.rejected(self.pilot().run_mock(peer),code)
            self.assertEqual((peer.next_calls,peer.complete_calls),(1,1))

    def test_content_limits_and_strict_json(self):
        for reply,code in (
            (p.Reply(200,b'x'*(p.BODY_LIMIT+1)),'HTTP_BODY_LIMIT'),
            (p.Reply(200,b'{"task":null,"task":null}'),'HTTP_BODY_INVALID'),
            (p.Reply(200,b'{"task":null}',content_type='text/html'),'HTTP_BODY_INVALID'),
            (p.Reply(200,b'{"task":null}',encoding='gzip'),'HTTP_BODY_INVALID'),
            (p.Reply(200,b'\xff'),'HTTP_BODY_INVALID')):
            peer=self.peer(next_reply=reply)
            self.rejected(self.pilot().run_mock(peer),code)
            self.assertEqual(peer.complete_calls,0)

    def test_receipt_rejects_unexpected_field_and_id(self):
        for receipt in ({'ok':True,'task':None},{'ok':True,'task':{'claim_token':'SECRETO-INVALIDO'}},
                        {'receipt':'SECRETO-INVALIDO'},{'ok':False,'task':{}}):
            peer=self.peer(complete_reply=p.Reply(200,p.encode(receipt)))
            self.rejected(self.pilot().run_mock(peer),'RECEIPT_INVALID')
            self.assertEqual(peer.complete_calls,1)

    def test_receipt_compare_exact_cas_public_row(self):
        real=p.FakePeer.exchange
        for field,value in (('id','33333333-3333-4333-8333-333333333333'),
                            ('resposta','SECRETO-INVALIDO'),('lease_expired',True),
                            ('updated_at',self.now+1),('completed_at',self.now+1),('model_executed',True)):
            peer=self.peer()
            def changed(self,wire):
                reply=real(self,wire)
                if wire.path==p.NEXT:return reply
                result=json.loads(reply.body)
                result['task'][field]=value
                return p.Reply(200,p.encode(result))
            with patch.object(p.FakePeer,'exchange',changed):
                self.rejected(self.pilot().run_mock(peer),'RECEIPT_INVALID')

    def test_simulated_model_never_a_live_completion(self):
        e=self.envelope();r=p.b.Bridge(clock=lambda:self.now,monotonic=lambda:0,infer=p._fake_infer(self.dry)).run_once(e)
        with self.assertRaises(p.PilotError) as exc:
            p._completion_body(e['task'],r['completion_preview'],live=True,dry=self.dry)
        self.assertEqual(exc.exception.code,'MODEL_OUTPUT_INVALID')
        preview=dict(r['completion_preview'],modelo_usado=p.b.REAL_MODEL_LABEL)
        with self.assertRaises(p.PilotError):
            p._completion_body(e['task'],preview,live=True,dry=self.dry)

    def test_mock_cannot_report_real_model(self):
        peer=self.peer()
        def dishonest(dry):
            def mock(req):
                return {'raw':dry.fixture_model_output('J02'),'done_reason':'stop','latency_ms':1,
                        'samples':[],'model_executed':True,'ttft_ms':1,'cold':True}
            return mock
        with patch.object(p,'_fake_infer',dishonest):
            result=self.pilot().run_mock(peer)
        self.assertEqual(result['status'],'rejected')
        self.assert_redacted(result)
        self.assertEqual(peer.complete_calls,0)

    def test_real_network_is_impossible_even_with_env(self):
        wire=p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT)
        with patch.dict(os.environ,{'JARVIS_ENABLED':'1','JARVIS_TOKEN':p._FAKE_TOKEN,'JARVIS_LOCAL_DEV':'1'}),\
                patch.object(p.http.client,'HTTPSConnection',side_effect=AssertionError('network')),\
                patch.object(p.subprocess,'run',side_effect=AssertionError('child')):
            for call in (p.run_remote,p._future_https_child,lambda:p._future_exchange(wire)):
                with self.assertRaises(p.PilotError) as exc:
                    call()
                self.assertEqual(exc.exception.code,'REAL_NETWORK_DISABLED')
        self.assertFalse(p._REAL_NETWORK_ENABLED)
        self.assertFalse(p._REAL_MODEL_ENABLED)
        # Even monkeypatching the two booleans alone cannot open the additional
        # server-side claim gate. (Arbitrary local code editing is out of scope.)
        with patch.object(p,'_REAL_NETWORK_ENABLED',True),patch.object(p,'_REAL_MODEL_ENABLED',True):
            with self.assertRaises(p.PilotError) as exc:p.run_remote()
            self.assertEqual(exc.exception.code,'REAL_NETWORK_DISABLED')

    def test_no_duck_typed_live_transport(self):
        class Danger:
            def exchange(self,wire):raise AssertionError('should not call')
        self.rejected(self.pilot().run_mock(Danger()),'MOCK_ONLY')

    def test_no_proxy_or_redirect_paths_in_requests(self):
        for method,path in [('GET','/api/jarvis/status'),('GET',p.NEXT+'?x=1'),('POST','https://evil.test/complete'),('GET',p.COMPLETE)]:
            with self.assertRaises(p.PilotError):
                p.request(p.PREVIEW,p._FAKE_TOKEN,method,path)
        wire=p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT)
        self.assertEqual(wire.headers()['Authorization'],'Bearer '+p._FAKE_TOKEN)
        self.assertNotIn('Origin',wire.headers())
        self.assertNotIn(p._FAKE_TOKEN,repr(wire))

    def test_rejects_wall_clock_rollback(self):
        e=self.envelope();peer=self.peer(e);times=iter([self.now,self.now-1])
        self.rejected(self.pilot(clock=lambda:next(times)).run_mock(peer),'CLOCK_INVALID')
        self.assertEqual(peer.complete_calls,0)

    def test_j02_completion_exact_real_js_validator_and_digest(self):
        e=self.envelope()
        result=p.b.Bridge(clock=lambda:self.now,monotonic=lambda:0,infer=p._fake_infer(self.dry)).run_once(e)
        body=p._completion_body(e['task'],result['completion_preview'],live=False,dry=self.dry)
        # Actual server validator, not duplicated JS code.
        js="""import { validateJarvisComplete } from './lib/jarvis-tasks.js';
import { createHash } from 'node:crypto';
let text=''; for await (const chunk of process.stdin) text+=chunk;
const result=validateJarvisComplete(JSON.parse(text));
if(!result) process.exit(2);
console.log(createHash('sha256').update(JSON.stringify(result)).digest('hex'));"""
        run=subprocess.run(['node','--input-type=module','-e',js],
                           cwd=Path(p.__file__).resolve().parent.parent,input=p.encode(body),
                           capture_output=True,timeout=15)
        self.assertEqual(run.returncode,0)
        self.assertEqual(run.stdout.decode().strip(),p.b._completion_digest(body))
        self.assertNotIn(p.CLAIM_ID.encode(),run.stdout+run.stderr)

    def test_entrypoint_real_and_invalid_cli_denied_redacted(self):
        script=str(Path(p.__file__).resolve())
        for args in ([],['--live',p._FAKE_TOKEN],['--private-wire-child']):
            proc=subprocess.run([sys.executable,'-B',script,*args],capture_output=True,timeout=15)
            self.assertEqual(proc.returncode,2)
            self.assertNotIn(p._FAKE_TOKEN.encode(),proc.stdout+proc.stderr)
            self.assertIn(b'REAL_NETWORK_DISABLED',proc.stdout)
        proc=subprocess.run([sys.executable,'-B',script,'--mock-demo'],capture_output=True,timeout=15)
        self.assertEqual(proc.returncode,0,proc.stderr)
        r=json.loads(proc.stdout)
        self.assertTrue(r['simulated_completion_verified'])
        self.assert_redacted(r)


if __name__=='__main__':
    unittest.main(verbosity=2)
