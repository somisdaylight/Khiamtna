{
const $ = i => document.getElementById(i);
const KINDS = [['fanous', 'فانوس'], ['sambosa', 'سمبوسة'], ['luqaimat', 'لقيمات'], ['kunafa', 'كنافة'], ['dallah', 'دلّة قهوة'], ['finjan', 'فناجيل']];
const COLORN = ['أحمر', 'برتقالي', 'فيروزي', 'وردي', 'أزرق', 'أخضر'];
const LEVELS = [[5, 'وتولّع الشبّة'], [12, 'وتجي القطوة'], [20, 'وينوّر النخل'], [30, 'وتكبر الزولية']];
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const api = window.API || (async (path, method = 'GET', body, key) => {
  let r, d; try { r = await fetch('/api' + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { 'x-key': key } : {}) }, body: body && JSON.stringify(body) }); d = await r.json(); } catch { throw Error('الاتصال ضعيف. تأكد من النت وجرّب مرة ثانية.'); }
  if (!r.ok) throw Object.assign(Error(d.error || 'صار خطأ. جرّب مرة ثانية.'), { status: r.status }); return d; });
const base = window.API ? null : location.origin;
let mine = store.get('khaimatna', {}), code = null, t = null, occ = 'ramadan', skew = 0, cur = null, poll, drawn = '';

