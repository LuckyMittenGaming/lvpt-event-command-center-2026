import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  REVIEW_COOKIE_NAME, createReviewSession, verifyReviewSession
} from '../lib/sms-review-session.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const key = randomBytes(32);
const token = `owner-device-token-${'x'.repeat(40)}`;
const hash = createHash('sha256').update(token, 'utf8').digest('hex');
const host = 'lvpt-event-command-center-2026.vercel.app';
const baseUrl = `https://${host}/api/sync/owner-session`;

function loadRoute(envOverrides = {}) {
  const source = readFileSync(join(root, 'app/api/sync/owner-session/route.ts'), 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;

  const env = {
    LVPT_SMS_STAGING_DATA_KEY_BASE64: key.toString('base64'),
    LVPT_SMS_STAGING_TOKEN_SHA256: hash,
    VERCEL_ENV: 'production',
    ...envOverrides
  };

  function keyBytes() {
    try {
      const decoded = Buffer.from(env.LVPT_SMS_STAGING_DATA_KEY_BASE64 || '', 'base64');
      return decoded.length === 32 ? decoded : null;
    } catch {
      return null;
    }
  }

  function ownerSessionConfigured() {
    return Boolean(keyBytes() && /^[a-f0-9]{64}$/i.test(env.LVPT_SMS_STAGING_TOKEN_SHA256 || ''));
  }

  function authorized(request) {
    const expected = env.LVPT_SMS_STAGING_TOKEN_SHA256 || '';
    const supplied = request.headers.get('x-lvpt-sms-sync-token') || '';
    if (!/^[a-f0-9]{64}$/i.test(expected) || supplied.length < 32 || supplied.length > 256) return false;
    const actual = createHash('sha256').update(supplied, 'utf8').digest();
    const want = Buffer.from(expected, 'hex');
    return actual.length === want.length && actual.equals(want);
  }

  function jsonNoStore(data, status) {
    return Response.json(data, {
      status,
      headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' }
    });
  }

  function requestHost(request) {
    return new URL(request.url).host.toLowerCase();
  }

  function cookieValue(request) {
    const cookies = (request.headers.get('cookie') || '').split(';');
    const match = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${REVIEW_COOKIE_NAME}=`));
    return match ? match.slice(REVIEW_COOKIE_NAME.length + 1) : '';
  }

  function hasReviewSession(request) {
    const sessionKey = keyBytes();
    if (!sessionKey) return false;
    return verifyReviewSession(cookieValue(request), sessionKey, env.LVPT_SMS_STAGING_TOKEN_SHA256 || '', requestHost(request));
  }

  function makeReviewSessionCookie(request) {
    const sessionKey = keyBytes();
    if (!sessionKey) throw new Error('Review session encryption not configured');
    const value = createReviewSession(sessionKey, env.LVPT_SMS_STAGING_TOKEN_SHA256 || '', requestHost(request));
    return `${REVIEW_COOKIE_NAME}=${value}; Path=/; Max-Age=604800; Secure; HttpOnly; SameSite=Strict`;
  }

  function clearedReviewSessionCookie() {
    return `${REVIEW_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=Strict`;
  }

  function allowedReviewMutation(request) {
    const origin = request.headers.get('origin');
    if (!origin) return false;
    try {
      const expected = new URL(request.url);
      const provided = new URL(origin);
      return expected.protocol === 'https:' && provided.protocol === 'https:' &&
        provided.origin === expected.origin;
    } catch {
      return false;
    }
  }

  const mod = { exports: {} };
  vm.runInNewContext(js, {
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (id === '../../sms/staging/_lib') {
        return { authorized, jsonNoStore, ownerSessionConfigured };
      }
      if (id === '../../sms/staging/_review-auth') {
        return {
          allowedReviewMutation,
          clearedReviewSessionCookie,
          hasReviewSession,
          makeReviewSessionCookie
        };
      }
      throw new Error(`Unexpected import ${id}`);
    },
    Response,
    Request,
    URL,
    Buffer,
    console,
    process: { env }
  }, { filename: 'owner-session.route.mock.cjs', timeout: 2000 });

  return mod.exports;
}

async function postToken(handlers, body, headers = {}) {
  const response = await handlers.POST(new Request(baseUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: `https://${host}`,
      ...headers
    },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  }));
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json, cookie: response.headers.get('set-cookie') || '' };
}

