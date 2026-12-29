"""P8 offline bridge for the six fixed fictional Jarvis v3 claims.

No HTTP, credentials, Ollama launch, cloud, existing queue or D1 access.
A caller may exercise the actual validated pure v3 pipeline with an explicit
test callback, never a falsely labelled real model. One claim per session.
"""
from __future__ import annotations
import hashlib
import importlib
import json
import math
from pathlib import Path
import re
import sys
import threading
import time

sys.dont_write_bytecode=True
V3=Path(r"C:\Users\igor1\MECCARTPLACE-Jarvis-Agent-v3")
SCHEMA="jarvis.dry_run.v1"
CASES=("J01","J02","TZ","A05","CLOUD","CLOUD_DECISION")
MODEL_CASES=frozenset(("J01","J02"))
# Deliberate compile-time release gate. No env, CLI or envelope can open it.
# Changing it requires separate code review and approval of one real run.
_REAL_LOCAL_MODEL_ENABLED=False
REAL_MODEL_LABEL="qwen3.5:4b"
MODEL_LABEL="simulated:fixture-qwen3.5:4b-nao-executado"
RULE_LABEL="simulated:regras-deterministicas-dry-run"
_SAFE_CODE=re.compile(r"[A-Z0-9_]{1,64}\Z",re.ASCII)
# Fixed validated local v3 files; drift fails closed until reviewed. Do not
# load arbitrary path/env supplied by task or inspect any private database.
_PINS={
    "dry_run_d1.py":"903435C0380726972A42AB658D1782FFE0CBDA03AFBCCAD6AA5A2ACE5E744A89",
    "pilot_qwen_d1.py":"83B45858A4B89F39CED17FBE583858E0C05E5013C2403B1451B6C932795D4D31",
    "pilot_qwen_guard.py":"D4CD0B2E616C45339920E1D9A599058CF5A13A0EF7F4FB4BC22F7C581D500A1F",
    "phase3_policy.py":"83C8F286FA6C4D40E20CC5B1994F2805F9CB3F9C59DDB0B3B3074BB851AD7657",
    "model_contracts.py":"F8A41DF0CF558167F823F5AA9F5D9F842F5028C8549B6B6DF6FE45D2991C43C1",
    "model_schemas.json":"0C8209A86E654DE56665616FB5B35EEBFDE27B95C86AECBD811BC4A2DFBAD5E8",
    "temporal_rules.py":"4B7043D0E5AA04DD7C2C122DD16FBA1B52EB0F79AF889716189BDFCA8867313E",
    "cloud_policy.py":"9DC376AB441F0D52286991AA658FD4AA38025B4FA3D1D31CC6DC82D904B686F8",
}


class BridgeError(ValueError):
    def __init__(self,code):
        self.code=code
        super().__init__(code)


def _fail(code):raise BridgeError(code)


def _canonical(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False)


def _completion_digest(body):
    # Byte-for-byte parity with JS validateJarvisComplete + JSON.stringify.
    fields=("id","claim_token","status","modelo_usado","resposta","erro")
    if type(body) is not dict or set(body)!=set(fields):_fail("COMPLETION_INVALID")
    ordered={key:body[key] for key in fields}
    data=json.dumps(ordered,ensure_ascii=False,separators=(",",":"),allow_nan=False)
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def _verified_modules():
    try:
        expected=V3.resolve(strict=True)
        if expected!=V3 or V3.is_symlink() or V3.is_junction():_fail("V3_PATH_INVALID")
        for name,pinned in _PINS.items():
            path=V3/name
            if (path.resolve(strict=True)!=path or path.is_symlink() or path.is_junction()
                    or not path.is_file() or path.stat().st_size>2_000_000):
                _fail("V3_PATH_INVALID")
            if hashlib.sha256(path.read_bytes()).hexdigest().upper()!=pinned:_fail("V3_SOURCE_CHANGED")
            if name.endswith(".py") and path.stem in sys.modules:
                prior=sys.modules[path.stem]
                if Path(getattr(prior,"__file__","")).resolve()!=path:_fail("V3_MODULE_CONFLICT")
        sys.path.insert(0,str(V3))
        dry=importlib.import_module("dry_run_d1")
        pilot=importlib.import_module("pilot_qwen_d1")
        for name in ("dry_run_d1","pilot_qwen_d1","phase3_policy","model_contracts","temporal_rules","cloud_policy"):
            if Path(sys.modules[name].__file__).resolve()!=V3/(name+".py"):_fail("V3_MODULE_CONFLICT")
        return dry,pilot
    except BridgeError:raise
    except Exception:_fail("V3_UNAVAILABLE")


