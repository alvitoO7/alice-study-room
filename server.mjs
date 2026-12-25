import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_SRC_DIR = path.join(__dirname, 'src');

export const ALLOWED_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-image',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-image-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash-image',
  'gemini-2.0-flash',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
};

const MAX_BODY_BYTES = 6 * 1024 * 1024; // 6 MB cap for compressed reference images

function loadDotEnv(envPath = path.join(__dirname, '.env')) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function readRequestBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createAppServer({
  apiKey = process.env.GEMINI_API_KEY || '',
  publicDir = DEFAULT_PUBLIC_DIR,
  srcDir = DEFAULT_SRC_DIR,
  upstreamFetch = globalThis.fetch,
  timeoutMs = 35000,
} = {}) {
  const resolvedPublic = path.resolve(publicDir);
  const resolvedSrc = path.resolve(srcDir);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(url.pathname);

      // 1. Health check
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          geminiConfigured: Boolean(apiKey),
          allowedModels: [...ALLOWED_MODELS],
        });
      }

      // 2. Secure server-side Gemini API proxy (keeps GEMINI_API_KEY off the client)
      if (pathname.startsWith('/api/gemini/')) {
        if (req.method !== 'POST') {
          return sendJson(res, 405, { error: { message: 'Method Not Allowed. Use POST.' } });
        }

        const model = pathname.slice('/api/gemini/'.length);
        if (!ALLOWED_MODELS.has(model)) {
          return sendJson(res, 400, { error: { message: `Unsupported model: ${model}` } });
        }

        if (!apiKey) {
          return sendJson(res, 503, {
            error: { message: 'GEMINI_API_KEY is not configured on the server.' },
          });
        }

        let rawBody;
        try {
          rawBody = await readRequestBody(req);
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: { message: err.message } });
        }

        let payload;
        try {
          payload = JSON.parse(rawBody);
        } catch (_) {
          return sendJson(res, 400, { error: { message: 'Invalid JSON request body.' } });
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
          const upstreamRes = await upstreamFetch(upstreamUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          const text = await upstreamRes.text();
          const retryAfter = upstreamRes.headers?.get?.('retry-after');
          const headers = {
            'Content-Type': upstreamRes.headers?.get?.('content-type') || 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          };
          if (retryAfter) headers['Retry-After'] = retryAfter;
          res.writeHead(upstreamRes.status, headers);
          res.end(text);
          return;
        } catch (err) {
          if (err?.name === 'AbortError') {
            return sendJson(res, 504, { error: { message: 'Upstream Gemini request timed out.' } });
          }
          return sendJson(res, 502, { error: { message: 'Failed to reach upstream Gemini API.' } });
        } finally {
          clearTimeout(timer);
        }
      }

      // 3. Static file server for /src/*.js ES modules and public/
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      let fullPath;
      if (pathname.startsWith('/src/')) {
        const srcRel = pathname.slice('/src/'.length);
        fullPath = path.resolve(resolvedSrc, srcRel);
        if (!fullPath.startsWith(resolvedSrc + path.sep)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
        const srcExt = path.extname(fullPath).toLowerCase();
        if (srcExt !== '.js' && srcExt !== '.mjs') {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
      } else {
        const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        fullPath = path.resolve(resolvedPublic, relPath);
        if (!fullPath.startsWith(resolvedPublic + path.sep) && fullPath !== resolvedPublic) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
      }

      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch (_) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      if (stat.isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const isImmutableAsset = pathname.startsWith('/assets/') || pathname.startsWith('/vendor/');
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stat.size,
        'Cache-Control': isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });

      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      sendJson(res, 500, { error: { message: 'Internal server error' } });
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadDotEnv();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createAppServer({ apiKey: process.env.GEMINI_API_KEY || '' });
  server.listen(port, host, () => {
    console.log(`Alice's Study Room listening on http://${host}:${port}`);
    if (!process.env.GEMINI_API_KEY) {
      console.log('Notice: GEMINI_API_KEY is not set; chat will operate in offline fallback mode.');
    }
  });
}
