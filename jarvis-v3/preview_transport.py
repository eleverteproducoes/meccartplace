"""P10A: offline-only, J02 one-shot Preview transport candidate.

No live network, credentials, GPU or queue writes can be enabled by CLI/env.
The future HTTPS primitive is intentionally unreachable in this release.
"""
from __future__ import annotations
import hmac
import http.client
import json
import math
import re
import socket
import ssl
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0,str(Path(__file__).resolve().parent))
import bridge as b
PREVIEW = 'https://feature-control-theme.meccartplace.pages.dev'
HOST = 'feature-control-theme.meccartplace.pages.dev'
NEXT = '/api/jarvis/next'
COMPLETE = '/api/jarvis/complete'
CASE = 'J02'
SCHEMA = b.SCHEMA
_DEFAULT_EXPECTED = object()
BODY_LIMIT = 24_000  # exact J02 is much smaller; fail closed otherwise
TIMEOUT_SECONDS = 8
LEASE_RESERVE_MS = 75_000 + TIMEOUT_SECONDS * 1000 + 20_000
# Code-reviewed activation only; no env/CLI/task/transport can change this.
_REAL_NETWORK_ENABLED = False
_REAL_MODEL_ENABLED = False
_TOKEN = re.compile(r'[A-Za-z0-9_-]{32,256}\Z', re.ASCII)
_UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\Z', re.ASCII)
_FAKE_TOKEN = 'FAKE_ONLY_P10A_0123456789abcdefghijklmnopqrstuvwxyz'
_FAKE_WRONG_TOKEN = 'FAKE_WRONG_P10A_0123456789abcdefghijklmnopqrstuvwxyz'
TASK_ID = '11111111-1111-4111-8111-111111111111'
CLAIM_ID = '22222222-2222-4222-8222-222222222222'
SAFE_ERRORS = frozenset({
    'AUTH_INVALID', 'AUTH_DENIED', 'ORIGIN_DENIED', 'REQUEST_INVALID',
    'HTTP_UNAVAILABLE', 'HTTP_REDIRECT_DENIED', 'HTTP_STATUS_DENIED',
    'HTTP_TIMEOUT', 'HTTP_BODY_INVALID', 'HTTP_BODY_LIMIT',
    'CLAIM_INVALID', 'CLAIM_UNEXPECTED', 'FIXTURE_MISMATCH',
    'LEASE_EXPIRED', 'LEASE_INSUFFICIENT', 'CLOCK_INVALID',
    'REPLAY_CONFLICT', 'BUSY', 'COMPLETION_INVALID', 'CAS_CONFLICT',
    'RECEIPT_INVALID', 'MODEL_OUTPUT_INVALID', 'MODEL_TRANSPORT_DISABLED',
    'V3_UNAVAILABLE', 'V3_SOURCE_CHANGED', 'V3_PATH_INVALID', 'V3_MODULE_CONFLICT',
    'REAL_NETWORK_DISABLED', 'REAL_MODEL_DISABLED', 'RESULT_INVALID',
    'EXTERNAL_ROUTE_DENIED', 'PAYLOAD_LIMIT', 'ENVELOPE_INVALID',
    'MOCK_ONLY', 'PILOT_UNAVAILABLE',
})


class PilotError(ValueError):
    def __init__(self, code):
        self.code = code if type(code) is str and code in SAFE_ERRORS else 'PILOT_UNAVAILABLE'
        super().__init__(self.code)


def fail(code):
    raise PilotError(code)


def safe_code(exc, default='PILOT_UNAVAILABLE'):
    # Never echo exception messages, raw HTTP, Authorization, prompt or token.
    code = getattr(exc, 'code', None)
    return code if type(code) is str and code in SAFE_ERRORS else default


def origin(value):
    # Exact string, not prefix/normalized host. No port/path/userinfo/query.
    if type(value) is not str or value != PREVIEW:
        fail('ORIGIN_DENIED')
    return value


def token(value):
    if type(value) is not str or _TOKEN.fullmatch(value) is None or len(set(value)) < 12:
        fail('AUTH_INVALID')
    return value


def task_id(value):
    if type(value) is not str or _UUID.fullmatch(value) is None:
        fail('REQUEST_INVALID')
    return value


def encode(value):
    try:
        raw = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')
    except Exception:
        fail('HTTP_BODY_INVALID')
    if len(raw) > BODY_LIMIT:
        fail('HTTP_BODY_LIMIT')
    return raw