def _error_code(exc,default):
    code=getattr(exc,"code",None)
    return code if type(code) is str and _SAFE_CODE.fullmatch(code) else default


def _prepare(envelope,now_ms,dry):
    """Private value contains claim token. Never log or return it to CLI."""
    try:
        wire=dry._decode(envelope)
        if type(wire) is not dict or set(wire)!={"task"}:_fail("ENVELOPE_INVALID")
        row=wire["task"]
        if row is None:return None,None,None
        if type(row) is not dict or set(row)!=dry.KEYS:_fail("CLAIM_INVALID")
        payload=row["payload"]
        if (type(payload) is not dict or set(payload)!={"schema","case"}
                or payload["schema"]!=SCHEMA or type(payload["case"]) is not str
                or payload["case"] not in CASES):
            _fail("FIXTURE_MISMATCH")
        case=payload["case"]
        if row["rota_solicitada"]!="local" or row["external_confirmed"] is not False:
            _fail("EXTERNAL_ROUTE_DENIED")
        expected=dry.make_fixture(case)["task"]
        if row["tipo"]!=expected["tipo"] or row["prompt"]!=expected["prompt"]:
            _fail("FIXTURE_MISMATCH")
        # Only substitute the trusted local fixture's own evidence/route.
        # IDs, claim token, status and timestamps remain actual exact wire
        # values; the dry-run validator independently verifies all of them.
        translated=dict(row,payload=expected["payload"],
                        rota_solicitada=expected["rota_solicitada"])
        normalized,verified_case=dry._validate_claim({"task":translated},now_ms)
        if verified_case!=case:_fail("FIXTURE_MISMATCH")
        return row,case,{"task":normalized}
    except BridgeError:raise
    except dry.DryRunError as exc:_fail(_error_code(exc,"CLAIM_INVALID"))
    except Exception:_fail("CLAIM_INVALID")


def _guarded_real_infer(request):
    """Prepared future one-shot adapter. Hard-disabled in P8."""
    if _REAL_LOCAL_MODEL_ENABLED is not True:_fail("MODEL_TRANSPORT_DISABLED")
    _,pilot=_verified_modules()
    # Existing validated streaming/thermal/profile/Job guard. No local path,
    # process args, model or route may originate from the queue claim.
    with pilot._streaming_transport() as transport:
        result=transport(request)
    if type(result) is not dict or result.get("model_executed") is not True:
        _fail("MODEL_OUTPUT_INVALID")
    return result


def _project(case,card,*,allow_real=False):
    result=card["result"]
    if card["status"]!="concluido" or card["review_ready"] is not True:
        _fail(_error_code(type("Err",(),{"code":card.get("error")})(),"RESULT_INVALID"))
    if any(card.get(key) is not False for key in ("execution_allowed","approval_granted","publication_allowed","queue_write_allowed","cloud_enabled")):
        _fail("RESULT_INVALID")
    real=card.get("model_executed")
    if type(real) is not bool or (real and not (case in MODEL_CASES and allow_real is True and _REAL_LOCAL_MODEL_ENABLED is True)):
        _fail("RESULT_INVALID")
    if case in MODEL_CASES and allow_real and not real:_fail("MODEL_OUTPUT_INVALID")
    if card.get("human_review_required") is not True:_fail("RESULT_INVALID")
    if case in MODEL_CASES:
        val=result["layer1"]["validation"]["result"]
        if val.get("validated") is not True or val.get("real_world_verified") is not False:
            _fail("RESULT_INVALID")
        value=val["value"]
    elif case=="TZ":
        val=result["layer2"]["inspections"]["timezone"]["result"]
        if val.get("status")!="known":_fail("RESULT_INVALID")
        value={"time":val["time_iso"],"target_zone":val["target_zone"]["original"]}
    elif case=="A05":
        val=result["layer2"]["inspections"]["agenda"]["result"]
        value={k:val[k] for k in ("status","can_assert_clear","possible_conflicts")}
    else:
        val=result["layer3"]["cloudProposal"]["result"]
        if val.get("status")!="not_executable" or val.get("cloud_enabled") is not False:
            _fail("RESULT_INVALID")
        value={k:val[k] for k in ("provider_candidate","execution_route","cost_ceiling_brl")}
    expected={
        "J01":{"produto":"Garrafa Sol","preco_centavos":None,"estoque":7},
        "J02":{"data_original":"05/06","data_iso":None,"horario":"08:30"},
        "TZ":{"time":"13:00","target_zone":"-03:00"},
        "A05":{"status":"unknown","can_assert_clear":False,"possible_conflicts":[{"a":1,"b":2,"reason":"interval_unresolved"}]},
        "CLOUD":{"provider_candidate":"chatgpt","execution_route":None,"cost_ceiling_brl":0},
        "CLOUD_DECISION":{"provider_candidate":"claude","execution_route":None,"cost_ceiling_brl":0},
    }
    if _canonical(value)!=_canonical(expected[case]):_fail("RESULT_INVALID")
    return {"schema":SCHEMA,"case":case,"review_ready":True,"human_review_required":True,
            "model_executed":real,"cloud_enabled":False,"execution_allowed":False,
            "approval_granted":False,"publication_allowed":False,"result":value}


