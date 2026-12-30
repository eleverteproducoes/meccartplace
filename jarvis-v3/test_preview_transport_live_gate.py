"""P10A.2 local-only protocol tests, exact wire path, no network/GPU."""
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

APPROVED='aaaaaaaa-1111-4111-8111-111111111111'
OTHER='bbbbbbbb-2222-4222-8222-222222222222'


class SinglePilotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dry,cls.pilot=p.b._verified_modules()
        cls.now=cls.dry.FIXTURE_NOW

    def setUp(self):
        self.clock=[self.now]
        self.deadline=self.now+600_000
        self.session=p.PilotSession(clock=lambda:self.clock[0],monotonic=lambda:0)

    def fixture(self,*,ident=APPROVED,case='J02',empty=False,claimed_at=None):
        envelope={'task':None} if empty else self.dry.make_fixture(
            case,now_ms=self.now if claimed_at is None else claimed_at,
            id=ident,claim_token=p.CLAIM_ID)
        if not empty:
            envelope['task']['payload']={'schema':p.SCHEMA,'case':case}
            envelope['task']['rota_solicitada']='local'
        return p._ProtocolFixture(envelope,self.dry)

    def run_fixture(self,fixture,**overrides):
        args={'expected_id':APPROVED,'pilot_expires_at':self.deadline,
              'credential':p._FAKE_TOKEN,'base':p.PREVIEW,'live':False,'fixture':fixture}
        args.update(overrides)
        result=self.session._run_one_shot(**args)
        self.assert_offline(result)
        return result

    def assert_offline(self,result):
        self.assertEqual(result['mode'],'p10a2_offline_protocol_test')
        for key in ('remote_enabled','network_attempted','model_executed','cloud_enabled',
                    'execution_allowed','approval_granted','publication_allowed','queue_write_allowed',
                    'review_ready','claim_confirmed','completion_attempted','completion_verified',
                    'verification_required'):
            self.assertIs(result[key],False)
        self.assertTrue(result['no_automatic_retry'])
        self.assertIsNone(result['telemetry'])
        self.assertEqual(result['cost_ceiling_brl'],0)
        raw=json.dumps(result)
        for secret in (p._FAKE_TOKEN,p.CLAIM_ID,'Authorization','Bearer','DRY_RUN FICTICIO',
                       'SECRETO-INVALIDO'):
            self.assertNotIn(secret,raw)

    def test_actual_one_shot_protocol_and_exact_wire(self):
        fixture=self.fixture()
        calls=[]
        exchange=p._ProtocolFixture.exchange
        def checked(peer,wire):
            capture=(wire.method,wire.target)
            if wire.path==p.COMPLETE:
                body=self.dry._decode(wire.body)
                self.assertEqual(set(body),{'id','claim_token','status','modelo_usado','resposta','erro'})
                self.assertEqual(body['id'],APPROVED)
                self.assertEqual(body['modelo_usado'],'qwen3.5:4b')
                self.assertEqual(body['status'],'concluido')
                result=self.dry._decode(body['resposta'])
                self.assertIs(result['model_executed'],True) # private wire fixture only
                self.assertEqual(result['result'],{'data_original':'05/06','data_iso':None,'horario':'08:30'})
            calls.append(capture)
            return exchange(peer,wire)
        with patch.object(p._ProtocolFixture,'exchange',checked), \
                patch.object(p,'_future_exchange',side_effect=AssertionError('no network')), \
                patch.object(p,'_live_model_factory',side_effect=AssertionError('no model')), \
                patch.object(self.pilot,'_streaming_transport',side_effect=AssertionError('no GPU')):
            result=self.run_fixture(fixture)
            self.assertEqual(result['status'],'concluido',result)
            self.assertTrue(result['simulated_completion_verified'])
            self.assertRegex(result['local_completion_fingerprint'],r'^[0-9a-f]{64}$')
            self.assertEqual(self.run_fixture(fixture)['error'],'REPLAY_CONFLICT')
        self.assertEqual(calls,[('GET',p.NEXT+'?expected_task_id='+APPROVED),('POST',p.COMPLETE)])
        self.assertEqual((fixture.preflight_calls,fixture.next_calls,fixture.model_calls,fixture.complete_calls),(1,1,1,1))
        self.assertTrue(fixture.guard.report()['cleanup_confirmed'])

    def test_missing_window_bad_uuid_bad_base_rejected_without_io(self):
        for overrides in ({'pilot_expires_at':None},{'pilot_expires_at':str(self.deadline)},
                          {'pilot_expires_at':True},{'pilot_expires_at':self.now+900_001},
                          {'pilot_expires_at':self.now},{'pilot_expires_at':self.now+p._START_RESERVE_MS},
                          {'expected_id':None},{'expected_id':APPROVED+'&x=1'},
                          {'credential':'x'*40},{'base':'https://meccartplace.pages.dev'}):
            with self.subTest(overrides=list(overrides)):
                self.session=p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)
                fixture=self.fixture()
                result=self.run_fixture(fixture,**overrides)
                self.assertEqual(result['status'],'rejected')
                self.assertEqual((fixture.preflight_calls,fixture.next_calls,fixture.model_calls,fixture.complete_calls),(0,0,0,0))

    def test_preflight_failure_never_claims(self):
        for error in ('PREFLIGHT_RAM','PREFLIGHT_VRAM','PREFLIGHT_TEMPERATURE'):
            self.session=p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)
            fixture=self.fixture()
            with patch.object(p._ProtocolFixture,'preflight',side_effect=p.PilotError(error)):
                result=self.run_fixture(fixture)
                self.assertEqual(result['error'],error)
                self.assertEqual(fixture.next_calls,0)

    def test_pilot_deadline_during_preflight_never_claims(self):
        fixture=self.fixture()
        def expire(_):
            self.clock[0]=self.deadline
        with patch.object(p._ProtocolFixture,'preflight',expire):
            result=self.run_fixture(fixture)
        self.assertEqual(result['error'],'PILOT_WINDOW_EXPIRED')
        self.assertEqual(fixture.next_calls,0)

    def test_idle_no_model_no_post_no_retry(self):
        fixture=self.fixture(empty=True)
        result=self.run_fixture(fixture)
        self.assertEqual(result['status'],'idle')
        self.assertEqual(self.run_fixture(fixture)['error'],'REPLAY_CONFLICT')
        self.assertEqual((fixture.next_calls,fixture.model_calls,fixture.complete_calls),(1,0,0))

    def test_other_uuid_or_fixture_rejected_no_model_no_post(self):
        for fixture in (self.fixture(ident=OTHER),self.fixture(case='J01')):
            self.session=p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)
            result=self.run_fixture(fixture)
            self.assertEqual(result['error'],'CLAIM_UNEXPECTED')
            self.assertEqual((fixture.model_calls,fixture.complete_calls),(0,0))

    def test_lease_insufficient_or_expired_no_model_no_post(self):
        for elapsed,expected in ((900_000,'LEASE_EXPIRED'),(900_000-p.LEASE_RESERVE_MS,'LEASE_INSUFFICIENT')):
            self.session=p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)
            fixture=self.fixture(claimed_at=self.now-elapsed)
            result=self.run_fixture(fixture)
            self.assertEqual(result['error'],expected)
            self.assertEqual((fixture.model_calls,fixture.complete_calls),(0,0))

    def test_scoped_next_timeout_no_retry(self):
        fixture=self.fixture()
        with patch.object(p._ProtocolFixture,'exchange',side_effect=TimeoutError('SECRETO-INVALIDO')) as call:
            result=self.run_fixture(fixture)
            self.assertEqual(result['status'],'uncertain')
            self.assertEqual(result['error'],'HTTP_TIMEOUT')
            self.assertEqual(self.run_fixture(fixture)['error'],'REPLAY_CONFLICT')
            self.assertEqual(call.call_count,1)

    def test_post_timeout_preserves_only_fingerprint_no_retry(self):
        fixture=self.fixture()
        exchange=p._ProtocolFixture.exchange
        def lost(peer,wire):
            reply=exchange(peer,wire)
            if wire.path==p.COMPLETE:
                raise TimeoutError('SECRETO-INVALIDO')
            return reply
        with patch.object(p._ProtocolFixture,'exchange',lost):
            result=self.run_fixture(fixture)
            self.assertEqual(result['status'],'uncertain')
            self.assertEqual(result['error'],'HTTP_TIMEOUT')
            self.assertRegex(result['local_completion_fingerprint'],r'^[0-9a-f]{64}$')
            self.assertEqual(self.run_fixture(fixture)['error'],'REPLAY_CONFLICT')
        self.assertEqual((fixture.next_calls,fixture.complete_calls),(1,1))

    def test_window_expiration_during_inference_no_post(self):
        fixture=self.fixture()
        generate=p._ProtocolFixtureGuard.__call__
        def expire(guard,request):
            out=generate(guard,request)
            self.clock[0]=self.deadline
            return out
        with patch.object(p._ProtocolFixtureGuard,'__call__',expire):
            result=self.run_fixture(fixture)
        self.assertEqual(result['error'],'PILOT_WINDOW_EXPIRED')
        self.assertEqual(fixture.complete_calls,0)
        self.assertTrue(fixture.guard._closed)

    def test_lease_expiration_during_inference_no_post(self):
        fixture=self.fixture(claimed_at=self.now-500_000)
        generate=p._ProtocolFixtureGuard.__call__
        def expire(guard,request):
            out=generate(guard,request)
            self.clock[0]=self.now+400_000
            return out
        with patch.object(p._ProtocolFixtureGuard,'__call__',expire):
            result=self.run_fixture(fixture)
        self.assertEqual(result['error'],'LEASE_EXPIRED')
        self.assertEqual(fixture.complete_calls,0)

    def test_window_loss_after_post_uncertain_no_retry(self):
        fixture=self.fixture()
        exchange=p._ProtocolFixture.exchange
        def expired_response(peer,wire):
            reply=exchange(peer,wire)
            if wire.path==p.COMPLETE:
                self.clock[0]=self.deadline
            return reply
        with patch.object(p._ProtocolFixture,'exchange',expired_response):
            result=self.run_fixture(fixture)
        self.assertEqual(result['status'],'uncertain')
        self.assertEqual(result['error'],'PILOT_WINDOW_EXPIRED')
        self.assertFalse(result['simulated_completion_verified'])
        self.assertEqual(fixture.complete_calls,1)

    def test_nonreal_incomplete_or_bad_model_never_submits(self):
        generate=p._ProtocolFixtureGuard.__call__
        for mutated in ({'model_executed':False},{'done_reason':'length'},
                        {'raw':'{"data_original":"05/06","data_iso":"2030-06-05","horario":"08:30"}'},
                        {'raw':'{"data_original":"05/06","data_iso":null,"horario":"08:30","extra":true}'}):
            self.session=p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)
            fixture=self.fixture()
            def altered(guard,request):
                value=generate(guard,request)
                value.update(mutated)
                return value
            with patch.object(p._ProtocolFixtureGuard,'__call__',altered):
                result=self.run_fixture(fixture)
            self.assertNotEqual(result['status'],'concluido',result)
            self.assertFalse(result['simulated_completion_verified'])
            self.assertEqual(fixture.complete_calls,0)

    def test_bad_guard_cleanup_or_unsafe_peak_never_submits(self):
        report=p._ProtocolFixtureGuard.report
        for overrides in ({'cleanup_confirmed':False},{'requests_attempted':2},
                          {'peak':{'gpu_temp_c':75}}):
            self.session=p.PilotSession(clock=lambda:self.now,monotonic=lambda:0)
            fixture=self.fixture()
            def altered(guard):
                out=report(guard)
                out.update(overrides)
                return out
            with patch.object(p._ProtocolFixtureGuard,'report',altered):
                result=self.run_fixture(fixture)
            self.assertNotEqual(result['status'],'concluido')
            self.assertEqual(fixture.complete_calls,0)

    def test_mismatched_cas_receipt_never_confirms(self):
        fixture=self.fixture()
        exchange=p._ProtocolFixture.exchange
        def altered(peer,wire):
            reply=exchange(peer,wire)
            if wire.path==p.COMPLETE:
                body=self.dry._decode(reply.body)
                body['task']['id']=OTHER
                return p.Reply(200,p.encode(body))
            return reply
        with patch.object(p._ProtocolFixture,'exchange',altered):
            result=self.run_fixture(fixture)
        self.assertEqual(result['error'],'RECEIPT_INVALID')
        self.assertEqual(result['status'],'uncertain')
        self.assertFalse(result['simulated_completion_verified'])
        self.assertEqual(fixture.complete_calls,1)

    def test_no_test_duck_typing(self):
        class Arbitrary:
            def exchange(self,_):
                raise AssertionError('network')
        with self.assertRaises(p.PilotError) as exc:
            self.session._run_one_shot(expected_id=APPROVED,pilot_expires_at=self.deadline,
                credential=p._FAKE_TOKEN,base=p.PREVIEW,live=False,fixture=Arbitrary())
        self.assertEqual(exc.exception.code,'MOCK_ONLY')

    def test_no_public_activation_by_env_arg_or_two_old_flags(self):
        self.assertFalse(p._PILOT_RELEASE_APPROVED)
        wire=p.request(p.PREVIEW,p._FAKE_TOKEN,'GET',p.NEXT,expected_id=APPROVED)
        with patch.dict(os.environ,{'JARVIS_TOKEN':p._FAKE_TOKEN,'JARVIS_ENABLED':'1',
                 'JARVIS_PILOT_RESTRICTED':'1','JARVIS_PILOT_TASK_ID':APPROVED,
                 'JARVIS_PILOT_EXPIRES_AT':str(self.deadline)}), \
             patch.object(p,'_REAL_NETWORK_ENABLED',True),patch.object(p,'_REAL_MODEL_ENABLED',True), \
             patch.object(p.subprocess,'run',side_effect=AssertionError('no child')), \
             patch.object(p.http.client,'HTTPSConnection',side_effect=AssertionError('no socket')), \
             patch.object(self.pilot,'_streaming_transport',side_effect=AssertionError('no GPU')):
            for call in (lambda:p.run_remote(expected_id=APPROVED,pilot_expires_at=self.deadline,
                                              credential=p._FAKE_TOKEN),
                         lambda:p._future_exchange(wire),p._future_https_child,p._live_preflight,
                         lambda:p._live_model_factory(self.pilot)):
                with self.assertRaises(p.PilotError) as exc:
                    call()
                self.assertEqual(exc.exception.code,'REAL_NETWORK_DISABLED')

    def test_private_child_env_does_not_inherit_secrets_or_proxy(self):
        extras={'JARVIS_TOKEN':p._FAKE_TOKEN,'HTTPS_PROXY':'http://127.0.0.1:1',
                'CLOUDFLARE_API_TOKEN':p._FAKE_TOKEN,'SSL_CERT_FILE':'garbage',
                'PYTHONPATH':'garbage','USERPROFILE':'fake-profile'}
        with patch.dict(os.environ,extras):
            env=p._private_child_env()
        for key in extras.keys()-{'USERPROFILE'}:
            self.assertNotIn(key,env)
        self.assertEqual(env.get('USERPROFILE'),'fake-profile')

    def test_actual_cli_live_is_off_before_input(self):
        script=str(Path(p.__file__).resolve())
        proc=subprocess.run([sys.executable,'-B',script,'--live-pilot'],
                            input=(p._FAKE_TOKEN+'\n').encode(),capture_output=True,timeout=10)
        self.assertEqual(proc.returncode,2)
        self.assertIn(b'REAL_NETWORK_DISABLED',proc.stdout)
        self.assertNotIn(p._FAKE_TOKEN.encode(),proc.stdout+proc.stderr)


if __name__=='__main__':
    unittest.main(verbosity=2)
