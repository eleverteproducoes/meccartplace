"""Offline fixture regressions only; no GPU, provider or network usage."""
import json
import unittest
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import bridge as b


class BridgeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dry,_=b._verified_modules()
        cls.now=cls.dry.FIXTURE_NOW

    def envelope(self,case):
        e=self.dry.make_fixture(case,now_ms=self.now)
        e["task"]["payload"]={"schema":b.SCHEMA,"case":case}
        e["task"]["rota_solicitada"]="local"
        return e

    def fake_callback(self,case,called=None,*,raw=None,real=False):
        def fake(req):
            if called is not None:called.append(req)
            return {"raw":self.dry.fixture_model_output(case) if raw is None else raw,
                    "done_reason":"stop","latency_ms":1,"samples":[],
                    "model_executed":real,"ttft_ms":1,"cold":True}
        return fake

    def bridge(self,**kw):
        return b.Bridge(clock=lambda:self.now,monotonic=lambda:0,**kw)

    def test_all_six(self):
        for case in b.CASES:
            with self.subTest(case=case):
                e=self.envelope(case);calls=[]
                transport=b.OfflineTransport(e)
                agent=self.bridge(infer=self.fake_callback(case,calls))
                result=agent.run_transport_once(transport)
                self.assertEqual(result["status"],"concluido",result)
                self.assertTrue(result["review_ready"])
                self.assertFalse(result["model_executed"])
                self.assertEqual(len(calls),1 if case in b.MODEL_CASES else 0)
                self.assertEqual(transport.next_calls,1)
                self.assertEqual(transport.complete_calls,1)
                self.assertEqual(result["completion_fingerprint"],transport._completion_fingerprint)
                self.assertNotIn(e["task"]["claim_token"],str(result))
                self.assertNotIn("claim_token",str(result))
                self.assertEqual(agent.run_transport_once(transport)["error"],"REPLAY_CONFLICT")
                result_json=json.loads(result["completion_preview"]["resposta"])
                self.assertFalse(result_json["execution_allowed"])
                self.assertFalse(result_json["publication_allowed"])
                self.assertFalse(result_json["approval_granted"])
                self.assertFalse(result_json["cloud_enabled"])

    def test_hard_gate(self):
        self.assertFalse(b._REAL_LOCAL_MODEL_ENABLED)
        with self.assertRaises(b.BridgeError) as exc:b._guarded_real_infer({})
        self.assertEqual(exc.exception.code,"MODEL_TRANSPORT_DISABLED")
        r=self.bridge().run_once(self.envelope("J01"))
        self.assertEqual(r["error"],"MODEL_TRANSPORT_DISABLED")
        self.assertFalse(r["review_ready"])
        self.assertIsNone(r["completion_preview"]["resposta"])

    def test_mock_cannot_claim_real_or_wrong_output(self):
        for cb in (self.fake_callback("J01",real=True),self.fake_callback("J01",raw='{"estoque":99}')):
            r=self.bridge(infer=cb).run_once(self.envelope("J01"))
            self.assertEqual(r["status"],"erro")
            self.assertFalse(r["model_executed"])
            self.assertFalse(r["review_ready"])
            self.assertIsNone(r["completion_preview"]["resposta"])

    def test_exact_claim_and_routes(self):
        for key,value in (("prompt","other"),("external_confirmed",True),("rota_solicitada","auto"),
                          ("payload",{"schema":b.SCHEMA,"case":"J01","expected":7}),("attempts",2)):
            e=self.envelope("J01");e["task"][key]=value;calls=[]
            r=self.bridge(infer=self.fake_callback("J01",calls)).run_once(e)
            self.assertEqual(r["status"],"rejected")
            self.assertEqual(calls,[])
            self.assertIsNone(r["completion_preview"])

    def test_lease_expiry_before_and_after_callback(self):
        e=self.envelope("J01")
        stamp=e["task"]["lease_expires_at"]
        calls=[]
        r=b.Bridge(clock=lambda:stamp,monotonic=lambda:0,infer=self.fake_callback("J01",calls)).run_once(e)
        self.assertEqual(r["error"],"LEASE_EXPIRED")
        self.assertEqual(calls,[])
        times=iter([self.now,self.now,stamp])
        r=b.Bridge(clock=lambda:next(times),monotonic=lambda:0,infer=self.fake_callback("J01",calls)).run_once(e)
        self.assertEqual(r["error"],"LEASE_EXPIRED")
        self.assertIsNone(r["completion_preview"])
        self.assertEqual(len(calls),1)

    def test_monotonic_and_clock_rollback(self):
        e=self.envelope("J01");calls=[]
        ticks=iter([0,0,901])
        r=b.Bridge(clock=lambda:self.now,monotonic=lambda:next(ticks),infer=self.fake_callback("J01",calls)).run_once(e)
        self.assertEqual(r["error"],"LEASE_EXPIRED")
        self.assertIsNone(r["completion_preview"])
        ticks=iter([self.now,self.now-1])
        r=b.Bridge(clock=lambda:next(ticks),monotonic=lambda:0,infer=self.fake_callback("J01")).run_once(e)
        self.assertEqual(r["error"],"CLOCK_INVALID")
        self.assertIsNone(r["completion_preview"])

    def test_model_lease_reserve(self):
        e=self.envelope("J01");calls=[]
        instant=e["task"]["lease_expires_at"]-75000
        r=b.Bridge(clock=lambda:instant,monotonic=lambda:0,infer=self.fake_callback("J01",calls)).run_once(e)
        self.assertEqual(r["error"],"LEASE_INSUFFICIENT")
        self.assertEqual(calls,[])
        self.assertIsNone(r["completion_preview"])
        r=b.Bridge(clock=lambda:instant-1,monotonic=lambda:0,infer=self.fake_callback("J01",calls)).run_once(e)
        self.assertEqual(r["status"],"concluido")
        self.assertEqual(len(calls),1)

    def test_js_normalized_fingerprint_parity(self):
        body={"erro":"MODEL_TRANSPORT_DISABLED","resposta":None,
              "modelo_usado":"simulated:fixture-qwen3.5:4b-nao-executado","status":"erro",
              "claim_token":"22222222-2222-4222-8222-222222222222",
              "id":"11111111-1111-4111-8111-111111111111"}
        # Calculated from actual lib/jarvis-tasks.js validateJarvisComplete
        # and Node's createHash over UTF-8 JSON.stringify(normalized).
        self.assertEqual(b._completion_digest(body),
                         "faa9c5f0a8aa44d281c779d7fa69b59bb01134a1dbf191fcd3f34316a0374299")

    def test_fake_transport_only_and_failures(self):
        self.assertEqual(self.bridge().run_transport_once(object())["error"],"REMOTE_TRANSPORT_DISABLED")
        for option,code in (("next_error","NEXT_UNAVAILABLE"),("complete_error","COMPLETE_UNAVAILABLE")):
            transport=b.OfflineTransport(self.envelope("TZ"),**{option:True})
            agent=self.bridge()
            self.assertEqual(agent.run_transport_once(transport)["error"],code)
            self.assertEqual(agent.run_transport_once(transport)["error"],"REPLAY_CONFLICT")
        t=b.OfflineTransport({"task":None})
        self.assertEqual(self.bridge().run_transport_once(t)["status"],"idle")
        self.assertEqual(t.complete_calls,0)


if __name__=="__main__":unittest.main()
