import { authorized, jsonNoStore, ownerSessionConfigured } from '../../sms/staging/_lib';
import {
  allowedReviewMutation, clearedReviewSessionCookie,
  hasReviewSession, makeReviewSessionCookie
} from '../../sms/staging/_review-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Production-safe owner sign-in for the V2 Command Center.
 * Mints the same HttpOnly `__Host-lvpt-sms-review` cookie used by
 * operating-picture, action-inbox, and event-override.
 * Does not unlock SMS staging ingest/conversations (those stay production-blocked).
 */
function sessionResponse(data: unknown, status: number, cookie?: string): Response {
  const response = jsonNoStore(data, status);
  if (cookie) response.headers.set('Set-Cookie', cookie);
  response.headers.set('Vary', 'Cookie');
  return response;
}

/** Check whether this browser already has a valid owner review session. */
export async function GET(request: Request) {
  if (!ownerSessionConfigured()) {
    return sessionResponse({ ok: false, reason: 'owner_session_unconfigured' }, 503);
  }
  return sessionResponse({ ok: true, authenticated: hasReviewSession(request) }, 200);
}

/** Exchange the manually entered owner Device Token for the signed review cookie. */
export async function POST(request: Request) {
  if (!ownerSessionConfigured()) {
    return sessionResponse({ ok: false, reason: 'owner_session_unconfigured' }, 503);
  }
  if (!allowedReviewMutation(request)) {
    return sessionResponse({ ok: false, reason: 'same_origin_required' }, 403);
  }
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) {
    return sessionResponse({ ok: false, reason: 'json_required' }, 415);
  }
  if (Number(request.headers.get('content-length') || 0) > 2048) {
    return sessionResponse({ ok: false, reason: 'payload_too_large' }, 413);
  }
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 2048) {
      return sessionResponse({ ok: false, reason: 'payload_too_large' }, 413);
    }
    const payload = JSON.parse(raw) as { token?: unknown };
    const token = payload?.token;
    if (typeof token !== 'string' || token.length < 32 || token.length > 256) {
      return sessionResponse({ ok: false, reason: 'invalid_credentials' }, 401);
    }

    // Token is never stored: only its SHA-256 is compared in constant time.
    const verificationRequest = new Request(request.url, {
      headers: { 'x-lvpt-sms-sync-token': token }
    });
    if (!authorized(verificationRequest)) {
      return sessionResponse({ ok: false, reason: 'invalid_credentials' }, 401);
    }
    return sessionResponse(
      { ok: true, authenticated: true, expiresInSeconds: 604800 },
      200,
      makeReviewSessionCookie(request)
    );
  } catch {
    return sessionResponse({ ok: false, reason: 'login_failed' }, 400);
  }
}

/** Clear the owner review cookie. Does not touch Android sync or Vercel SSO. */
export async function DELETE(request: Request) {
  if (!allowedReviewMutation(request)) {
    return sessionResponse({ ok: false, reason: 'same_origin_required' }, 403);
  }
  return sessionResponse({ ok: true, authenticated: false }, 200, clearedReviewSessionCookie());
}