const num = (n, one, two, few, many) => n == 1 ? one : n == 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
const days = n => num(n, 'يوم واحد', 'يومين', 'أيام', 'يوم'), hours = n => num(n, 'ساعة', 'ساعتين', 'ساعات', 'ساعة'), mins = n => num(n, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة');
const now = () => Date.now() + skew, left = () => t.occ[occ].opens - now();
const span = ms => { const m = Math.max(1, Math.ceil(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? days(d) + (h ? ' و' + hours(h) : '') : h ? hours(h) + (m % 60 ? ' و' + mins(m % 60) : '') : mins(m); };
const gifts = () => t.gifts.filter(g => g.occ == t.occ[occ].key), opened = g => store.get('opened', []).includes(g.id);
let tt; const toast = s => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); };
const copy = async (s, ok) => { try { await navigator.clipboard.writeText(s); toast(ok); return true; } catch { toast('ما قدرنا ننسخه، انسخه يدويًا'); return false; } };
const img = (k, c) => Scene.ok ? Scene.thumb(k, c) : '';

function scene(list, eid) { if (!Scene.ok) return; const lv = LEVELS.filter(([n]) => list.length >= n).length, k = JSON.stringify([eid, lv, list.map(g => g.id)]); if (k == drawn) return; if (drawn && JSON.parse(drawn)[0] != eid) kindArt(); drawn = k; Scene.set({ eid, level: lv, gifts: list }); }
function view(v) { for (const k of ['home', 'tent', 'lost']) $(k).hidden = k != v; $('zoom').hidden = v != 'tent' || !Scene.ok; $('occ').hidden = v != 'tent'; }
function paint() {
  const o = t.occ[occ], L = gifts(), ms = left(), n = L.length; document.documentElement.dataset.occ = occ; document.title = 'خيمة ' + t.name;
  $('tR').setAttribute('aria-pressed', occ == 'ramadan'); $('tE').setAttribute('aria-pressed', occ == 'eid');
  $('head').textContent = 'خيمة ' + t.name;
  $('sub').textContent = ms > 0 ? `باقي ${span(ms)}، وتنفتح ${occ == 'ramadan' ? 'مغرب أول رمضان' : 'صباح ' + o.name}` : t.owner ? `${occ == 'ramadan' ? 'مبارك عليك الشهر' : 'عيدك مبارك'}، هداياك انفتحت. اضغط على أي هدية` : occ == 'ramadan' ? 'مبارك عليكم الشهر' : 'عيدكم مبارك';
  $('count').textContent = n ? num(n, 'هدية وحدة في الخيمة', 'هديتين في الخيمة', 'هدايا في الخيمة', 'هدية في الخيمة') : t.owner ? 'خيمتك فاضية، أرسل رابطها لأهلك وأصحابك' : 'الخيمة فاضية، كن أول واحد يحط هدية';
  const nx = LEVELS.find(([k]) => k > n); $('next').textContent = nx ? `باقي ${num(nx[0] - n, 'هدية وحدة', 'هديتين', 'هدايا', 'هدية')} ${nx[1]}` : 'ما شاء الله، الخيمة اكتملت';
  $('add').hidden = false; $('add').classList.toggle('go', !t.owner); $('add').classList.toggle('alt', t.owner); $('share').classList.toggle('go', t.owner); $('share').classList.toggle('alt', !t.owner);
  $('set').hidden = !t.owner; $('own').hidden = t.owner; scene(L, occ == 'eid');
}
async function load(first) {
  const c = code; try { const d = await api('/tents/' + c, 'GET', null, mine[c]?.key); if (c != code) return; skew = d.now - Date.now(); t = d; if (first) occ = pickOcc(d.occ); if (d.owner && mine[c].name != d.name) { mine[c].name = d.name; store.set('khaimatna', mine); } view('tent'); paint(); }
  catch (e) { if (c != code || !first) return; view('lost'); $('head').textContent = 'خيمتنا'; $('sub').textContent = ''; $('lostMsg').textContent = e.message; $('retry').textContent = e.status == 404 ? 'انصب خيمتك' : 'جرّب مرة ثانية'; $('retry').onclick = () => e.status == 404 ? go(null) : load(true); }
}
const pickOcc = o => { const a = Date.now() + skew, on = k => a >= o[k].opens; if (on('eid')) return 'eid'; if (on('ramadan')) return 'ramadan'; return o.eid.opens < o.ramadan.opens ? 'eid' : 'ramadan'; };
const SAMPLE = Array.from({ length: 26 }, (_, i) => ({ id: 'sample' + i, kind: KINDS[[0, 4, 1, 2, 0, 5, 3][i % 7]][0], color: (i * 5 + (i / 7 | 0)) % 6, from: ['نورة', 'فهد', 'أم خالد', 'سارة', 'جدتي', 'عبدالله', 'ريم'][i % 7] }));
function home() { t = null; document.documentElement.dataset.occ = 'ramadan'; document.title = 'خيمتنا'; view('home'); $('head').textContent = 'انصب خيمتك'; $('sub').textContent = 'أهلك وأصحابك يحطون لك فوانيس وصحون فطور ودلال، وداخلها رسايل تنفتح في رمضان والعيد';
  $('mine').replaceChildren(...Object.entries(mine).filter(([, v]) => v.key).slice(-4).map(([c, v]) => { const b = document.createElement('button'); b.textContent = 'خيمة ' + v.name; b.onclick = () => go(c); return b; })); scene(SAMPLE, false); }
function go(c, push = true) { code = c; if (push && base) history.pushState(null, '', c ? '/t/' + c : '/'); drawn = ''; if (Scene.ok) { Scene.fresh(); Scene.zoom(false); } $('top').classList.remove('off'); $('zoom').textContent = 'قرّب'; clearInterval(poll); if (!c) return home(); view(''); $('head').textContent = 'خيمتنا'; $('sub').textContent = 'لحظة، نفتح الخيمة'; load(true); poll = setInterval(() => { if (!document.hidden) load(); }, 30000); }

// ---- النوافذ
document.querySelectorAll('[data-x]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target == d) { const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close(); } }));
const radio = (name, v, inner, on) => { const l = document.createElement('label'); l.className = 'pick'; const i = Object.assign(document.createElement('input'), { type: 'radio', name, value: v, checked: on, id: name + v }); l.append(i, ...inner); return l; };
const color = () => +(document.querySelector('[name=color]:checked')?.value || 0);
function kindArt() { document.querySelectorAll('#kinds img').forEach(e => { e.src = img(e.dataset.k, color()); }); }
$('kinds').append(...KINDS.map(([k, n], i) => { const p = Object.assign(new Image(), { alt: '' }); p.dataset.k = k; return radio('kind', k, Scene ? [p, n] : [n], !i); }));
$('colors').append(...Scene.COLORS.map((c, i) => { const d = document.createElement('span'); d.className = 'dot'; d.style.background = c; const l = radio('color', i, [d], !i); l.firstChild.ariaLabel = COLORN[i]; return l; }));
$('colors').onchange = kindArt;
$('add').onclick = () => { $('eAdd').textContent = ''; if (Scene.ok) kindArt(); else document.querySelectorAll('#kinds img').forEach(e => e.remove()); $('dAdd').showModal(); };
$('fAdd').onsubmit = async e => { e.preventDefault(); $('send').disabled = true; $('eAdd').textContent = ''; try { await api(`/tents/${code}/gifts`, 'POST', { occ, kind: document.querySelector('[name=kind]:checked').value, color: color(), from: $('from').value.trim(), text: $('text').value.trim() }); $('text').value = ''; $('dAdd').close(); await load(); toast('انحطت هديتك في الخيمة'); } catch (x) { $('eAdd').textContent = x.message; } $('send').disabled = false; };
function show(id) { const g = t?.gifts.find(x => x.id == id); if (!g) return; cur = g; const s = img(g.kind, g.color); $('gImg').hidden = !s; if (s) $('gImg').src = s; $('who').textContent = 'هدية من ' + g.from; $('del').hidden = !t.owner; $('del').textContent = 'احذف الهدية';
  $('msg').textContent = g.text ?? (left() > 0 ? `مقفلة. باقي ${span(left())} وتنفتح.` : t.owner ? 'لحظة، حدّث الصفحة عشان تنفتح.' : 'صاحب الخيمة بس اللي يفتحها.'); if (g.text !== undefined && !opened(g)) store.set('opened', [...store.get('opened', []), g.id].slice(-2000)); if (!$('dGift').open) $('dGift').showModal(); }
$('scene').addEventListener('gift', e => t && show(e.detail));
$('all').onclick = () => { const L = gifts(); $('list').replaceChildren(...L.map(g => { const b = document.createElement('button'), s = img(g.kind, g.color); if (s) b.append(Object.assign(new Image(), { src: s, alt: '' })); b.append(g.from + (g.text !== undefined && !opened(g) ? ' (جديدة)' : '')); b.onclick = () => { $('dAll').close(); show(g.id); }; return b; })); if (!L.length) $('list').append(Object.assign(document.createElement('p'), { textContent: 'ما فيه هدايا للحين.' })); $('dAll').showModal(); };
$('del').onclick = async () => { const b = $('del'); if (b.textContent != 'أكيد؟ اضغط مرة ثانية') { b.textContent = 'أكيد؟ اضغط مرة ثانية'; return; } try { await api(`/tents/${code}/gifts/${cur.id}`, 'DELETE', null, mine[code]?.key); $('dGift').close(); await load(); toast('انحذفت الهدية'); } catch (x) { $('msg').textContent = x.message; } };
$('how').onclick = () => $('dHow').showModal();
$('zoom').onclick = () => { const z = !Scene.zoomed; Scene.zoom(z); $('top').classList.toggle('off', z); $('zoom').textContent = z ? 'بعّد' : 'قرّب'; };
$('tR').onclick = () => { occ = 'ramadan'; paint(); }; $('tE').onclick = () => { occ = 'eid'; paint(); };
$('brand').onclick = e => { e.preventDefault(); go(null); }; $('own').onclick = () => go(null);
const link = () => `${base || 'https://khiamtna.workers.dev'}/t/${code}`;
async function share() { if (!base) return toast('هذي نسخة تجربة، والرابط يشتغل بعد رفع الموقع'); const d = { title: 'خيمة ' + t.name, text: `حطوا لي هدية في خيمتي، وتنفتح ${occ == 'ramadan' ? 'في رمضان' : 'في العيد'}`, url: link() }; if (!t.owner) d.text = `حطوا هدية في خيمة ${t.name}`; if (navigator.share && base) { try { await navigator.share(d); return; } catch (e) { if (e.name == 'AbortError') return; } } copy(d.url, 'انتسخ الرابط، أرسله لأهلك وأصحابك'); }
$('share').onclick = share; $('shareNow').onclick = share;
const keyBox = () => { $('keyUrl').value = `${link()}#key=${mine[code].key}`; $('dKey').showModal(); };
$('copyKey').onclick = () => copy($('keyUrl').value, 'انتسخ رابطك الخاص، احفظه عندك');
$('showKey').onclick = () => { $('dSet').close(); $('hKey').textContent = 'رابطك الخاص'; keyBox(); };
$('fNew').onsubmit = async e => { e.preventDefault(); const name = $('tent-name').value.trim(); if (!name) return; $('bNew').disabled = true; $('eNew').textContent = ''; try { const r = await api('/tents', 'POST', { name }); mine[r.code] = { key: r.key, name }; store.set('khaimatna', mine); $('tent-name').value = ''; go(r.code); $('hKey').textContent = 'خيمتك جاهزة'; t = { name, owner: true }; keyBox(); } catch (x) { $('eNew').textContent = x.message; } $('bNew').disabled = false; };
$('set').onclick = () => { $('set-name').value = t.name; $('lShift').textContent = 'أول يوم ' + t.occ[occ].name; document.querySelector(`[name=shift][value="${t.occ[occ].shift}"]`).checked = true; $('eSet').textContent = ''; $('dSet').showModal(); };
$('fSet').onsubmit = async e => { e.preventDefault(); try { await api('/tents/' + code, 'PATCH', { name: $('set-name').value.trim(), occ, shift: +document.querySelector('[name=shift]:checked').value }, mine[code]?.key); $('dSet').close(); await load(); toast('انحفظت'); } catch (x) { $('eSet').textContent = x.message; } };

// ---- البداية
try { Scene.init($('scene')); } catch (e) { console.warn(e); $('scene').hidden = true; }
document.fonts?.ready.then(() => { if (Scene.ok && drawn) Scene.redraw(); });
setInterval(() => { if (t?.occ && !document.hidden) { const was = $('sub').dataset.open, is = String(left() <= 0); $('sub').dataset.open = is; if (was == 'false' && is == 'true') load(); else paint(); } }, 20000);
function route() { const m = base && location.pathname.match(/^\/t\/([a-z2-9]{8})\/?$/), k = location.hash.match(/^#key=([a-z2-9]{32})$/); if (m && k) { mine[m[1]] = { name: '', ...mine[m[1]], key: k[1] }; store.set('khaimatna', mine); history.replaceState(null, '', location.pathname); } go(window.API ? window.API.start : m ? m[1] : null, false); }
addEventListener('popstate', route); route();
}
