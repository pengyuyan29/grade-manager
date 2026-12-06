'use strict';
const net = require('node:net');
const { isIP } = net;

const ORIGIN = 'https://challenges.cloudflare.com';
const siteKey = () => (process.env.CF_TURNSTILE_SITEKEY || '').trim();
const secretKey = () => (process.env.CF_TURNSTILE_SECRETKEY || '').trim();

function enabled() {
  return Boolean(siteKey() && secretKey());
}

async function verify(token, ip) {
  if (!token) throw Object.assign(new Error('请先完成人机验证'), { status: 400 });
  if (typeof token !== 'string' || token.length > 2048) {
    throw Object.assign(new Error('人机验证票据无效，请重试'), { status: 400 });
  }

  const body = new URLSearchParams({ secret: secretKey(), response: token });
  if (isIP(ip)) body.set('remoteip', ip);

  // Node fetch uses the process-wide family selection timer. Keep dual stack,
  // but allow a slow first TCP handshake before advancing to the next address.
  if (net.getDefaultAutoSelectFamilyAttemptTimeout?.() < 2500) {
    net.setDefaultAutoSelectFamilyAttemptTimeout(2500);
  }
  let result, stage = 'transport';
  const started = Date.now();
  try {
    const response = await fetch(`${ORIGIN}/turnstile/v0/siteverify`, {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      stage = `HTTP ${response.status}`;
      throw new Error();
    }
    stage = 'invalid JSON';
    result = await response.json();
  } catch (err) {
    const code = err?.cause?.code;
    if (err?.name === 'TimeoutError') stage = 'deadline';
    else if (stage === 'transport' && typeof code === 'string' && /^[A-Z_0-9]{1,40}$/.test(code)) stage += ` ${code}`;
    throw Object.assign(new Error(`Siteverify: ${stage} after ${Date.now() - started}ms`), { status: 503 });
  }

  if (result?.success === true) return;
  const codes = result?.['error-codes'];
  const serviceError = ['internal-error', 'missing-input-secret', 'invalid-input-secret']
    .find((code) => Array.isArray(codes) && codes.includes(code));
  if (result?.success !== false || serviceError) {
    throw Object.assign(new Error(`Siteverify: ${serviceError || 'unexpected response'}`), { status: 503 });
  }
  throw Object.assign(new Error('人机验证未通过，请重试'), { status: 400 });
}

module.exports = { ORIGIN, enabled, siteKey, verify };
