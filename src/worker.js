// خيمتنا: كل خيمة لها قاعدة بيانات صغيرة مستقلة (Durable Object بـ SQLite)
const KINDS = ['fanous', 'sambosa', 'luqaimat', 'kunafa', 'dallah', 'finjan'];
const MAX_GIFTS = 300; // لكل مناسبة في الخيمة الوحدة
const CODE = /^[a-z2-9]{8}$/;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (msg, status = 400) => json({ error: msg }, status);
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, n);
const rand = (n, set = 'abcdefghjkmnpqrstuvwxyz23456789') => { let o = ''; while (o.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 256 - 256 % set.length && o.length < n) o += set[b % set.length]; return o; };
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

// ---- المناسبات بتقويم أم القرى. رمضان ينفتح 6 المغرب، والعيد 7 الصباح بتوقيت السعودية
const HIJRI = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Asia/Riyadh' });
const DAY = 864e5;
const WHICH = { '9/1': ['ramadan', 'رمضان', 18], '10/1': ['fitr', 'عيد الفطر', 7], '12/10': ['adha', 'عيد الأضحى', 7] };
function find(keys, now) {
  const noon = Math.floor((now + 3 * 36e5) / DAY) * DAY + 9 * 36e5; // 12 الظهر بالرياض
  for (let i = -29; i < 400; i++) {
    const t = noon + i * DAY, m = HIJRI.format(t).match(/(\d+)\/(\d+)\/(\d+)/), k = `${m[1]}/${m[2]}`;
    if (keys.includes(k)) { const [id, name, hour] = WHICH[k]; return { key: `${id}-${m[3]}`, name, opens: t + (hour - 12) * 36e5 }; }
  }
}
export function occasions(now, shift = {}) {
  const o = { ramadan: find(['9/1'], now), eid: find(['10/1', '12/10'], now) };
  for (const k in o) { o[k].shift = shift[o[k].key] || 0; o[k].opens += o[k].shift * DAY; }
  return o;
}

