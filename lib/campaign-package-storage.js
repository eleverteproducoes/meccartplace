// Small, private Storage adapter. Never call Storage using a browser/local sync secret.
const PREFIX = '/storage/v1';
const PROJECT_HOST = /^[a-z0-9]{20}\.supabase\.co$/;
const BUCKET = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const PATH = /^packages\/[a-z0-9][a-z0-9_-]{0,127}\/(feed\.(?:jpe?g|png)|story\.(?:mp4|png)|reel\.mp4)$/;
const SECRET = /^sb_secret_[A-Za-z0-9_-]{12,}$/;
const TOKEN = /^[A-Za-z0-9._~-]{1,4096}$/;
const FILE_BYTES = 6 * 1024 * 1024;
const READ_TTL_MAX = 900;
const HASH = /^[a-f0-9]{64}$/i;
const RANGE = /^bytes=(?:\d{1,8}-\d{0,8}|-\d{1,8})$/i;

export const CAMPAIGN_UPLOAD_WINDOW_MS = 2 * 60 * 60 * 1000;

class CampaignStorageError extends Error {
  constructor(code, status = 503) {
    super('Armazenamento de campanha indisponível.');
    this.name = 'CampaignStorageError';
    this.code = code;
    this.status = status;
  }
}

function pathInfo(path) {
  const file = typeof path === 'string' && PATH.exec(path)?.[1];
  if (!file) throw new CampaignStorageError('invalid_path', 400);
  return { mime: file.endsWith('.mp4') ? 'video/mp4' : file.endsWith('.png') ? 'image/png' : 'image/jpeg' };
}

function cancel(body) {
  // Cancellation is advisory; do not block abort handling on an errored upstream.
  try { body?.cancel().catch(() => {}); } catch {}
}

async function readSmall(response, limit) {
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  // Bounded memory even when Storage returns a missing, wrong or compressed length.
  const bytes = new Uint8Array(limit);
  let offset = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return bytes.subarray(0, offset);
      if (offset + chunk.value.byteLength > limit) {
        reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
  } catch {
    throw new CampaignStorageError('upstream_body');
  } finally {
    reader.releaseLock();
  }
}