@dataclass(frozen=True, repr=False)
class Wire:
    origin: str
    method: str
    path: str
    authorization: str = field(repr=False)
    body: bytes | None = field(repr=False, default=None)
    expected_task_id: str | None = field(repr=False, default=None)

    @property
    def target(self):
        checked_wire(self)
        return self.path+'?expected_task_id='+self.expected_task_id if self.path==NEXT else self.path

    def headers(self):
        result = {'Authorization': self.authorization, 'Accept':'application/json',
                  'Accept-Encoding':'identity','Cache-Control':'no-store',
                  'Connection':'close'}
        if self.body is not None:
            result['Content-Type'] = 'application/json'
        return result


@dataclass(frozen=True, repr=False)
class Reply:
    status: int
    body: bytes = field(repr=False)
    content_type: str = 'application/json'
    encoding: str = ''


def request(base, credential, method, path, body=None, *, expected_id=_DEFAULT_EXPECTED):
    origin(base)
    token(credential)
    if (method,path) == ('GET',NEXT):
        if body is not None:
            fail('REQUEST_INVALID')
        # Compatibility for old offline fixture tests only; real sessions must
        # supply their explicitly approved expected_id. No unscoped GET wire.
        expected_id=TASK_ID if expected_id is _DEFAULT_EXPECTED else task_id(expected_id)
    elif (method,path) == ('POST',COMPLETE):
        if type(body) is not dict or expected_id is not _DEFAULT_EXPECTED:
            fail('REQUEST_INVALID')
        expected_id=None
    else:
        fail('REQUEST_INVALID')
    return Wire(base,method,path,'Bearer '+credential,encode(body) if body is not None else None,expected_id)


def checked_wire(wire):
    if type(wire) is not Wire:
        fail('REQUEST_INVALID')
    origin(wire.origin)
    if type(wire.authorization) is not str or not wire.authorization.startswith('Bearer '):
        fail('AUTH_INVALID')
    token(wire.authorization[7:])
    if (wire.method,wire.path)==('GET',NEXT):
        if wire.body is not None:
            fail('REQUEST_INVALID')
        task_id(wire.expected_task_id)
    elif (wire.method,wire.path)==('POST',COMPLETE):
        if wire.expected_task_id is not None:
            fail('REQUEST_INVALID')
        if type(wire.body) is not bytes or not 0 < len(wire.body) <= BODY_LIMIT:
            fail('HTTP_BODY_LIMIT')
    else:
        fail('REQUEST_INVALID')
    return wire


def _decode_reply(reply, dry):
    if type(reply) is not Reply or type(reply.status) is not int:
        fail('HTTP_BODY_INVALID')
    status=reply.status
    if 300 <= status < 400:
        fail('HTTP_REDIRECT_DENIED')
    if status in (401,403):
        fail('AUTH_DENIED')
    if status==409:
        fail('CAS_CONFLICT')
    if status != 200:
        fail('HTTP_STATUS_DENIED')
    if (type(reply.content_type) is not str or
        not re.fullmatch(r'application/json(?:\s*;\s*charset=utf-8)?',reply.content_type,re.I)
        or reply.encoding not in ('','identity')):
        fail('HTTP_BODY_INVALID')
    if type(reply.body) is not bytes or len(reply.body)>BODY_LIMIT:
        fail('HTTP_BODY_LIMIT')
    try:
        return dry._decode(reply.body)
    except Exception:
        fail('HTTP_BODY_INVALID')


def _claim_row(value, expected_id, now_ms, dry):
    try:
        row,case,_=b._prepare(value,now_ms,dry)
    except Exception as exc:
        fail(safe_code(exc,'CLAIM_INVALID'))
    if row is None:
        return None
    if case!=CASE or row['id']!=expected_id:
        fail('CLAIM_UNEXPECTED')
    if row['lease_expires_at']-now_ms<=LEASE_RESERVE_MS:
        fail('LEASE_INSUFFICIENT')
    return row


def _completion_body(row, preview, *, live, dry):
    # Only a validated exact J02 successful analysis. Other results never sent.
    if type(preview) is not dict or set(preview)!={'id','status','modelo_usado','resposta','erro'}:
        fail('COMPLETION_INVALID')
    if preview['id']!=row['id'] or preview['status']!='concluido' or preview['erro'] is not None:
        fail('COMPLETION_INVALID')
    expected_label=b.REAL_MODEL_LABEL if live else b.MODEL_LABEL
    if preview['modelo_usado']!=expected_label or type(preview['resposta']) is not str:
        fail('MODEL_OUTPUT_INVALID')
    wanted={
        'schema': SCHEMA,'case':CASE,'review_ready':True,'human_review_required':True,
        'model_executed':live,'cloud_enabled':False,'execution_allowed':False,
        'approval_granted':False,'publication_allowed':False,
        'result':{'data_original':'05/06','data_iso':None,'horario':'08:30'},
    }
    try:
        result=dry._decode(preview['resposta'])
    except Exception:
        fail('MODEL_OUTPUT_INVALID')
    # JSON canonical equality keeps True vs 1 and null distinctions.
    if b._canonical(result)!=b._canonical(wanted):
        fail('MODEL_OUTPUT_INVALID')
    return {'id':row['id'],'claim_token':row['claim_token'],'status':preview['status'],
            'modelo_usado':preview['modelo_usado'],'resposta':preview['resposta'],'erro':None}


