(() => {
const host = document.getElementById('packlist-app');
if (!host) return;
// Shadow DOM keeps theme and wp-admin styles out of the app.
const root = host.attachShadow({mode: 'open'});
root.innerHTML = `
<link rel="stylesheet" href="${host.dataset.css}">
<header class="top band"><div class="wrap">
 <div class="lists">
  <select id="lists" aria-label="Packliste wählen"></select>
  <button type="button" class="btn" data-do="new">+ Neue Reise</button>
  <button type="button" class="btn" data-do="import">Importieren</button>
  <input type="file" id="file" accept=".json,application/json" hidden>
 </div>
 <div id="head">
  <div class="hg">
   <div>
    <h1><span id="title"></span> <button type="button" class="ed" data-do="trip" aria-label="Reise umbenennen"></button></h1>
    <p id="count" class="dl"></p>
    <div class="dates">
     <label>Abreise<input type="date" id="from"></label>
     <label>Rückreise<input type="date" id="to"></label>
     <div class="days" aria-live="polite">Urlaub<b id="days">–</b></div>
     <label class="med">In Tablettenboxen<input type="number" id="box" min="0" inputmode="numeric"></label>
     <label class="med">Extra-Tage<input type="number" id="extra" min="0" inputmode="numeric"></label>
    </div>
    <p id="dayline" class="dl med"></p>
   </div>
   <div class="sum" aria-live="polite"><b id="tot">0</b><span id="totof"></span><div class="bar"><i id="totbar"></i></div></div>
  </div>
  <nav class="bags" id="bags" aria-label="Gepäckstücke"></nav>
 </div>
</div></header>
<div class="tools" id="tools"><div class="wrap trow">
 <input type="search" id="q" placeholder="Suchen …" aria-label="Liste durchsuchen">
 <div class="seg" id="seg" role="group" aria-label="Anzeigen"></div>
 <details class="more"><summary class="btn">Mehr</summary><div>
  <button type="button" data-do="copy">Als Text kopieren</button>
  <button type="button" data-do="print">Drucken</button>
  <button type="button" data-do="dup">Für neue Reise duplizieren</button>
  <button type="button" data-do="export">Als Datei sichern</button>
  <button type="button" data-do="reset">Haken zurücksetzen</button>
  <button type="button" data-do="remove" class="danger">Reise löschen</button>
 </div></details>
</div></div>
<main class="band"><div class="wrap">
 <div id="list"></div>
 <p id="none" class="none" hidden></p>
 <p class="foot" id="state" role="status"></p>
</div></main>
<dialog id="dlg" aria-labelledby="dt"><form id="dform">
 <h3 id="dt"></h3><div id="fields"></div>
 <div class="drow"><button type="button" id="d-del" class="btn danger">Löschen</button><span></span><button type="button" id="d-cancel" class="btn">Abbrechen</button><button class="btn pri">Speichern</button></div>
</form></dialog>
<div id="toast" class="toast" role="status" hidden></div>`;

const $ = i => root.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const uid = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const PEN = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
root.querySelector('h1 .ed').innerHTML = PEN;

const TAG = {neu: 'Neu', pruefen: 'Prüfen', kaufen: 'Kaufen', idee: 'Vorschlag'};
const FILTER = {all: 'Alle', open: 'Offen', neu: 'Neu', pruefen: 'Prüfen', kaufen: 'Kaufen'};
const ICONS = {case: 'Koffer', med: 'Koffer mit Kreuz', pack: 'Rucksack', bag: 'Tasche', folder: 'Mappe'};
const CASE = {d: 'M16 18h48a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H16a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8z', t: 18, b: 92, x: '<path class="o" d="M30 18v-9a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v9"/><circle class="o" cx="20" cy="96" r="3"/><circle class="o" cx="60" cy="96" r="3"/>'};
const BAG = {
 case: {...CASE, x: CASE.x + '<path class="o s" d="M28 26v58M52 26v58"/>'},
 med: {...CASE, x: CASE.x + '<path class="x" d="M36 44h8v10h10v8H44v10h-8V62H26v-8h10z"/>'},
 pack: {d: 'M14 42a26 26 0 0 1 52 0v44a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z', t: 16, b: 92, x: '<path class="o" d="M33 17q7-12 14 0"/><rect class="o" x="24" y="58" width="32" height="22" rx="5"/>'},
 bag: {d: 'M10 40h60l-4 46a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z', t: 40, b: 92, x: '<path class="o" d="M27 40v-8a13 13 0 0 1 26 0v8"/>'},
 folder: {d: 'M8 32a4 4 0 0 1 4-4h20l6 7h30a4 4 0 0 1 4 4v45a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z', t: 28, b: 88, x: '<path class="o s" d="M8 46h64"/>'},
};

let L = [], cur = null, S = null, rev = 0, filter = 'all';
let dirty = false, busy = null, timer, tt;

/* ---------- Server ---------- */
let nonce = host.dataset.nonce;
async function api(path = '', method = 'GET', body, again) {
 const json = body && JSON.stringify(body);
 const r = await fetch(host.dataset.api + path, {method, credentials: 'same-origin', cache: 'no-store',
  // Browsers reject keepalive bodies over 64 KB.
  keepalive: !!json && json.length < 20000,
  headers: {'X-WP-Nonce': nonce, 'Content-Type': 'application/json'}, body: json});
 const d = await r.json().catch(() => null);
 if (r.ok && d) return d;
 if (d?.code === 'rest_cookie_invalid_nonce' && !again) { // Tab was open longer than the nonce lives.
  nonce = await fetch(host.dataset.ajax + '?action=rest-nonce', {credentials: 'same-origin'}).then(x => x.text());
  return api(path, method, body, true);
 }
 throw Object.assign(new Error(d?.message || 'Server nicht erreichbar'), {status: r.status});
}
const status = t => { $('state').textContent = t; };
const changed = () => { dirty = true; status('Speichert …'); clearTimeout(timer); timer = setTimeout(flush, 400); render(); };
const flush = () => { clearTimeout(timer); return busy ||= push().finally(() => { busy = null; }); };
async function push() {
 while (dirty) {
  dirty = false;
  try { rev = (await api('/' + cur, 'POST', {rev, data: S})).rev; status('Gespeichert'); }
  catch (e) {
   if (e.status === 409) {
    $('dlg').close();
    try { await fetchList(cur); toast('Auf einem anderen Gerät geändert. Neuer Stand geladen, bitte die letzte Änderung wiederholen.'); return; } catch (e2) { e = e2; }
   }
   dirty = true;
   status('Nicht gespeichert: ' + e.message);
   toast('Nicht gespeichert: ' + e.message, flush, 'Erneut versuchen', true);
   return;
  }
 }
}
async function fetchList(id) {
 const r = await api('/' + id);
 cur = r.id; S = r.data; rev = r.rev; dirty = false;
 try { localStorage.setItem('packlist-last', cur); } catch (e) {}
 render(true);
}
/** Saves pending changes first; false if that failed, so nothing unsaved is thrown away. */
const settled = async () => { await flush(); return !dirty; };
async function open(id) { if (await settled()) await fetchList(id); else render(true); }
async function create(data) {
 if (!await settled()) return;
 const r = await api('', 'POST', {data});
 L.unshift({id: r.id, title: r.data.title});
 await fetchList(r.id);
 return true;
}
const guard = p => p.catch(e => toast(e.message));

/* ---------- Amounts ---------- */
const pd = v => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
const dayDiff = (a, b) => Math.round((b - a) / 864e5);
function trip() {
 const a = pd(S.from), b = pd(S.to);
 if (!a || !b || b < a) return {d: 0, tot: 0, set: false};
 const d = dayDiff(a, b) + 1;
 return {d, tot: Math.max(0, d - S.box + S.extra), set: true};
}
// "full" items do not fit into the pill box: whole trip plus extra days.
const qty = (it, T) => it.qty || (it.per && T.set ? Math.ceil(it.per * (it.full ? T.d + S.extra : T.tot) - 1e-9) + it.plus + ' ' + it.unit : '');
// "3 × 50" is not a piece count.
const packs = (it, T) => { const m = /^(\d+)(?![\d.,]|\s*[×x])/.exec(qty(it, T)); return m && it.pack > 0 ? Math.ceil(m[1] / it.pack) : 0; };
const packTxt = (it, T) => { const n = packs(it, T); return n ? `${n} ${n === 1 ? 'Packung' : 'Packungen'} à ${it.pack}` : ''; };
const kg = n => n.toLocaleString('de-DE') + ' kg';
const load = b => b.weight || b.limit ? `<span class="kg${b.limit && b.weight > b.limit ? ' over' : ''}">${b.weight ? kg(b.weight) : '?'}${b.limit ? ' von ' + kg(b.limit) : ''}${b.limit && b.weight > b.limit ? ' – zu schwer' : ''}</span>` : '';

/* ---------- Rendering ---------- */
const edit = (kind, o, name) => `<button type="button" class="ed" data-edit="${kind}" data-id="${esc(o.id)}" aria-label="${esc(name)} bearbeiten">${PEN}</button>`;
function row(it, T) {
 const q = qty(it, T), p = packTxt(it, T), id = esc(it.id);
 return `<li class="it${it.done ? ' on' : ''}"><label><input type="checkbox" id="c-${id}" data-id="${id}"${it.done ? ' checked' : ''}><span class="tx"><span class="nm">${esc(it.text)}</span>${q ? ` <b class="q">${esc(q)}</b>` : ''}${p ? ` <span class="pk">= ${esc(p)}</span>` : ''}${it.dose ? ` <span class="dose">${esc(it.dose)}</span>` : ''}${TAG[it.tag] ? ` <span class="tag t-${it.tag}">${TAG[it.tag]}</span>` : ''}${it.note ? `<span class="nt">${esc(it.note)}</span>` : ''}</span></label>${edit('item', it, it.text)}</li>`;
}
function bagSvg(b, p) {
 const B = BAG[b.icon], h = (B.b - B.t) * p, c = 'k-' + esc(b.id);
 return `<svg viewBox="0 0 80 100" aria-hidden="true"><clipPath id="${c}"><path d="${B.d}"/></clipPath><rect class="fl" clip-path="url(#${c})" x="0" y="${(B.b - h).toFixed(1)}" width="80" height="${h.toFixed(1)}"/><path class="o" d="${B.d}"/>${B.x}</svg>`;
}
const css = o => `style="--c:${esc(o.color)}"`;
function render(inputs) {
 $('head').hidden = $('tools').hidden = !S;
 $('lists').hidden = !L.length;
 if (S) { const l = L.find(x => x.id === cur); if (l) l.title = S.title; }
 $('lists').innerHTML = L.map(l => `<option value="${l.id}"${l.id === cur ? ' selected' : ''}>${esc(l.title)}</option>`).join('');
 if (!S) {
  $('list').innerHTML = '<div class="empty"><h2>Noch keine Packliste</h2><p>Lege oben eine neue Reise an oder importiere eine gesicherte Datei.</p></div>';
  $('none').hidden = true;
  return;
 }
 if (inputs) for (const i of ['from', 'to', 'box', 'extra']) $(i).value = S[i];
 const T = trip(), q = $('q').value.trim().toLowerCase(), filt = filter !== 'all' || !!q;
 const vis = it => (filter === 'all' || (filter === 'open' ? !it.done : it.tag === filter)) && (!q || [it.text, it.note, it.qty].join(' ').toLowerCase().includes(q));
 let all = 0, done = 0, shown = 0, med = false, tiles = '';
 $('list').innerHTML = S.bags.map(b => {
  let n = 0, d = 0;
  const gs = b.groups.map(g => {
   const rows = g.items.map(it => { n++; if (it.done) d++; if (it.per) med = true; if (!vis(it)) return ''; shown++; return row(it, T); }).join('');
   if (filt && !rows) return '';
   const sum = g.items.reduce((a, it) => a + packs(it, T), 0);
   return `<div class="grp" ${css(g)}><div class="gh"><h3>${g.emoji ? `<span class="em" aria-hidden="true">${esc(g.emoji)}</span>` : ''}${esc(g.name || 'Allgemein')}</h3>${edit('group', g, g.name || 'Allgemein')}</div>${g.hint ? `<p class="hint">${esc(g.hint)}</p>` : ''}${sum ? `<p class="hint"><b>Packungen zusammen: ${sum}</b></p>` : ''}<ul>${rows}</ul><button type="button" class="add" data-add="item" data-id="${esc(g.id)}">+ Eintrag</button></div>`;
  }).join('');
  all += n; done += d;
  tiles += `<a class="bag" href="#" data-go="${esc(b.id)}" ${css(b)}>${bagSvg(b, n ? d / n : 0)}<span class="bl">${esc(b.name)}</span><span class="bc">${n && d === n ? 'fertig' : d + ' / ' + n}</span>${load(b)}</a>`;
  return filt && !gs ? '' : `<section class="sec" id="s-${esc(b.id)}" ${css(b)}><div class="sh"><h2>${esc(b.name)}<small>${d} / ${n}</small></h2>${edit('bag', b, b.name)}</div>${load(b)}${gs}<button type="button" class="add" data-add="group" data-id="${esc(b.id)}">+ Gruppe, z. B. Kleidung</button></section>`;
 }).join('');
 $('bags').innerHTML = tiles + '<button type="button" class="bag plus" data-add="bag"><span>+</span>Gepäckstück</button>';
 $('none').hidden = shown > 0 || (S.bags.length > 0 && !filt);
 $('none').textContent = S.bags.length ? 'Nichts gefunden.' : 'Diese Liste ist leer. Füge oben dein erstes Gepäckstück hinzu.';
 $('title').textContent = S.title;
 $('tot').textContent = done;
 $('totof').textContent = `von ${all} gepackt`;
 $('totbar').style.width = (all ? done / all * 100 : 0) + '%';
 $('days').textContent = T.set ? T.d + (T.d === 1 ? ' Tag' : ' Tage') : '–';
 const now = new Date(), left = pd(S.from) ? dayDiff(new Date(now.getFullYear(), now.getMonth(), now.getDate()), pd(S.from)) : -1;
 $('count').textContent = left < 0 ? '' : left === 0 ? 'Heute geht es los!' : left === 1 ? 'Morgen geht es los!' : `Noch ${left} Tage bis zur Abreise`;
 root.querySelectorAll('.med').forEach(e => { e.hidden = !med; });
 $('dayline').innerHTML = T.set ? `Tagesbedarf für <b>${T.tot} Tage</b> = ${T.d} Tage Urlaub − ${S.box} in den Tablettenboxen + ${S.extra} extra` : 'Bitte Abreise und Rückreise eintragen, dann erscheinen die Mengen.';
 $('seg').innerHTML = Object.entries(FILTER).map(([k, v]) => `<button type="button" data-f="${k}" aria-pressed="${k === filter}">${v}</button>`).join('');
}

/* ---------- Lookup and dialogs ---------- */
function find(kind, id) {
 for (const b of S.bags) {
  if (kind === 'bag' && b.id === id) return {arr: S.bags, o: b};
  for (const g of b.groups) {
   if (kind === 'group' && g.id === id) return {arr: b.groups, o: g, up: b.id};
   const it = kind === 'item' && g.items.find(x => x.id === id);
   if (it) return {arr: g.items, o: it, up: g.id};
  }
 }
}
const NEW = {
 bag: () => ({id: uid(), name: '', icon: 'case', color: '#034ea2', weight: 0, limit: 0, groups: [{...NEW.group(), id: uid()}]}),
 group: () => ({id: uid(), name: '', emoji: '', color: '#034ea2', hint: '', items: []}),
 item: () => ({id: uid(), text: '', qty: '', pack: 0, note: '', tag: '', dose: '', per: 0, unit: '', plus: 0, full: false, done: false}),
};
// [key, label, type or options, placeholder]
const FIELDS = {
 trip: () => [['title', 'Name der Reise', 'req']],
 bag: () => [['name', 'Name', 'req', 'z. B. Kleidungskoffer'], ['icon', 'Form', ICONS], ['color', 'Farbe', 'color'], ['weight', 'Gewicht in kg', 'number'], ['limit', 'Erlaubtes Gewicht in kg', 'number', 'z. B. 23']],
 group: () => [['name', 'Name', 'text', 'z. B. Medikamente oder Kleidung'], ['emoji', 'Symbol (Emoji)', 'text', '💊 👕 🔌 🧴 📄'], ['color', 'Farbe', 'color'], ['hint', 'Hinweis', 'text'], ['up', 'Gepäckstück', Object.fromEntries(S.bags.map(b => [b.id, b.name]))]],
 item: () => [['text', 'Was', 'req'], ['qty', 'Menge', 'text', 'z. B. 2'], ['note', 'Notiz', 'text'], ['tag', 'Markierung', {'': 'keine', ...TAG}],
  ['up', 'Liegt in', Object.fromEntries(S.bags.flatMap(b => b.groups.map(g => [g.id, b.name + (g.name ? ' › ' + g.name : '')])))],
  ['pack', 'Stück pro Packung', 'int'],
  ['per', 'Bedarf pro Tag (Menge wird berechnet)', 'number', 'z. B. 2'], ['unit', 'Einheit', 'text', 'z. B. Tabletten'], ['dose', 'Dosierung', 'text', 'z. B. 1-0-1'], ['plus', 'Zusätzliche Reserve (Stück)', 'int'], ['full', 'Nicht in der Tablettenbox: für den ganzen Urlaub rechnen', 'check']],
};
const TITLE = {trip: 'Reise', bag: 'Gepäckstück', group: 'Gruppe', item: 'Eintrag'};
let dlg = null;
function field([k, label, type, ph], v) {
 const id = `id="f-${k}"`, p = ph ? ` placeholder="${esc(ph)}"` : '';
 if (typeof type === 'object') return `<label>${label}<select ${id}>${Object.entries(type).map(([o, t]) => `<option value="${esc(o)}"${o === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
 if (type === 'check') return `<label class="chk"><input type="checkbox" ${id}${v ? ' checked' : ''}>${label}</label>`;
 if (type === 'number' || type === 'int') return `<label>${label}<input type="number" min="0" step="${type === 'int' ? 1 : 'any'}" ${id} value="${v || ''}"${p}></label>`;
 return `<label>${label}<input type="${type === 'color' ? 'color' : 'text'}" ${id} value="${esc(v)}"${type === 'req' ? ' required' : ''}${p} autocomplete="off"></label>`;
}
function openDlg(kind, {o, arr, up, add, save}) {
 const f = FIELDS[kind](), html = x => field(x, x[0] === 'up' ? up : o[x[0]]), split = f.findIndex(x => x[0] === 'pack');
 dlg = {kind, o, arr, up, add, save, f, old: S && JSON.stringify(S)};
 $('dt').textContent = TITLE[kind] + (add ? ' hinzufügen' : ' bearbeiten');
 $('fields').innerHTML = split < 0 ? f.map(html).join('') : f.slice(0, split).map(html).join('')
  + `<details${o.per || o.pack ? ' open' : ''}><summary>Packungen und Tagesbedarf, z. B. für Medikamente</summary>${f.slice(split).map(html).join('')}</details>`;
 if (!add && arr?.length > 1) $('fields').insertAdjacentHTML('beforeend', `<label>Position (1 bis ${arr.length})<input type="number" id="f-pos" min="1" max="${arr.length}" step="1" value="${arr.indexOf(o) + 1}"></label>`);
 if (kind === 'item' && o.per && !o.qty) $('f-qty').placeholder = 'automatisch: ' + (qty(o, trip()) || 'erst Reisedaten eintragen');
 $('d-del').hidden = !!add || kind === 'trip';
 $('dlg').showModal();
}
// An invalid field inside a closed <details> would block saving without any message.
$('dform').addEventListener('invalid', e => { const d = e.target.closest('details'); if (d) d.open = true; }, true);
$('dform').addEventListener('submit', e => {
 e.preventDefault();
 const {kind, o, arr, up, add, save, f} = dlg, v = {};
 for (const [k, , type] of f) {
  const el = $('f-' + k);
  v[k] = type === 'check' ? el.checked : type === 'number' || type === 'int' ? +el.value || 0 : el.value.trim();
 }
 if (f[0][2] === 'req' && !v[f[0][0]]) return;
 const to = v.up, pos = $('f-pos') ? Math.max(0, $('f-pos').value - 1) : arr?.indexOf(o);
 delete v.up;
 $('dlg').close();
 if (save) return save(v);
 Object.assign(o, v);
 if (!add) arr.splice(arr.indexOf(o), 1);
 const target = !to || (to === up && !add) ? arr : find(kind === 'item' ? 'group' : 'bag', to).o[kind === 'item' ? 'items' : 'groups'];
 target.splice(add || target !== arr ? target.length : pos, 0, o);
 changed();
});
$('d-cancel').onclick = () => $('dlg').close();
$('d-del').onclick = () => {
 const {arr, o, old} = dlg;
 arr.splice(arr.indexOf(o), 1);
 $('dlg').close();
 changed();
 toast(`„${o.text || o.name || 'Allgemein'}“ gelöscht`, undo(old));
};
/** Undo within the same list only; after a switch it would write into the wrong trip. */
const undo = (old, id = cur) => () => { if (cur !== id) return; S = JSON.parse(old); changed(); render(true); };

function toast(msg, fn, label = 'Rückgängig', stay) {
 const t = $('toast');
 t.innerHTML = `<span>${esc(msg)}</span>${fn ? `<button type="button">${label}</button>` : ''}`;
 t.hidden = false;
 clearTimeout(tt);
 if (!stay) tt = setTimeout(() => { t.hidden = true; }, 7000);
 if (fn) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
}
function asText() {
 const T = trip(), o = [S.title];
 for (const b of S.bags) {
  o.push('', b.name);
  for (const g of b.groups) {
   if (g.name) o.push(g.name + ':');
   for (const it of g.items) { const q = [qty(it, T), packTxt(it, T)].filter(Boolean).join(' = '); o.push(`- [${it.done ? 'x' : ' '}] ${it.text}${q ? ' – ' + q : ''}`); }
  }
 }
 return o.join('\n');
}
function download(name, text, type) {
 const a = document.createElement('a');
 a.href = URL.createObjectURL(new Blob([text], {type}));
 a.download = name;
 a.click();
 setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const fileName = ext => (S.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'packliste') + ext;
const eachItem = (d, fn) => d.bags.forEach(b => b.groups.forEach(g => g.items.forEach(fn)));

const DO = {
 new: () => openDlg('trip', {o: {title: ''}, add: true, save: v => guard(create({...v, bags: []}))}),
 trip: () => openDlg('trip', {o: S, save: v => { S.title = v.title; changed(); }}),
 import: () => $('file').click(),
 export: () => download(fileName('.json'), JSON.stringify(S, null, 1), 'application/json'),
 print: () => window.print(),
 dup: () => { const d = JSON.parse(JSON.stringify(S)); eachItem(d, it => { it.done = false; }); return guard(create({...d, title: S.title + ' (Kopie)', from: '', to: ''})); },
 reset: () => { const old = JSON.stringify(S); eachItem(S, it => { it.done = false; }); changed(); toast('Alle Haken entfernt', undo(old)); },
 // navigator.clipboard is missing on plain http.
 copy: () => { const t = asText(), file = () => download(fileName('.txt'), t, 'text/plain'); if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast('Kopiert'), file); else file(); },
 remove: () => guard((async () => {
  if (!await settled()) return;
  const old = S;
  await api('/' + cur, 'DELETE');
  L = L.filter(l => l.id !== cur);
  S = cur = null;
  if (L.length) await fetchList(L[0].id); else render();
  toast(`„${old.title}“ gelöscht`, () => guard(create(old)));
 })()),
};

/* ---------- Events ---------- */
root.addEventListener('click', e => {
 const more = root.querySelector('.more');
 if (!e.target.closest('.more') || e.target.closest('.more button')) more.open = false;
 const b = e.target.closest('button,a');
 if (!b) return;
 const {id} = b.dataset;
 if (b.dataset.do) DO[b.dataset.do]();
 else if (b.dataset.f) { filter = b.dataset.f; render(); root.querySelector(`[data-f="${filter}"]`).focus(); }
 else if (b.dataset.go) { e.preventDefault(); $('s-' + b.dataset.go)?.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'}); }
 else if (b.dataset.edit) openDlg(b.dataset.edit, find(b.dataset.edit, id));
 else if (b.dataset.add) {
  const k = b.dataset.add;
  openDlg(k, {o: NEW[k](), add: true, up: id, arr: k === 'bag' ? S.bags : null});
 }
});
$('list').addEventListener('change', e => {
 const r = find('item', e.target.dataset.id);
 if (!r) return;
 r.o.done = e.target.checked;
 changed();
 $(e.target.id)?.focus();
});
for (const i of ['from', 'to']) $(i).addEventListener('input', () => { S[i] = $(i).value; changed(); });
for (const i of ['box', 'extra']) $(i).addEventListener('input', () => { S[i] = Math.max(0, Math.round(+$(i).value) || 0); changed(); });
$('q').addEventListener('input', () => render());
$('lists').addEventListener('change', e => guard(open(+e.target.value)));
$('file').addEventListener('change', async e => {
 const f = e.target.files[0];
 e.target.value = '';
 if (!f) return;
 let d;
 try { d = JSON.parse(await f.text()); } catch (x) { return toast('Diese Datei ist keine Packliste.'); }
 guard(create(d).then(ok => ok && toast('Importiert')));
});
addEventListener('beforeunload', e => { if (dirty || busy) e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
 if (document.hidden) flush();
 // Coming back, e.g. from the phone: show what was ticked there.
 else if (cur && !dirty && !busy && !$('dlg').open) api('/' + cur).then(r => { if (!dirty && !busy && !$('dlg').open && r.id === cur && r.rev !== rev) { S = r.data; rev = r.rev; render(true); } }).catch(() => {});
});

guard((async () => {
 L = await api();
 let last;
 try { last = +localStorage.getItem('packlist-last'); } catch (e) {}
 const l = L.find(x => x.id === last) || L[0];
 if (l) await fetchList(l.id); else render();
})());
})();
