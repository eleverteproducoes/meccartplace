// The admin middleware owns both public and signed-in phases of WebAuthn.
// Keep a concrete Pages route so /admin/passkey is routed even without a static asset.
export function onRequest() {
  return new Response(null, {status:404});
}