def _check_receipt(value, row, completed, now_ms):
    # Actual /complete contract: {ok:true,task: public row}; no claim or hash.
    if type(value) is not dict or set(value)!={'ok','task'} or value['ok'] is not True:
        fail('RECEIPT_INVALID')
    public=value['task']
    if type(public) is not dict or set(public)!=(set(row)-{'claim_token'}):
        fail('RECEIPT_INVALID')
    fixed=('id','tipo','prompt','payload','rota_solicitada','external_confirmed',
           'created_at','claimed_at','attempts','lease_expires_at')
    if any(b._canonical(public[k])!=b._canonical(row[k]) for k in fixed):
        fail('RECEIPT_INVALID')
    if any(b._canonical(public[k])!=b._canonical(completed[k]) for k in ('status','modelo_usado','resposta','erro')):
        fail('RECEIPT_INVALID')
    done=public['completed_at']
    if (type(done) is not int or type(public['updated_at']) is not int
            or done!=public['updated_at'] or not row['claimed_at']<=done<row['lease_expires_at']
            or done>now_ms or public['lease_expired'] is not False):
        fail('RECEIPT_INVALID')
    # Local digest only. The actual service does not return a fingerprint.
    return b._completion_digest(completed)


def _hard_off():
    if _REAL_NETWORK_ENABLED is not True or _REAL_MODEL_ENABLED is not True:
        fail('REAL_NETWORK_DISABLED')
    # Additional independent hard stop: P8 next cannot atomically select J02.
    # Activation must replace this stop only after the approved server gate.
    fail('REAL_NETWORK_DISABLED')


def run_remote(*_args, **_kwargs):
    """No CLI/env input can activate an outbound connection in Phase 10A."""
    _hard_off()


def _future_https_child():
    """Dormant single-request HTTPS helper.

    Parent would launch a child for hard deadline incl. DNS, pipe credentials
    through stdin (never args/env), kill on timeout; no proxy or redirect.
    This entry point cannot currently reach any socket.
    """
    _hard_off()
    # Future code is reviewed before gate removal.
    connection=None
    try:
        raw=sys.stdin.buffer.read(BODY_LIMIT+1)
        if len(raw)>BODY_LIMIT:
            fail('HTTP_BODY_LIMIT')
        dry,_=b._verified_modules()
        job=dry._decode(raw)
        if type(job) is not dict or set(job)!={'origin','method','path','authorization','body','expected_task_id'}:
            fail('REQUEST_INVALID')
        wire=checked_wire(Wire(job['origin'],job['method'],job['path'],job['authorization'],
                               job['body'].encode('utf8') if job['body'] is not None else None,job['expected_task_id']))
        if wire.path==COMPLETE:
            payload=dry._decode(wire.body)
            if (type(payload) is not dict or set(payload)!={'id','claim_token','status','modelo_usado','resposta','erro'}
                    or not _UUID.fullmatch(payload['id']) or not _UUID.fullmatch(payload['claim_token'])):
                fail('COMPLETION_INVALID')
            _completion_body({'id':payload['id'],'claim_token':payload['claim_token']},
                             {k:v for k,v in payload.items() if k!='claim_token'},live=True,dry=dry)
        # http.client direct HTTPS only: never consults HTTP(S)_PROXY or
        # automatically follows Location. Verified TLS hostname and cert.
        connection=http.client.HTTPSConnection(HOST,443,timeout=TIMEOUT_SECONDS,
                                                context=ssl.create_default_context())
        connection.request(wire.method,wire.target,body=wire.body,headers=wire.headers())
        response=connection.getresponse()
        # Redirect/no-success bodies are deliberately never read.
        status=response.status
        if status != 200:
            result=Reply(status,b'')
        else:
            length=response.getheader('Content-Length')
            if length is not None and (not length.isascii() or not length.isdigit() or int(length)>BODY_LIMIT):
                fail('HTTP_BODY_LIMIT')
            body=response.read(BODY_LIMIT+1)
            if len(body)>BODY_LIMIT:
                fail('HTTP_BODY_LIMIT')
            result=Reply(status,body,response.getheader('Content-Type',''),response.getheader('Content-Encoding',''))
        # Private pipe only; no printing by parent of raw response.
        sys.stdout.write(json.dumps({'status':result.status,'body':result.body.decode('utf8'),
                                     'content_type':result.content_type,'encoding':result.encoding}))
    except Exception as exc:
        # child return to private pipe, fixed codes only
        code='HTTP_TIMEOUT' if isinstance(exc,(socket.timeout,TimeoutError)) else safe_code(exc,'HTTP_UNAVAILABLE')
        sys.stdout.write(json.dumps({'error':code}))
    finally:
        if connection is not None:
            connection.close()


