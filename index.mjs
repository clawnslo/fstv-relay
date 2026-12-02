import { createServer } from 'node:http';

const PORT = Number(process.env.PORT ?? 3000);
const ALLOWED = [
  'bcdnt.hakunaymatata.com',
  'macdn.aoneroom.com',
  'pbcdn.aoneroom.com',
  'pbcdnw.aoneroom.com',
];
const allowedHost = (host) =>
  ALLOWED.includes(host) || host.endsWith('.aoneroom.com') || host.endsWith('.hakunaymatata.com');

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (url.pathname === '/health') return json(res, 200, { ok: true });
  if (url.pathname !== '/media' && url.pathname !== '/probe') return json(res, 404, { error: 'not found' });

  const raw = url.searchParams.get('url') ?? '';
  let target;
  try { target = new URL(raw); } catch { return json(res, 400, { error: 'invalid url' }); }
  if (target.protocol !== 'https:' || !allowedHost(target.hostname.toLowerCase())) {
    return json(res, 400, { error: 'host not allowed' });
  }

  const headers = {};
  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) headers.range = range;

  try {
    const upstream = await fetch(target.toString(), { headers, redirect: 'manual' });
    if (url.pathname === '/probe') return json(res, 200, { status: upstream.status, type: upstream.headers.get('content-type') });
    const pass = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];
    const out = { 'cache-control': 'no-store' };
    for (const name of pass) {
      const value = upstream.headers.get(name);
      if (value) out[name] = value;
    }
    res.writeHead(upstream.ok || upstream.status === 206 ? upstream.status : 502, out);
    if (!upstream.body) return res.end();
    for await (const chunk of upstream.body) res.write(chunk);
    res.end();
  } catch (error) {
    if (url.pathname === '/probe') return json(res, 200, { error: String(error) });
    return json(res, 502, { error: 'upstream request failed' });
  }
}).listen(PORT, '0.0.0.0', () => console.log(`relay listening on ${PORT}`));
