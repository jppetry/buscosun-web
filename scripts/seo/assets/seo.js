/**
 * Script of all static pages (scripts/seo/ui.mjs): place search, temperature now and for 48 hours, "now" on the maps,
 * sorting of the comparison table. Every page is complete without it. Data: only the own host (citytemp/v1/places/).
 */
(() => {
  const me = document.currentScript, INDEX = me.dataset.index, LIVE = me.dataset.live;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const num = (v) => (v < 0 && v > -0.05 ? 0 : v).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace('-', '−');
  const deg = (v) => String(Math.round(v) || 0).replace('-', '−') + '°';
  const HOUR = 36e5, TZ = 'Europe/Berlin';
  const part = (o) => { const f = new Intl.DateTimeFormat('de-DE', { timeZone: TZ, ...o }); return (ms) => f.format(ms); };
  const hourOf = (() => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }); return (ms) => +f.format(ms); })();
  const dayOf = part({ day: 'numeric', month: 'numeric' }), weekday = part({ weekday: 'long' }), month = part({ month: 'long' }), stamp = part({ day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  /** A file of the temperature line; null when it is missing or older than three hours — old values are never shown as current. */
  const load = async (f) => {
    try { const r = await fetch(LIVE + f); if (!r.ok) return null; const d = await r.json(); return d.schema === 1 && Date.now() - Date.parse(d.issuedAt) < 3 * HOUR ? d : null; } catch { return null; }
  };

  // ---- Search -------------------------------------------------------------------------------------------------------
  const fold = (s) => s.toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  let index;
  const places = () => (index ??= fetch(INDEX).then((r) => r.json()).then((a) => a.map(([name, path, where]) => ({ name, path, where, key: fold(name) }))).catch(() => { index = undefined; return null; }));
  let uid = 0;
  const seek = (form) => {
    const input = $('input', form), list = el('ul', 'hits'); let hits = [], at = -1;
    list.id = `hits${uid++}`; list.setAttribute('role', 'listbox'); form.append(list);
    Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': list.id, 'aria-expanded': 'false', autocomplete: 'off' }).forEach(([k, v]) => input.setAttribute(k, v));
    const mark = (i) => { at = i; $$('li', list).forEach((li, k) => li.setAttribute('aria-selected', k === i)); input.setAttribute('aria-activedescendant', i >= 0 ? `${list.id}-${i}` : ''); };
    const show = async () => {
      const q = fold(input.value), all = await places(); if (fold(input.value) !== q) return;
      list.textContent = ''; hits = []; at = -1;
      if (q && !all) { const li = el('li'); li.append(el('p', '', 'Die Ortsliste ist gerade nicht erreichbar.')); list.append(li); }
      else if (q) {
        const rank = (p) => (p.key === q ? 0 : p.key.startsWith(q) ? 1 : ` ${p.key}`.includes(` ${q}`) ? 2 : q.length > 2 && p.key.includes(q) ? 3 : 9);
        hits = all.map((p) => [rank(p), p]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, 7).map(([, p]) => p);
        hits.forEach((p, i) => { const li = el('li'), a = el('a', '', p.name); li.id = `${list.id}-${i}`; li.setAttribute('role', 'option'); a.href = p.path; a.tabIndex = -1; a.append(el('span', '', p.where)); li.append(a); list.append(li); });
        if (!hits.length) { const li = el('li'); li.append(el('p', '', `Kein Ort zu „${input.value.trim()}“ in dieser Liste.`)); list.append(li); const more = el('li'), a = el('a', '', 'Auf der Wetterkarte suchen'); a.href = '/wetterkarte'; more.append(a); list.append(more); }
      }
      input.setAttribute('aria-expanded', String(!!hits.length));
    };
    input.addEventListener('input', show); input.addEventListener('focus', () => { places(); if (input.value) show(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (hits.length) { e.preventDefault(); mark((at + (e.key === 'ArrowDown' ? 1 : -1 + (at < 0 ? 1 : 0)) + hits.length) % hits.length); } }
      else if (e.key === 'Escape' && list.childNodes.length) { e.preventDefault(); e.stopPropagation(); list.textContent = ''; hits = []; input.setAttribute('aria-expanded', 'false'); }
    });
    form.addEventListener('submit', async (e) => { e.preventDefault(); await show(); const p = hits[Math.max(at, 0)]; if (p) location.href = p.path; else input.focus(); });
    document.addEventListener('click', (e) => { if (!form.contains(e.target)) list.textContent = ''; });
  };
  $$('form.search').forEach(seek);
  const find = $('.find');
  if (find && window.HTMLDialogElement) find.addEventListener('click', (e) => {
    const own = $('main form.search input'); e.preventDefault();
    if (own) { own.scrollIntoView({ block: 'center' }); own.focus(); return; }
    let d = $('dialog.seek');
    if (!d) {
      d = el('dialog', 'seek'); d.setAttribute('aria-label', 'Ort suchen');
      d.innerHTML = '<button type="button" class="x">Schließen</button><form class="search" role="search"><label for="seek">Ort oder Region</label><div class="row"><input id="seek" type="search" placeholder="Zum Beispiel Freiburg"><button class="btn">Suchen</button></div></form>';
      document.body.append(d); seek($('form', d)); $('.x', d).onclick = () => d.close(); d.addEventListener('click', (x) => { if (x.target === d) d.close(); });
    }
    d.showModal(); $('input', d).focus();
  });
  document.addEventListener('click', (e) => { const m = $('.menu[open]'); if (m && !m.contains(e.target)) m.open = false; });

  // ---- Place page: now and 48 hours ---------------------------------------------------------------------------------
  const live = $('[data-place]');
  const place = async () => {
    const { place: slug, file, norm } = live.dataset, now = $('.now'), box = $('.curve'), note = $('.next .note');
    const d = await load(file), all = d?.places?.[slug];
    const i0 = d ? Math.round((Date.now() - d.t0Ms) / HOUR) : 0;
    if (!all || i0 < 0 || all.length - i0 < 12) {
      now.textContent = 'Die aktuelle Temperatur ist gerade nicht abrufbar. Die ganze Vorhersage steht in der App.';
      $('.off', box).textContent = 'Der Verlauf ist gerade nicht abrufbar.'; return;
    }
    const v = all.slice(i0, i0 + 49).map((x) => x / 10), t0 = d.t0Ms + i0 * HOUR, at = (i) => t0 + i * HOUR, h0 = hourOf(t0);
    const ix = v.map((_, i) => i), until = (hour, from = 0) => { let i = from; while (i < v.length - 1 && !(i > from && hourOf(at(i)) === hour)) i++; return i; };
    const ext = (a, b, f) => f(...v.slice(a, b + 1)), says = [];
    const nine = until(9), eve = until(21);
    if (h0 < 9) says.push(`Bis zum Morgen bis ${num(ext(0, nine, Math.min))} °C, heute bis ${num(ext(0, eve, Math.max))} °C.`);
    else {
      if (h0 < 15) says.push(`Heute bis ${num(ext(0, eve, Math.max))} °C,`);
      const morrow = until(21, nine);
      says.push(`${h0 < 15 ? 'nachts' : 'Nachts'} bis ${num(ext(0, nine, Math.min))} °C, morgen bis ${num(ext(nine, morrow, Math.max))} °C.`);
    }
    const [hi, lo] = norm.split(';')[new Date(t0).getMonth()].split(',').map(Number);
    now.textContent = ''; now.append(el('strong', '', `${num(v[0])} °C`), `um ${h0} Uhr. ${says.join(' ')}`, el('small', '', `Üblich im ${month(t0)}: ${deg(hi)} am Tag, ${deg(lo)} in der Nacht.`));
    const min = Math.min(...v), max = Math.max(...v), span = Math.max(max - min, 4), y = (x) => 78 - (x - min) / span * 58, x = (i) => i / (v.length - 1) * 100;
    const pts = v.map((q, i) => `${x(i).toFixed(2)},${y(q).toFixed(2)}`).join(' ');
    const zero = min < -0.3 && max > 0.3 ? `<line x1="0" x2="100" y1="${y(0)}" y2="${y(0)}" stroke="#8FA9BD" stroke-width="1.5" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>` : '';
    box.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Temperaturverlauf der nächsten 48 Stunden zwischen ${num(min)} und ${num(max)} Grad"><polygon points="0,100 ${pts} 100,100" fill="#F3DFC8"/>${zero}<polyline points="${pts}" fill="none" stroke="#B8622F" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
    for (const [i, c] of [[v.indexOf(max), 'up'], [v.indexOf(min), 'dn']]) { const e = el('em', c, `${num(v[i])}°`); e.style.cssText = `left:${Math.min(95, Math.max(5, x(i)))}%;top:${y(v[i])}%`; box.append(e); }
    const small = innerWidth < 700;
    for (const i of ix) { const h = hourOf(at(i)); if (h % (small ? 12 : 6) || x(i) > 98 || x(i) < 1) continue; const s = el('span', `tk${h ? '' : ' mid'}`, h ? `${h} Uhr` : weekday(at(i)).slice(0, small ? 2 : 20)); s.style.left = `${x(i)}%`; box.append(s); }
    const cur = el('div', 'cur'), dot = el('i'), tip = el('span'); cur.append(dot, tip); cur.hidden = true; box.append(cur);
    const move = (e) => { const r = box.getBoundingClientRect(), i = Math.max(0, Math.min(v.length - 1, Math.round((e.clientX - r.left) / r.width * (v.length - 1)))); cur.hidden = false; cur.style.left = `${x(i)}%`; cur.classList.toggle('r', x(i) > 65); dot.style.top = `${y(v[i])}%`; tip.textContent = `${weekday(at(i)).slice(0, 2)}, ${hourOf(at(i))} Uhr: ${num(v[i])} °C`; };
    box.addEventListener('pointermove', move); box.addEventListener('pointerdown', move); box.addEventListener('pointerleave', () => { cur.hidden = true; });
    const list = el('ul', 'hours'); for (const i of ix) { const li = el('li'); li.append(el('span', '', `${weekday(at(i)).slice(0, 2)}, ${hourOf(at(i))} Uhr`), el('b', '', `${num(v[i])} °C`)); list.append(li); }
    const tab = $('.next .tab'); tab.append(list); tab.hidden = false;
    note.textContent = `buscosun Fusion aus mehreren Wettermodellen und Messwerten, stündlich erneuert. Stand ${stamp(Date.parse(d.issuedAt))} Uhr.`;
  };
  if (live) place();

  // ---- Maps and comparison table ------------------------------------------------------------------------------------
  const STOPS = [[-12, [44, 74, 128]], [0, [104, 150, 176]], [9, [205, 196, 160]], [19, [217, 156, 92]], [31, [178, 74, 38]]];
  const tint = (t) => { let i = 0; while (i < STOPS.length - 2 && t > STOPS[i + 1][0]) i++; const [a, p] = STOPS[i], [b, q] = STOPS[i + 1], f = Math.max(0, Math.min(1, (t - a) / (b - a))); return `rgb(${p.map((c, k) => Math.round(c + (q[k] - c) * f))})`; };
  const fig = $('figure[data-map]');
  const maps = async () => {
    const map = $('.map', fig), dots = $$('.dot', map), tags = $$('.tag', map), leg = $('.leg', fig), normal = leg.innerHTML;
    const tip = el('span', 'tip'); tip.hidden = true; map.append(tip);
    dots.forEach((d) => { d.dataset.c = d.style.background; d.dataset.v = d.dataset.m; });
    const over = (e) => { const d = e.target.closest('.dot'); tip.hidden = !d; if (d) { tip.textContent = `${d.title || d.dataset.n}, ${d.dataset.v}`; if (d.title) { d.dataset.n = d.title; d.title = ''; } tip.style.left = `${Math.max(14, Math.min(86, parseFloat(d.style.left)))}%`; tip.style.top = d.style.top; } };
    map.addEventListener('pointerover', over); map.addEventListener('pointerleave', () => { tip.hidden = true; });
    const d = await load('now.json'); if (!d) return;
    const i = Math.round((Date.now() - d.t0Ms) / HOUR), val = (s) => { const a = d.places[s]; return a && a[i] != null ? a[i] / 10 : null; };
    const got = dots.map((x) => val(x.dataset.s)).filter((x) => x != null); if (got.length < dots.length / 2) return;
    const lo = Math.min(...got), hi = Math.max(...got), when = `${hourOf(d.t0Ms + i * HOUR)} Uhr`;
    tags.forEach((t) => { t.dataset.n = t.textContent; });
    const pick = $('.pick', fig), set = (isNow) => {
      dots.forEach((x) => { const t = val(x.dataset.s), on = isNow && t != null; x.style.background = isNow ? (on ? tint(t) : '#B9AE94') : x.dataset.c; x.dataset.v = isNow ? (on ? `${num(t)} °C` : 'keine Daten') : x.dataset.m; });
      tags.forEach((x) => { const t = val(x.dataset.s); x.textContent = isNow && t != null ? `${x.dataset.n} ${deg(t)}` : x.dataset.n; });
      if (isNow) { leg.textContent = ''; const bar = el('i'); bar.style.background = `linear-gradient(90deg,${[0, .25, .5, .75, 1].map((f) => tint(lo + (hi - lo) * f)).join()})`; leg.append(el('span', '', `${num(lo)} °C`), bar, el('span', '', `${num(hi)} °C`), ` Temperatur um ${when}`); } else leg.innerHTML = normal;
      $$('button', pick).forEach((b) => b.setAttribute('aria-pressed', String((b.value === 'now') === isNow)));
    };
    pick.hidden = false; pick.onclick = (e) => { const b = e.target.closest('button'); if (b) set(b.value === 'now'); }; set(true);
    const head = $('.cmp thead tr'); if (!head) return;
    const th = el('th', '', 'Jetzt'); th.scope = 'col'; head.firstElementChild.after(th);
    $$('.cmp tbody tr').forEach((r) => { const t = val(r.dataset.s), c = el('td', 'nowc', t == null ? '–' : `${num(t)} °C`); r.firstElementChild.after(c); r.dataset.now = t ?? -99; });
    const b = el('button', '', 'Jetzt'); b.type = 'button'; b.value = 'now'; b.setAttribute('aria-pressed', 'false'); $('.pick.sort > span').after(b);
  };
  if (fig) maps();
  const sort = $('.pick.sort');
  if (sort) { sort.hidden = false; sort.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return; const k = b.value, body = $('.cmp tbody');
    $$('button', sort).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $$('tr', body).sort((p, q) => (k === 'name' ? p.cells[0].textContent.localeCompare(q.cells[0].textContent, 'de') : (+q.dataset[k] || 0) - (+p.dataset[k] || 0))).forEach((r) => body.append(r));
  }; }
})();