class Bridge:
    """One offline claim per lifetime; no connection or real inference option.

    An explicit injected infer callback is for offline tests only. It must
    return model_executed=False, and cannot change trusted fixture evidence.
    """
    def __init__(self,*,clock=None,monotonic=None,infer=None):
        if infer is not None and not callable(infer):_fail("TEST_CALLBACK_INVALID")
        self._clock=clock if clock is not None else lambda:int(time.time()*1000)
        self._infer=infer
        self._monotonic=monotonic if monotonic is not None else time.monotonic
        self._anchor=None
        self._last_mono=None
        self._last_wall=0
        self._transport_used=False
        self._transport_lock=threading.Lock()
        self._lock=threading.Lock()
        self._consumed=False
        self._highwater=0

    def _now(self):
        wall=self._clock();mono=self._monotonic()
        if (type(wall) is not int or not 0<wall<=9007199254740991 or wall<self._last_wall
                or type(mono) not in (int,float) or not math.isfinite(mono)
                or self._last_mono is not None and mono<self._last_mono):
            _fail("CLOCK_INVALID")
        self._last_wall=wall;self._last_mono=mono
        if self._anchor is None:self._anchor=(wall,mono)
        now=max(wall,self._anchor[0]+int((mono-self._anchor[1])*1000),self._highwater)
        if now>9007199254740991:_fail("CLOCK_INVALID")
        self._highwater=now
        return now

    def _mock(self,request):
        if self._infer is None:
            return _guarded_real_infer(request)
        response=self._infer(request)
        if type(response) is not dict or response.get("model_executed") is not False:
            _fail("TEST_CALLBACK_INVALID")
        return response

    def run_once(self,envelope):
        """Offline direct entry point, no completion transport."""
        return self._run(envelope,None)

    def run_transport_once(self,transport):
        """Only this module's in-memory fake transport; no remote duck typing."""
        if type(transport) is not OfflineTransport:
            return {"mode":"offline_bridge_p8","status":"rejected","error":"REMOTE_TRANSPORT_DISABLED",
                    "remote_enabled":False,"review_ready":False,"completion_preview":None}
        if not self._transport_lock.acquire(blocking=False):
            return {"mode":"offline_bridge_p8","status":"rejected","error":"BUSY",
                    "remote_enabled":False,"review_ready":False,"completion_preview":None}
        try:
            if self._transport_used or self._consumed:
                return {"mode":"offline_bridge_p8","status":"rejected","error":"REPLAY_CONFLICT",
                        "remote_enabled":False,"review_ready":False,"completion_preview":None}
            self._transport_used=True
            try:envelope=transport.next()
            except BridgeError as exc:
                return {"mode":"offline_bridge_p8","status":"rejected","error":exc.code,
                        "remote_enabled":False,"review_ready":False,"completion_preview":None}
            return self._run(envelope,transport)
        finally:self._transport_lock.release()

    def _run(self,envelope,transport):
        """Return public, token-free offline result and simulated completion.
        Never submit any write or reveal raw model output/claim material.
        """
        public={"mode":"offline_bridge_p8","remote_enabled":False,"external_effects":False,
                "approval_granted":False,"publication_allowed":False,"queue_write_allowed":False,
                "model_executed":False,"review_ready":False,"completion_preview":None,
                "completion_fingerprint":None,"status":"rejected","error":None}
        if not self._lock.acquire(blocking=False):
            return dict(public,error="BUSY")
        try:
            if self._consumed:return dict(public,error="REPLAY_CONFLICT")
            dry,pilot=_verified_modules()
            now=self._now()
            row,case,translated=_prepare(envelope,now,dry)
            if row is None:return dict(public,status="idle")
            self._consumed=True
            # PilotQwen validates exact fixture and model output with
            # caller-independent trusted evidence; mock only, no fallback.
            try:
                def checked_mock(request):
                    instant=self._now()
                    _prepare({"task":row},instant,dry)
                    if row["lease_expires_at"]-instant<=75000:
                        _fail("LEASE_INSUFFICIENT")
                    return self._mock(request)
                with pilot.PilotQwen(checked_mock,now_ms=now) as pipe:
                    card=pipe.receive(translated)
                response=_project(case,card,allow_real=self._infer is None and _REAL_LOCAL_MODEL_ENABLED is True)
                status="concluido"
                error=None
            except Exception as exc:
                response=None;status="erro";error=_error_code(exc,"RESULT_INVALID")
                if error in ("LEASE_EXPIRED","LEASE_INSUFFICIENT","CLOCK_INVALID"):
                    _fail(error)
            # Fresh clock and exact lease validation after processing, *before*
            # constructing any completion; expired/rolled-back never complete.
            end=self._now()
            if end>=row["lease_expires_at"]:_fail("LEASE_EXPIRED")
            _prepare({"task":row},end,dry)
            completion={"id":row["id"],"claim_token":row["claim_token"],"status":status,
                        "modelo_usado":REAL_MODEL_LABEL if response and response["model_executed"] else MODEL_LABEL if case in MODEL_CASES else RULE_LABEL,
                        "resposta":_canonical(response) if response is not None else None,"erro":error}
            digest=_completion_digest(completion)
            safe={k:v for k,v in completion.items() if k!="claim_token"}
            if transport is not None:
                try:transport.complete(completion)
                except BridgeError as exc:return dict(public,status="rejected",error=exc.code)
            return dict(public,status=status,error=error,review_ready=status=="concluido",
                        model_executed=bool(response and response["model_executed"]),
                        completion_preview=safe,completion_fingerprint=digest)
        except BridgeError as exc:return dict(public,error=exc.code)
        except Exception:return dict(public,error="BRIDGE_UNAVAILABLE")
        finally:self._lock.release()


