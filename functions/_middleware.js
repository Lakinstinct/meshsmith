/* PageGate-style access gate for Meshsmith.
   Six-digit code, checked on the server. The page files are not served until the code matches. */

const COOKIE = 'ms_gate';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days per device

const attempts = new Map();

function b64url(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return b64url(sig);
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validCookie(request, secret) {
  const raw = request.headers.get('Cookie') || '';
  const m = raw.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  if (!m) return false;
  const parts = m[1].split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!exp || Date.now() > exp) return false;
  const expect = await sign(String(exp), secret);
  return safeEqual(parts[1], expect);
}

function gatePage({ error, next }) {
  const err = error ? `<p class="err">${error}</p>` : '<p class="err" id="err" hidden></p>';
  const safeNext = String(next || '/').replace(/[<>"']/g, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Meshsmith — secured</title>
<style>
  :root {
    --bg:#faf7f2; --card:#ffffff; --ink:#12161f; --ink2:#5a6172; --line:#e6e0d6;
    --accent:#2e6bff; --accent2:#ff7a1a; --bad:#d4382b;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#000; --card:#0e0e11; --ink:#f2f3f5; --ink2:#9aa0ad; --line:#23242a;
            --accent:#5b8cff; --accent2:#ff8a3d; --bad:#ff6a5c; }
  }
  * { box-sizing: border-box; }
  html,body { height:100%; }
  body { margin:0; background:var(--bg); color:var(--ink);
    font:15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
    display:grid; place-items:center; padding:24px; }
  .card { width:100%; max-width:380px; background:var(--card); border:1px solid var(--line);
    border-radius:18px; padding:22px; box-shadow:0 1px 2px rgba(0,0,0,.05), 0 18px 44px rgba(0,0,0,.08); }
  .head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:13px; margin-bottom:18px; }
  .mark { width:16px; height:16px; border-radius:5px; background:conic-gradient(from 210deg, var(--accent), var(--accent2), var(--accent)); flex:none; }
  .app { font-weight:650; letter-spacing:-.01em; }
  .sep { color:var(--ink2); }
  .pill { display:inline-flex; align-items:center; gap:5px; border:1px solid var(--line); border-radius:999px;
    padding:2px 8px 2px 6px; font-size:11.5px; color:var(--ink2); }
  .door { width:10px; height:10px; border-radius:2px; border:1.6px solid var(--accent); border-left-color:transparent; }
  h1 { font-size:19px; margin:0 0 6px; letter-spacing:-.01em; }
  p.sub { margin:0 0 18px; color:var(--ink2); font-size:13.5px; }
  .boxes { display:flex; gap:8px; justify-content:space-between; }
  .boxes input { width:100%; aspect-ratio:1/1.15; text-align:center; font-size:22px; font-weight:600;
    border:1px solid var(--line); border-radius:12px; background:transparent; color:var(--ink); padding:0; }
  .boxes input:focus { outline:2px solid var(--accent); outline-offset:1px; border-color:transparent; }
  button { width:100%; margin-top:14px; padding:11px; border-radius:999px; border:1px solid var(--accent);
    background:var(--accent); color:#fff; font-weight:600; font-size:14.5px; cursor:pointer; }
  button:disabled { opacity:.6; cursor:default; }
  .err { color:var(--bad); font-size:12.5px; margin:12px 0 0; }
  .foot { margin-top:16px; font-size:11.5px; color:var(--ink2); text-align:center; }
  .shake { animation:shake .32s ease; }
  @keyframes shake { 25%{transform:translateX(-6px)} 50%{transform:translateX(6px)} 75%{transform:translateX(-3px)} }
</style>
</head>
<body>
  <form class="card" id="gate" method="POST" action="/__gate">
    <div class="head">
      <span class="mark"></span>
      <span class="app">Meshsmith</span>
      <span class="sep">|</span>
      <span class="pill"><span class="door"></span>Secured by PageGate</span>
    </div>
    <h1>Enter the access code</h1>
    <p class="sub">Six digits. This device is remembered for 30 days.</p>
    <input type="hidden" name="next" value="${safeNext}" />
    <div class="boxes" id="boxes">
      <input inputmode="numeric" autocomplete="one-time-code" maxlength="1" aria-label="Digit 1" />
      <input inputmode="numeric" maxlength="1" aria-label="Digit 2" />
      <input inputmode="numeric" maxlength="1" aria-label="Digit 3" />
      <input inputmode="numeric" maxlength="1" aria-label="Digit 4" />
      <input inputmode="numeric" maxlength="1" aria-label="Digit 5" />
      <input inputmode="numeric" maxlength="1" aria-label="Digit 6" />
    </div>
    <input type="hidden" name="code" id="code" />
    ${err}
    <button type="submit" id="go">Open</button>
    <p class="foot">Meshsmith · image to mesh gradient</p>
  </form>
  <script>
    (function () {
      var boxes = Array.prototype.slice.call(document.querySelectorAll('#boxes input'));
      var code = document.getElementById('code');
      var form = document.getElementById('gate');
      function value() { return boxes.map(function (b) { return b.value; }).join(''); }
      boxes[0].focus();
      boxes.forEach(function (box, i) {
        box.addEventListener('input', function () {
          box.value = box.value.replace(/\\D/g, '').slice(0, 1);
          if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
          if (value().length === 6) { code.value = value(); form.submit(); }
        });
        box.addEventListener('keydown', function (e) {
          if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ''; }
        });
        box.addEventListener('paste', function (e) {
          var t = (e.clipboardData || window.clipboardData).getData('text').replace(/\\D/g, '').slice(0, 6);
          if (!t) return;
          e.preventDefault();
          t.split('').forEach(function (d, k) { if (boxes[k]) boxes[k].value = d; });
          if (t.length === 6) { code.value = t; form.submit(); } else { boxes[Math.min(t.length, 5)].focus(); }
        });
      });
      form.addEventListener('submit', function (e) {
        code.value = value();
        if (code.value.length !== 6) { e.preventDefault(); return; }
        var btn = document.getElementById('go');
        btn.disabled = true; btn.textContent = 'Checking…';
      });
    })();
  </script>
</body>
</html>`;
}

export async function onRequest(context) {
  const { request, next, env } = context;
  const url = new URL(request.url);
  const secret = env.GATE_SECRET || 'meshsmith-dev-secret';

  if (await validCookie(request, secret)) return next();

  if (url.pathname === '/__gate' && request.method === 'POST') {
    const form = await request.formData();
    const code = String(form.get('code') || '').replace(/\D/g, '');
    const nextPath = String(form.get('next') || '/');
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const now = Date.now();
    const rec = attempts.get(ip) || { n: 0, first: now };
    if (now - rec.first > 10 * 60 * 1000) { rec.n = 0; rec.first = now; }

    // a per-browser counter too, so the cap does not depend on which worker instance answers
    const cookieRaw = request.headers.get('Cookie') || '';
    const tm = cookieRaw.match(/(?:^|;\s*)ms_try=([^;]+)/);
    let tries = tm ? parseInt(tm[1].split('.')[0], 10) || 0 : 0;
    const tryLock = (text, next) => new Response(gatePage({ error: text, next }),
      { status: 429, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    if (tries >= 8) return tryLock('Too many attempts. Wait a few minutes.', nextPath);

    const owner = String(env.OWNER_CODE || '');
    const demo = String(env.DEMO_CODE || '');
    const ok = code.length === 6 && (
      (owner && safeEqual(code, owner)) || (demo && safeEqual(code, demo))
    );

    if (ok) {
      attempts.delete(ip);
      const exp = Date.now() + MAX_AGE * 1000;
      const token = exp + '.' + (await sign(String(exp), secret));
      const dest = nextPath.startsWith('/') ? nextPath : '/';
      return new Response(null, {
        status: 303,
        headers: {
          Location: dest,
          'Set-Cookie': COOKIE + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + MAX_AGE,
          'Cache-Control': 'no-store'
        }
      });
    }

    rec.n += 1;
    attempts.set(ip, rec);
    tries += 1;
    const failHeaders = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': 'ms_try=' + tries + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600'
    };
    if (rec.n > 8 || tries >= 8) {
      return new Response(gatePage({ error: 'Too many attempts. Wait a few minutes.', next: nextPath }),
        { status: 429, headers: failHeaders });
    }
    return new Response(gatePage({ error: 'That code is not right.', next: nextPath }),
      { status: 401, headers: failHeaders });
  }

  return new Response(gatePage({ next: url.pathname + url.search }),
    { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
