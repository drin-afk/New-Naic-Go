const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-ray',
  'cf-visitor',
  'x-forwarded-host',
  'x-forwarded-for',
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function jsonError(status, message) {
  return new Response(JSON.stringify({ success: false, message }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function parseApiOrigin(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp = parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (!isHttps && !isLocalHttp) return null;
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return null;
  }
  return parsed.origin;
}

export async function onRequest(context) {
  const apiOrigin = parseApiOrigin(context.env?.API_ORIGIN);
  if (!apiOrigin) {
    return jsonError(503, 'API proxy is not configured.');
  }

  const incomingUrl = new URL(context.request.url);
  if (!incomingUrl.pathname.startsWith('/api/') && incomingUrl.pathname !== '/api') {
    return jsonError(404, 'Endpoint not found.');
  }

  const targetUrl = `${apiOrigin}${incomingUrl.pathname}${incomingUrl.search}`;
  const forwardHeaders = new Headers();
  for (const [key, value] of context.request.headers.entries()) {
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) {
      forwardHeaders.append(key, value);
    }
  }

  const clientIp = context.request.headers.get('cf-connecting-ip');
  if (clientIp) {
    forwardHeaders.set('x-forwarded-for', clientIp);
  }
  forwardHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const method = context.request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  let upstream;
  try {
    upstream = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      ...(hasBody && context.request.body ? { body: context.request.body, duplex: 'half' } : {}),
      redirect: 'manual',
    });
  } catch {
    return jsonError(502, 'NaicGo API is currently unavailable. Please try again shortly.');
  }

  const responseHeaders = new Headers(upstream.headers);
  for (const header of HOP_BY_HOP_RESPONSE_HEADERS) {
    responseHeaders.delete(header);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