class OfflineTransport:
    """In-memory test fixture only. Never logs or persists a claim token."""
    def __init__(self,envelope,*,next_error=False,complete_error=False):
        self._envelope=envelope
        self._next_error=next_error
        self._complete_error=complete_error
        self._next_used=False
        self._completion_fingerprint=None
        self.next_calls=0
        self.complete_calls=0

    def next(self):
        self.next_calls+=1
        if self._next_used:_fail("REPLAY_CONFLICT")
        self._next_used=True
        if self._next_error:_fail("NEXT_UNAVAILABLE")
        return self._envelope

    def complete(self,body):
        self.complete_calls+=1
        if not self._next_used or self._completion_fingerprint is not None:_fail("REPLAY_CONFLICT")
        if self._complete_error:_fail("COMPLETE_UNAVAILABLE")
        if type(body) is not dict or set(body)!={"id","claim_token","status","modelo_usado","resposta","erro"}:
            _fail("COMPLETION_INVALID")
        dry,_=_verified_modules()
        wire=dry._decode(self._envelope)
        original=wire.get("task")
        if type(original) is not dict or body["id"]!=original.get("id") or body["claim_token"]!=original.get("claim_token"):
            _fail("COMPLETION_INVALID")
        self._completion_fingerprint=_completion_digest(body)
        # Caller cannot obtain token or a raw request via a public status.
        return {"receipt":self._completion_fingerprint}