def _future_exchange(wire):
    _hard_off()
    wire=checked_wire(wire)
    message=encode({'origin':wire.origin,'method':wire.method,'path':wire.path,
                    'authorization':wire.authorization,'body':wire.body.decode('utf8') if wire.body else None,
                    'expected_task_id':wire.expected_task_id})
    # Absolute child-process deadline includes connect/DNS/headers/body; no
    # retry even if a claim or completion might have been written remotely.
    try:
        child=subprocess.run([sys.executable,'-B',str(Path(__file__).resolve()),'--private-wire-child'],
                             input=message,capture_output=True,timeout=TIMEOUT_SECONDS,check=False)
    except subprocess.TimeoutExpired:
        fail('HTTP_TIMEOUT')
    except Exception:
        fail('HTTP_UNAVAILABLE')
    if child.returncode!=0 or len(child.stdout)>BODY_LIMIT*2+2048:
        fail('HTTP_UNAVAILABLE')
    try:
        answer=json.loads(child.stdout)
        if type(answer) is not dict:
            fail('HTTP_BODY_INVALID')
        if set(answer)=={'error'}:
            fail(answer['error'])
        if set(answer)!={'status','body','content_type','encoding'}:
            fail('HTTP_BODY_INVALID')
        return Reply(answer['status'],answer['body'].encode('utf8'),answer['content_type'],answer['encoding'])
    except PilotError:
        raise
    except Exception:
        fail('HTTP_BODY_INVALID')


class FakePeer:
    """In-memory no-socket simulation; private synthetic credentials only."""
    def __init__(self, envelope, dry, *, next_reply=None, complete_reply=None,
                 next_error=None, complete_error=None, secret=_FAKE_TOKEN):
        self._wire=encode(envelope)
        self._dry=dry
        self._next_reply=next_reply
        self._complete_reply=complete_reply
        self._next_error=next_error
        self._complete_error=complete_error
        self._secret=token(secret)
        self.next_calls=0
        self.complete_calls=0
        self._consumed=False
        self._closed=False
        self._fingerprint=None

    def exchange(self, wire):
        checked_wire(wire)
        if not hmac.compare_digest(wire.authorization,'Bearer '+self._secret):
            return Reply(401,b'')
        if wire.path==NEXT:
            self.next_calls+=1
            if self._consumed:
                return Reply(409,b'')
            self._consumed=True
            if self._next_error is not None:
                raise self._next_error
            return self._next_reply if self._next_reply is not None else Reply(200,self._wire)
        self.complete_calls+=1
        if not self._consumed or self._closed:
            return Reply(409,b'')
        self._closed=True
        if self._complete_error is not None:
            raise self._complete_error
        try:
            row=self._dry._decode(self._wire)['task']
            submitted=self._dry._decode(wire.body)
            if row is None or submitted['claim_token']!=row['claim_token']:
                return Reply(409,b'')
            completed=_completion_body(row,{k:v for k,v in submitted.items() if k!='claim_token'},live=False,dry=self._dry)
            if b._canonical(completed)!=b._canonical(submitted):
                return Reply(409,b'')
            self._fingerprint=b._completion_digest(completed)
            public={k:v for k,v in row.items() if k!='claim_token'}
            public.update({k:completed[k] for k in ('status','modelo_usado','resposta','erro')})
            public.update(updated_at=row['claimed_at'],completed_at=row['claimed_at'],lease_expired=False)
            return self._complete_reply if self._complete_reply is not None else Reply(200,encode({'ok':True,'task':public}))
        except Exception:
            return Reply(409,b'')


def _fake_infer(dry):
    def infer(_request):
        return {'raw':dry.fixture_model_output(CASE),'done_reason':'stop','latency_ms':1,
                'samples':[],'model_executed':False,'ttft_ms':1,'cold':True}
    return infer