async function jsonSmall(response, limit = 8192) {
  const bytes = await readSmall(response, limit);
  try { return bytes && JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

function mediaMime(response) {
  return response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
}

function isMissing(data) {
  // Older Storage versions use HTTP 400 with an object-level status of 404.
  return !!data && (
    data.error === 'NoSuchKey' || data.code === 'NoSuchKey' ||
    (String(data.statusCode) === '404' &&
      /^(?:object|resource) not found$/i.test(String(data.message)))
  );
}

// Keep the Workers runtime receiver; calling a detached native fetch can throw.
export function campaignStorage(env, fetchImpl = (...args) => globalThis.fetch(...args)) {
  let project;
  try { project = new URL(env?.SUPABASE_URL?.trim?.()); } catch {}
  const bucket = env?.SUPABASE_STORAGE_BUCKET?.trim?.();
  const secret = env?.SUPABASE_SECRET_KEY?.trim?.();
  if (!project || project.protocol !== 'https:' || !PROJECT_HOST.test(project.hostname) ||
      project.username || project.password || project.port || project.pathname !== '/' ||
      project.search || project.hash || typeof bucket !== 'string' || !BUCKET.test(bucket) ||
      typeof secret !== 'string' || !SECRET.test(secret)) {
    throw new CampaignStorageError('storage_config');
  }

  const key = path => {
    pathInfo(path);
    return bucket + '/' + path;
  };

  async function request(path, method, body, extra = {}, timeout = 12_000) {
    const headers = { apikey: secret, ...extra };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeout);
    try {
      return await fetchImpl(project.origin + PREFIX + path, {
        method, headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'manual', signal: abort.signal,
      });
    } catch (cause) {
      const error = new CampaignStorageError('storage_network');
      const message = typeof cause?.message === 'string' ? cause.message : '';
      error.networkReason = abort.signal.aborted ? 'timeout' :
        /illegal invocation|this reference/i.test(message) ? 'runtime_invocation' :
        /dns|resolve|enotfound/i.test(message) ? 'dns' :
        /tls|certificate/i.test(message) ? 'tls' :
        /internal error/i.test(message) ? 'runtime_internal' : 'request_failed';
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  // The SDK receives paths such as /object/upload/sign/<bucket>/<path>?token=...
  // Deny redirects/foreign origins and any server response that changes the object.
  function signedUrl(raw, expected) {
    if (typeof raw !== 'string' || raw.length > 8192 || /[\s\\]/.test(raw) || raw.startsWith('//')) {
      throw new CampaignStorageError('storage_signature');
    }
    if (raw.startsWith('/object/')) raw = PREFIX + raw;
    let url;
    try { url = new URL(raw, project.origin); } catch {}
    if (!url || url.origin !== project.origin || url.username || url.password || url.hash ||
        url.pathname !== PREFIX + expected || [...url.searchParams.keys()].length !== 1 ||
        !TOKEN.test(url.searchParams.get('token') || '')) {
      throw new CampaignStorageError('storage_signature');
    }
    return url.href;
  }

  // For static creatives validate that the bytes have the PNG signature and
  // an IHDR of the exact format dimensions. Existing packages remain unchanged.
  function matchesPngHeader(bytes, width, height) {
    if (bytes.byteLength<33||!bytes.subarray(0,8).every((x,i)=>x===[137,80,78,71,13,10,26,10][i])) return false;
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    return v.getUint32(8)===13 && v.getUint32(12)===0x49484452 &&
      v.getUint32(16)===width && v.getUint32(20)===height;
  }

  async function verify(path, expected) {
    const { mime } = pathInfo(path);
    if (!expected || !Number.isSafeInteger(expected.size) || expected.size <= 0 ||
        expected.size > FILE_BYTES || expected.type !== mime ||
        typeof expected.sha256 !== 'string' || !HASH.test(expected.sha256)) return false;

    const response = await request('/object/authenticated/' + key(path), 'GET');
    if (response.status === 404 || (response.status === 400 && isMissing(await jsonSmall(response)))) {
      cancel(response.body);
      return false;
    }
    if (response.status !== 200) {
      cancel(response.body);
      throw new CampaignStorageError('storage_verify');
    }
    if (mediaMime(response) !== mime || (response.headers.has('content-length') &&
        Number(response.headers.get('content-length')) !== expected.size)) {
      cancel(response.body);
      return false;
    }
    const bytes = await readSmall(response, expected.size);
    if (!bytes || bytes.byteLength !== expected.size) return false;
    if (expected.width!==undefined||expected.height!==undefined) {
      if(mime!=='image/png'||!Number.isInteger(expected.width)||!Number.isInteger(expected.height)||
        !matchesPngHeader(bytes,expected.width,expected.height))return false;
    }
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === expected.sha256.toLowerCase();
  }

  async function checkPresent(path) {
    const response = await request('/object/authenticated/' + key(path), 'GET', undefined, { Range: 'bytes=0-0' });
    const missing = response.status === 404 || (response.status === 400 && isMissing(await jsonSmall(response)));
    cancel(response.body);
    if (missing) return false;
    if (response.status === 200 || response.status === 206) return true;
    throw new CampaignStorageError('storage_presence');
  }

  return {
    async checkBucket() {
      const response = await request('/bucket/' + bucket, 'GET');
      if (!response.ok) {
        cancel(response.body);
        const error=new CampaignStorageError('storage_bucket_unreachable');
        error.upstreamStatus=response.status;
        throw error;
      }
      const data = await jsonSmall(response);
      const limits = data?.allowed_mime_types;
      const cap = data?.file_size_limit;
      if (data?.id !== bucket || data?.public !== false || !Number.isSafeInteger(cap) || cap < 6_000_000 ||
        cap > FILE_BYTES || !Array.isArray(limits) || limits.length !== 3 ||
        !['image/jpeg','image/png','video/mp4'].every(x => limits.includes(x))) {
        throw new CampaignStorageError('storage_bucket_policy');
      }
      return { private: true, limitBytes: cap };
    },
    async signUpload(path) {
      const route = '/object/upload/sign/' + key(path);
      // The 2h provider lifetime is fixed; the application reservation may be shorter.
      const response = await request(route, 'POST', {}, { 'x-upsert': 'false' });
      if (!response.ok) {
        cancel(response.body);
        throw new CampaignStorageError('storage_upload_sign');
      }
      return { url: signedUrl((await jsonSmall(response))?.url, route) };
    },

    async signRead(path, seconds = 300) {
      if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > READ_TTL_MAX) {
        throw new CampaignStorageError('invalid_read_ttl', 400);
      }
      const route = '/object/sign/' + key(path);
      const response = await request(route, 'POST', { expiresIn: seconds });
      if (!response.ok) {
        cancel(response.body);
        throw new CampaignStorageError('storage_read_sign');
      }
      const data = await jsonSmall(response);
      return signedUrl(data?.signedURL ?? data?.signedUrl, route);
    },

    async openRead(path, range) {
      const { mime } = pathInfo(path);
      if (range != null && (typeof range !== 'string' || !RANGE.test(range))) {
        throw new CampaignStorageError('invalid_range', 416);
      }
      const response = await request('/object/authenticated/' + key(path), 'GET', undefined,
        range ? { Range: range } : {});
      if (response.status === 404 || (response.status === 400 && isMissing(await jsonSmall(response)))) {
        cancel(response.body);
        return new Response(null, { status: 404 });
      }
      if (response.status === 416) {
        cancel(response.body);
        return new Response(null, { status: 416 });
      }
      if (![200, 206].includes(response.status) || mediaMime(response) !== mime || !response.body) {
        cancel(response.body);
        throw new CampaignStorageError('storage_read');
      }
      const headers = {
        'Content-Type': mime, 'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
      };
      for (const name of ['Content-Length', 'Content-Range', 'Accept-Ranges']) {
        const value = response.headers.get(name);
        if (value != null) headers[name] = value;
      }
      return new Response(response.body, { status: response.status, headers });
    },

    async remove(paths) {
      if (!Array.isArray(paths) || paths.length > 30) throw new CampaignStorageError('invalid_paths', 400);
      const unique = [...new Set(paths)];
      for (const path of unique) pathInfo(path);
      if (!unique.length) return true;
      const response = await request('/object/' + bucket, 'DELETE', { prefixes: unique });
      if (!response.ok) {
        cancel(response.body);
        throw new CampaignStorageError('storage_delete');
      }
      const removed = await jsonSmall(response, 32_768);
      if (!Array.isArray(removed)) throw new CampaignStorageError('storage_delete');

      // Supabase's bulk delete omits absent objects. Confirm omission with a
      // bounded authenticated GET, not by assuming a partial response is success.
      const names = new Set(removed.map(row => row?.name).filter(Boolean));
      for (const path of unique) {
        if (names.has(path)) continue;
        if (await checkPresent(path)) throw new CampaignStorageError('storage_delete_incomplete');
      }
      return true;
    },
    verify,
    checkPresent,
  };
}