// --- Production: valid token sets the same HttpOnly review cookie ---
{
  const handlers = loadRoute({ VERCEL_ENV: 'production' });
  const result = await postToken(handlers, { token });
  assert.equal(result.status, 200);
  assert.equal(result.json.ok, true);
  assert.equal(result.json.authenticated, true);
  assert.match(result.cookie, new RegExp(`^${REVIEW_COOKIE_NAME}=`));
  assert.match(result.cookie, /HttpOnly/i);
  assert.match(result.cookie, /Secure/i);
  assert.match(result.cookie, /SameSite=Strict/i);
  const value = result.cookie.split(';')[0].slice(REVIEW_COOKIE_NAME.length + 1);
  assert.equal(verifyReviewSession(value, key, hash, host), true);
}

// --- Invalid token → 401 ---
{
  const handlers = loadRoute({ VERCEL_ENV: 'production' });
  const result = await postToken(handlers, { token: `wrong-device-token-${'y'.repeat(40)}` });
  assert.equal(result.status, 401);
  assert.equal(result.json.ok, false);
  assert.equal(result.json.reason, 'invalid_credentials');
  assert.equal(result.cookie, '');
}

// --- Missing env → 503 ---
{
  const handlers = loadRoute({
    VERCEL_ENV: 'production',
    LVPT_SMS_STAGING_DATA_KEY_BASE64: '',
    LVPT_SMS_STAGING_TOKEN_SHA256: ''
  });
  const result = await postToken(handlers, { token });
  assert.equal(result.status, 503);
  assert.equal(result.json.ok, false);
  assert.equal(result.json.reason, 'owner_session_unconfigured');
  assert.equal(result.cookie, '');
}

// --- DELETE clears cookie on Production ---
{
  const handlers = loadRoute({ VERCEL_ENV: 'production' });
  const response = await handlers.DELETE(new Request(baseUrl, {
    method: 'DELETE',
    headers: { origin: `https://${host}` }
  }));
  const json = await response.json();
  assert.equal(response.status, 200);
  assert.equal(json.authenticated, false);
  assert.match(response.headers.get('set-cookie') || '', /Max-Age=0/);
}

// --- Static: production SMS staging mutation/read paths stay blocked ---
const conversations = readFileSync(join(root, 'app/api/sms/staging/conversations/route.ts'), 'utf8');
assert.match(conversations, /VERCEL_ENV\s*===\s*'production'/);
assert.match(conversations, /production_ingest_disabled|productionBlocked/);

const ingest = readFileSync(join(root, 'app/api/sms/staging/ingest/route.ts'), 'utf8');
assert.match(ingest, /VERCEL_ENV\s*===\s*'production'/);
assert.match(ingest, /production_ingest_disabled/);

const rcsCollector = readFileSync(join(root, 'app/api/sms/staging/rcs-collector/route.ts'), 'utf8');
assert.match(rcsCollector, /VERCEL_ENV\s*===\s*'production'/);

const replySend = readFileSync(join(root, 'app/api/sms/staging/reply-send/route.ts'), 'utf8');
assert.match(replySend, /VERCEL_ENV\s*===\s*'production'/);

const ownerRoute = readFileSync(join(root, 'app/api/sync/owner-session/route.ts'), 'utf8');
assert.match(ownerRoute, /makeReviewSessionCookie/);
assert.match(ownerRoute, /ownerSessionConfigured/);
assert.match(ownerRoute, /authorized\(/);
assert.doesNotMatch(ownerRoute, /VERCEL_ENV\s*===\s*'production'/);
assert.doesNotMatch(ownerRoute, /\bready\(\)/);

const hub = readFileSync(join(root, 'public/v2/js/unified-hub.js'), 'utf8');
assert.match(hub, /\/api\/sync\/owner-session/);
assert.match(hub, /lvptOpenOwnerSignIn|ownerSignInDialog/);
assert.doesNotMatch(hub, /href="\/sms-review\/index\.html">Owner sign-in</);

console.log('Owner session route tests passed.');