export class Tent {
  constructor(ctx) { this.sql = ctx.storage.sql; this.hits = new Map(); }
  // حد بسيط بالذاكرة فقط، وما نخزّن عناوين الزوار
  allow(who, n, ms) { const t = Date.now(), h = (this.hits.get(who) || []).filter(x => t - x < ms); if (h.length >= n) return false; h.push(t); if (this.hits.size > 500) this.hits.clear(); this.hits.set(who, h); return true; }
  exists() { return this.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='meta'").toArray().length > 0; }
  get(k) { return this.sql.exec('SELECT v FROM meta WHERE k=?', k).toArray()[0]?.v; }
  put(k, v) { this.sql.exec('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v); }
  async fetch(req) {
    const u = new URL(req.url), p = u.pathname, body = req.method == 'GET' || req.method == 'DELETE' ? {} : await req.json(), now = Date.now();
    if (p == '/limit') return json({ ok: this.allow('new', 10, 36e5) });
    if (p == '/create') {
      if (this.exists()) return fail('taken', 409);
      this.sql.exec('CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT)');
      this.sql.exec('CREATE TABLE gifts(id TEXT PRIMARY KEY, occ TEXT, kind TEXT, color INTEGER, sender TEXT, body TEXT, at INTEGER)');
      this.put('name', body.name); this.put('key', body.key); this.put('shift', '{}'); return json({ ok: true });
    }
    if (!this.exists()) return fail('ما لقينا هالخيمة. تأكد من الرابط.', 404);
    const key = req.headers.get('x-key') || '', owner = !!key && (await hash(key)) === this.get('key'), shift = JSON.parse(this.get('shift')), occ = occasions(now, shift);
    if (p == '/name') return json({ name: this.get('name') });
    if (p == '/' && req.method == 'GET') {
      const gifts = [];
      for (const o of Object.values(occ)) for (const g of this.sql.exec('SELECT * FROM gifts WHERE occ=? ORDER BY at', o.key).toArray())
        gifts.push({ id: g.id, occ: g.occ, kind: g.kind, color: g.color, from: g.sender, at: g.at, ...(owner && now >= o.opens ? { text: g.body } : {}) }); // الرسالة ما تطلع من السيرفر قبل وقتها
      return json({ name: this.get('name'), owner, now, occ, gifts });
    }
    if (p == '/gifts' && req.method == 'POST') {
      const o = occ[body.occ]; if (!o || !KINDS.includes(body.kind)) return fail('اختر الهدية من جديد.');
      const from = clean(body.from, 30), text = clean(body.text, 400), color = Number.isInteger(body.color) && body.color >= 0 && body.color < 6 ? body.color : 0;
      if (!from || !text) return fail('اكتب اسمك ورسالتك.');
      if (!this.allow(req.headers.get('x-who') || '?', 10, 6e5)) return fail('حطيت هدايا كثيرة ورا بعض. استن شوي وجرّب.', 429);
      if (this.sql.exec('SELECT COUNT(*) n FROM gifts WHERE occ=?', o.key).toArray()[0].n >= MAX_GIFTS) return fail('الخيمة امتلت هدايا، ما عاد فيه مكان.', 409);
      const id = rand(12); this.sql.exec('INSERT INTO gifts VALUES(?,?,?,?,?,?,?)', id, o.key, body.kind, color, from, text, now); return json({ id });
    }
    if (!owner) return fail('هذي لصاحب الخيمة بس.', 403);
    if (p.startsWith('/gifts/') && req.method == 'DELETE') { this.sql.exec('DELETE FROM gifts WHERE id=?', p.slice(7)); return json({ ok: true }); }
    if (p == '/' && req.method == 'PATCH') {
      const name = clean(body.name, 30); if (!name) return fail('اكتب اسم الخيمة.'); this.put('name', name);
      const o = occ[body.occ]; if (o && [-1, 0, 1].includes(body.shift)) { shift[o.key] = body.shift; this.put('shift', JSON.stringify(shift)); } return json({ ok: true });
    }
    return fail('غير موجود', 404);
  }
}

const esc = s => s.replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`);
export default {
  async fetch(req, env) {
    const u = new URL(req.url), stub = n => env.TENTS.get(env.TENTS.idFromName(n)), who = req.headers.get('cf-connecting-ip') || '?';
    const call = (n, path, method = 'GET', body) => stub(n).fetch('https://tent' + path, { method, headers: { 'x-key': req.headers.get('x-key') || '', 'x-who': who, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    try {
      if (!u.pathname.startsWith('/api/')) { // الصفحة نفسها، مع اسم الخيمة في معاينة الواتساب
        const page = await env.ASSETS.fetch(new Request(new URL('/', u))); let html = await page.text(), title = 'خيمتنا', m = u.pathname.match(/^\/t\/([a-z2-9]{8})\/?$/);
        if (m) { const r = await call('t:' + m[1], '/name'); if (r.ok) title = 'خيمة ' + (await r.json()).name; }
        html = html.replaceAll('__TITLE__', () => esc(title)).replaceAll('__ORIGIN__', () => esc(u.origin));
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' } });
      }
      let body; if (req.method != 'GET' && req.method != 'DELETE') { const t = await req.text(); if (t.length > 6000) return fail('الرسالة طويلة.', 413); try { body = JSON.parse(t); } catch { return fail('طلب غير صحيح.'); } if (!body || typeof body != 'object') return fail('طلب غير صحيح.'); }
      if (u.pathname == '/api/occasions') return json({ now: Date.now(), occ: occasions(Date.now()) });
      if (u.pathname == '/api/tents' && req.method == 'POST') {
        const name = clean(body.name, 30); if (!name) return fail('اكتب اسم الخيمة.');
        if (!(await (await call('ip:' + who, '/limit', 'POST', {})).json()).ok) return fail('فتحت خيام كثيرة. جرّب بعد ساعة.', 429);
        for (let i = 0; i < 4; i++) { const code = rand(8), key = rand(32), r = await call('t:' + code, '/create', 'POST', { name, key: await hash(key) }); if (r.ok) return json({ code, key }); }
        return fail('ما زبطت، جرّب مرة ثانية.', 500);
      }
      const m = u.pathname.match(/^\/api\/tents\/([^/]+)(\/gifts(?:\/[a-z2-9]{12})?)?$/);
      if (!m || !CODE.test(m[1])) return fail('ما لقينا هالخيمة. تأكد من الرابط.', 404);
      return await call('t:' + m[1], m[2] || '/', req.method, body);
    } catch (e) { console.error(e); return fail('صار خطأ عندنا. جرّب بعد شوي.', 500); }
  }
};