def _safe_result(status='rejected', error=None, *, review_ready=False, digest=None,
                 completed=False):
    return {'mode':'p10a_offline_mock','remote_enabled':False,'network_executed':False,
            'model_executed':False,'cloud_enabled':False,'cost_ceiling_brl':0,
            'execution_allowed':False,'approval_granted':False,'publication_allowed':False,
            'queue_write_allowed':False,'human_review_required':True,'status':status,
            'review_ready':review_ready,'simulated_completion_verified':completed,
            'local_completion_fingerprint':digest,'error':error}


class PilotSession:
    """Single use in this process; no polling, retries or remote path."""
    def __init__(self, *, clock=None, monotonic=None):
        self._clock=clock if clock is not None else lambda:int(time.time()*1000)
        self._mono=monotonic if monotonic is not None else time.monotonic
        self._lock=threading.Lock()
        self._used=False

    def _exchange(self, peer, wire, dry):
        start=self._mono()
        try:
            reply=peer.exchange(wire)
        except (TimeoutError,socket.timeout):
            fail('HTTP_TIMEOUT')
        except Exception:
            fail('HTTP_UNAVAILABLE')
        end=self._mono()
        if (type(start) not in (int,float) or type(end) not in (int,float)
                or not math.isfinite(start) or not math.isfinite(end) or end<start):
            fail('CLOCK_INVALID')
        if end-start>=TIMEOUT_SECONDS:
            fail('HTTP_TIMEOUT')
        return _decode_reply(reply,dry)

    def run_mock(self, peer, *, expected_id=TASK_ID, base=PREVIEW, credential=_FAKE_TOKEN):
        if not self._lock.acquire(blocking=False):
            return _safe_result(error='BUSY')
        try:
            if self._used:
                fail('REPLAY_CONFLICT')
            self._used=True  # even auth error/idle/timeout consumes session
            if type(peer) is not FakePeer:
                fail('MOCK_ONLY')
            origin(base)
            task_id(expected_id)
            token(credential)
            dry,_=b._verified_modules()
            bridge=b.Bridge(clock=self._clock,monotonic=self._mono,infer=_fake_infer(dry))
            now=bridge._now()
            claimed=self._exchange(peer,request(base,credential,'GET',NEXT,expected_id=expected_id),dry)
            row=_claim_row(claimed,expected_id,bridge._now(),dry)
            if row is None:
                return _safe_result(status='idle')
            result=bridge.run_once({'task':row})
            if result['status']!='concluido' or result['model_executed'] is not False or result['review_ready'] is not True:
                fail(result.get('error') or 'RESULT_INVALID')
            completed=_completion_body(row,result['completion_preview'],live=False,dry=dry)
            current=bridge._now()
            if current>=row['lease_expires_at']:
                fail('LEASE_EXPIRED')
            if row['lease_expires_at']-current<=TIMEOUT_SECONDS*1000+20_000:
                fail('LEASE_INSUFFICIENT')
            b._prepare({'task':row},current,dry)
            receipt=self._exchange(peer,request(base,credential,'POST',COMPLETE,completed),dry)
            end=bridge._now()
            if end>=row['lease_expires_at']:
                fail('LEASE_EXPIRED')
            digest=_check_receipt(receipt,row,completed,end)
            if digest!=result['completion_fingerprint']:
                fail('RECEIPT_INVALID')
            return _safe_result(status='concluido',review_ready=True,digest=digest,completed=True)
        except Exception as exc:
            return _safe_result(error=safe_code(exc))
        finally:
            self._lock.release()


def mock_demo():
    dry,_=b._verified_modules()
    now=dry.FIXTURE_NOW
    envelope=dry.make_fixture(CASE,now_ms=now,id=TASK_ID,claim_token=CLAIM_ID)
    envelope['task']['payload']={'schema':SCHEMA,'case':CASE}
    peer=FakePeer(envelope,dry)
    return PilotSession(clock=lambda:now,monotonic=lambda:0).run_mock(peer)


def main():
    args=sys.argv[1:]
    # Unknown argv could accidentally contain a token; never echo it.
    if args==['--private-wire-child']:
        try:
            _future_https_child()
        except PilotError:
            print('{"error":"REAL_NETWORK_DISABLED"}')
        return 2
    if args!=['--mock-demo']:
        print(json.dumps(_safe_result(error='REAL_NETWORK_DISABLED')))
        return 2
    try:
        result=mock_demo()
    except Exception:
        result=_safe_result(error='PILOT_UNAVAILABLE')
    print(json.dumps(result,sort_keys=True,ensure_ascii=False))
    return 0 if result['simulated_completion_verified'] else 1


if __name__=='__main__':
    raise SystemExit(main())
