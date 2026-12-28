{
const $ = (id) => document.getElementById(id);
const D = window.LAB;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- pages ---------- */
const views = ['home', 'lab', 'therapy', 'findings', 'practice', 'about'];
function route() {
  const v = views.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  document.querySelectorAll('main>section').forEach((s) => s.classList.toggle('on', s.dataset.view === v));
  document.querySelectorAll('nav a').forEach((a) => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = v === 'home' ? 'Rewire' : 'Rewire: ' + document.querySelector(`nav a[href="#${v}"]`).textContent.toLowerCase();
  scrollTo(0, 0);
  hero.on = v === 'home';
  if (v === 'lab') live.draw();
}
addEventListener('hashchange', route);

/* ---------- the brain picture shared by the home page and the live lab ---------- */
const SHAPE = 'M60 250C40 150 120 60 240 48C330 20 450 40 520 100C600 140 625 230 585 300C560 345 500 350 455 345C440 400 380 420 330 385C270 400 190 385 160 345C105 345 68 310 60 250Z';
const STEM = 'M395 380C410 420 415 445 408 468L455 468C462 430 455 395 450 345Z';
function layout(count) {
  const test = document.createElement('canvas').getContext('2d'), p = new Path2D(SHAPE);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let pts = [];
  for (let gap = 14; pts.length < count; gap -= 0.25) {
    pts = [];
    for (let y = 40; y < 420; y += gap)
      for (let x = 50; x < 620; x += gap) {
        const px = x + (Math.round(y / gap) % 2 ? gap / 2 : 0), py = y;
        if (test.isPointInPath(p, px, py)) pts.push([px, py]);
      }
  }
  while (pts.length > count) pts.splice(Math.floor(rnd() * pts.length), 1);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return pts.map(([x, y], i) => ({ x, y, layer: Math.floor((i * 8) / count) }));
}
const DOTS = layout(1024);
const R = 4.3;
function sizeCanvas(c) {
  const k = Math.min(devicePixelRatio || 1, 2);
  c.width = 640 * k; c.height = 470 * k;
  const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); return g;
}
function silhouette(g) {
  g.clearRect(0, 0, 640, 470);
  g.fillStyle = '#d98a7d'; g.fill(new Path2D(STEM));
  g.fillStyle = '#7d2f35'; g.fill(new Path2D(SHAPE));
}
const glowColor = (v) => {
  const a = [255, 180, 166], b = [255, 225, 90], c = [255, 255, 240], t = Math.min(1, v);
  const [p, q, u] = t < 0.6 ? [a, b, t / 0.6] : [b, c, (t - 0.6) / 0.4];
  return `rgb(${p.map((x, i) => Math.round(x + (q[i] - x) * u)).join()})`;
};

/* ---------- home: twinkling brain ---------- */
const hero = { on: true, g: sizeCanvas($('herobrain')), glow: new Float32Array(1024) };
function heroFrame() {
  if (hero.on) {
    for (let k = 0; k < 18; k++) hero.glow[Math.floor(Math.random() * 1024)] = 0.6 + Math.random() * 0.4;
    silhouette(hero.g);
    DOTS.forEach((d, i) => {
      hero.glow[i] *= 0.9;
      hero.g.fillStyle = glowColor(hero.glow[i]);
      hero.g.beginPath(); hero.g.arc(d.x, d.y, R, 0, 7); hero.g.fill();
    });
  }
  if (!still) setTimeout(() => requestAnimationFrame(heroFrame), 60);
}

/* ---------- live lab ---------- */
const live = (() => {
  const c = $('live'), g = sizeCanvas(c), dead = new Uint8Array(1024), glow = new Float32Array(1024);
  const st = { tool: 'damage', brush: 34, prompt: 0, ready: false, healthy: [], healthyScore: null, id: 0, hover: null, painting: false };
  let worker = null, timer = 0, fading = 0;
  const tools = [['damage', 'Damage'], ['repair', 'Repair']], sizes = [['18', 'Small'], ['34', 'Medium'], ['56', 'Large']];
  const presets = [['small', 'Small stroke'], ['large', 'Large stroke'], ['late', 'Stroke in last layers'], ['scatter', 'Scattered damage'], ['heal', 'Heal all']];
  $('tool').innerHTML = tools.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
  $('bsize').innerHTML = sizes.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
  $('presets').innerHTML = presets.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('');
  $('layers').innerHTML = Array.from({ length: 8 }, (_, i) => `<span><i><s style="width:100%"></s></i>${i + 1}</span>`).join('');

  function draw() {
    silhouette(g);
    DOTS.forEach((d, i) => {
      g.fillStyle = dead[i] ? '#2b1013' : glowColor(glow[i]);
      g.beginPath(); g.arc(d.x, d.y, R, 0, 7); g.fill();
    });
    if (st.hover) {
      g.strokeStyle = st.tool === 'damage' ? '#ffffff' : '#ffe15a'; g.lineWidth = 2; g.setLineDash([5, 4]);
      g.beginPath(); g.arc(st.hover[0], st.hover[1], st.brush, 0, 7); g.stroke(); g.setLineDash([]);
    }
  }
  function fade() {
    let any = false;
    for (let i = 0; i < 1024; i++) if (glow[i] > 0.02) { glow[i] *= 0.92; any = true; } else glow[i] = 0;
    draw();
    if (any && !still) fading = requestAnimationFrame(fade);
  }
  function summary() {
    const n = dead.reduce((a, b) => a + b, 0);
    $('lost').textContent = n ? `Damaged: ${n * 4} of 4,096 cells (${Math.round((n / 1024) * 100)}%).` : 'No cells damaged yet.';
    document.querySelectorAll('#layers s').forEach((s, l) => {
      const alive = DOTS.filter((d, i) => d.layer === l && !dead[i]).length;
      s.style.width = (alive / 128) * 100 + '%';
    });
    document.querySelectorAll('#tool button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === st.tool));
    document.querySelectorAll('#bsize button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.v === st.brush));
  }
  function pos(e) {
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 640, ((e.clientY - r.top) / r.height) * 470];
  }
  function paint(x, y, rad = st.brush, value = st.tool === 'damage' ? 1 : 0) {
    DOTS.forEach((d, i) => { if ((d.x - x) ** 2 + (d.y - y) ** 2 <= rad * rad) dead[i] = value; });
  }
  c.addEventListener('pointerdown', (e) => { st.painting = true; c.setPointerCapture(e.pointerId); const [x, y] = pos(e); paint(x, y); st.hover = [x, y]; draw(); summary(); });
  c.addEventListener('pointermove', (e) => { const [x, y] = pos(e); st.hover = e.pointerType === 'mouse' || st.painting ? [x, y] : null; if (st.painting) { paint(x, y); summary(); } draw(); });
  c.addEventListener('pointerup', () => { st.painting = false; schedule(); });
  c.addEventListener('pointercancel', () => { st.painting = false; schedule(); });
  c.addEventListener('pointerleave', () => { st.hover = null; draw(); });
  $('tool').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.tool = b.dataset.v; summary(); } };
  $('bsize').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.brush = +b.dataset.v; summary(); } };
  $('presets').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const v = b.dataset.v;
    dead.fill(0);
    if (v === 'small') paint(150, 230, 45, 1);
    if (v === 'large') paint(200, 210, 115, 1);
    if (v === 'late') paint(500, 200, 90, 1);
    if (v === 'scatter') { let s = 3; DOTS.forEach((d, i) => { s = (s * 16807) % 2147483647; dead[i] = s / 2147483647 < 0.3 ? 1 : 0; }); }
    draw(); summary(); schedule(0);
  };
  $('prompt').onchange = (e) => { st.prompt = +e.target.value; ask('healthy'); schedule(0); };

  function damaged() {
    const out = [];
    DOTS.forEach((d, i) => {
      if (!dead[i]) return;
      const k = i - d.layer * 128;
      for (let j = 0; j < 4; j++) out.push([d.layer, k * 4 + j]);
    });
    return out;
  }
  const jobs = {};
  function ask(kind) {
    if (!st.ready) return;
    const id = ++st.id;
    jobs[id] = kind;
    if (kind === 'now') { $('now').textContent = ''; $('nowlab').textContent = 'Your AI is writing…'; }
    worker.postMessage({ type: 'run', id, prompt: st.prompt, mlp: kind === 'healthy' ? [] : damaged(), heads: [], length: 40 });
  }
  function schedule(wait = 250) { clearTimeout(timer); timer = setTimeout(() => ask('now'), wait); }
  const clean = (t) => t.replace(/\s*\n+\s*/g, ' … ').trimEnd();
  function onMessage(e) {
    const m = e.data;
    if (m.type === 'ready') {
      st.ready = true; st.meta = m.meta;
      $('prompt').innerHTML = m.meta.prompts.map((p, i) => `<option value="${i}"></option>`).join('');
      $('prompt').querySelectorAll('option').forEach((o, i) => (o.textContent = m.meta.prompts[i].text));
      $('status').textContent = '';
      ask('healthy'); ask('now');
      return;
    }
    if (m.type === 'error') { fail(); return; }
    const kind = jobs[m.id];
    const prompt = st.meta.prompts[st.prompt].text;
    if (m.type === 'words' && kind === 'healthy') {
      $('healthy').textContent = prompt + clean(m.text);
    }
    if (m.type === 'words' && kind === 'now' && m.id === st.id) {
      $('now').textContent = prompt + clean(m.text);
      const a = m.act;
      if (a) for (let l = 0; l < 8; l++) {
        let top = 1e-6; const v = new Float32Array(128);
        for (let k = 0; k < 128; k++) { const o = l * 512 + k * 4; v[k] = a[o] + a[o + 1] + a[o + 2] + a[o + 3]; if (v[k] > top) top = v[k]; }
        DOTS.forEach((d, i) => { if (d.layer === l) glow[i] = Math.max(glow[i] * 0.5, (v[i - l * 128] / top) ** 1.5); });
      }
      cancelAnimationFrame(fading); draw();
      if (m.done) { $('nowlab').textContent = dead.some((x) => x) ? 'Your damaged AI' : 'Your AI (no damage yet)'; if (!still) fading = requestAnimationFrame(fade); else { glow.fill(0); draw(); } }
    }
    if (m.type === 'score') {
      const pct = Math.round(m.score * 100);
      if (kind === 'healthy') { st.healthyScore = pct; $('healthymark').style.left = pct + '%'; $('hscore').textContent = `Healthy AI: ${pct}% (white line)`; }
      if (kind === 'now' && m.id === st.id) {
        $('score').textContent = pct + '%';
        $('scorebar').style.width = pct + '%';
        if (st.healthyScore !== null) $('score').title = `Healthy: ${st.healthyScore}%`;
      }
    }
  }
  function fail() {
    $('status').textContent = "The live AI couldn't start. It needs the site to be opened from its web address, such as its GitHub Pages link, not from a file on your computer.";
    $('healthy').textContent = '–'; $('now').textContent = '–';
  }
  function start() {
    try {
      worker = new Worker('brain.js');
      worker.onmessage = onMessage;
      worker.onerror = fail;
      worker.postMessage({ type: 'load', base: new URL('.', location.href).href });
      $('status').textContent = 'Loading the AI (about 5 MB)…';
    } catch (err) { fail(); }
  }
  summary(); draw();
  return { start, draw };
})();

/* ---------- therapy lab (recorded GPT-2 runs) ---------- */
{
  const H = D.healthy, cats = H.cats;
  const areas = [['early', 'First layers'], ['middle', 'Middle layers'], ['late', 'Last layers']];
  const sizes = [[25, 'Small, 25%'], [40, 'Medium, 40%'], [55, 'Large, 55%']], thers = [['common', 'Practice common words'], ['unusual', 'Practice unusual words'], ['fake', 'Fake therapy']], sess = [0, 5, 10, 20, 30];
  let s = { area: null, size: 40, ther: null, step: 0 };
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const xs = [[50, 235], [235, 420], [420, 612]], zone = (x) => (x < 235 ? 0 : x < 420 ? 1 : 2);
  const svg = $('tbrain');
  svg.innerHTML = `<defs><clipPath id="tc"><path d="${SHAPE}"/></clipPath></defs><path d="${STEM}" fill="#d98a7d"/><path d="${SHAPE}" fill="#7d2f35"/>` + areas.map((a, i) => { const [x0, x1] = xs[i]; return `<g class="zone" tabindex="0" role="button" data-i="${i}" aria-label="Damage the ${a[1].toLowerCase()}"><g clip-path="url(#tc)"><rect class="hit" x="${x0 + 2}" y="38" width="${x1 - x0 - 4}" height="374"/><g class="dots" pointer-events="none"></g></g></g>`; }).join('') + areas.map((a, i) => { const x = [152, 327, 503][i]; return `<g pointer-events="none"><rect x="${x - 70}" y="196" width="140" height="28" rx="6" fill="#0c2423" opacity=".82"/><text x="${x}" y="215" fill="#fff" text-anchor="middle" font-size="15" font-weight="700" font-family="Figtree,sans-serif">${a[1]}</text></g>`; }).join('');
  const path = svg.querySelector('clipPath path'), dots = areas.map(() => []);
  for (let y = 48; y < 415; y += 17) for (let x = 56; x < 610; x += 17) { const p = svg.createSVGPoint(); p.x = x + ((y / 17) % 2 > 1 ? 8 : 0) + rnd() * 4; p.y = y + rnd() * 4; if (path.isPointInFill(p)) dots[zone(p.x)].push([p.x, p.y, rnd()]); }
  svg.querySelectorAll('.dots').forEach((g, i) => (g.innerHTML = dots[i].map((d) => `<circle cx="${d[0].toFixed(1)}" cy="${d[1].toFixed(1)}" r="5.6"/>`).join('')));
  const seg = (id, list, fn) => { $(id).innerHTML = list.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join(''); $(id).onclick = (e) => { const b = e.target.closest('button'); if (b) fn(b.dataset.v); }; };
  seg('size', sizes, (v) => { s.size = +v; s.step = 0; s.ther = null; draw(); });
  seg('ther', thers, (v) => { s.ther = v; s.step = 4; draw(); });
  $('step').oninput = (e) => { s.step = +e.target.value; draw(); };
  $('heal').onclick = () => { s = { area: null, size: 40, ther: null, step: 0 }; draw(); };
  const pick = (e) => { const z = e.target.closest('.zone'); if (z) { s.area = +z.dataset.i; s.ther = null; s.step = 0; draw(); } };
  svg.onclick = pick; svg.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } };
  function draw() {
    const a = s.area === null ? null : areas[s.area], r = a && D.strokes[`${a[0]}-${s.size}`], t = r && s.ther ? r[s.ther] : null, n = !r ? H : t ? t.steps[s.step] : r.common.steps[0];
    svg.querySelectorAll('.zone').forEach((z, i) => { z.classList.toggle('on', i === s.area); z.querySelectorAll('circle').forEach((c, j) => c.setAttribute('fill', i === s.area && dots[i][j][2] < s.size / 100 ? '#2b1013' : '#ffb4a6')); });
    $('size').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.v === s.size));
    $('ther').querySelectorAll('button').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.v === s.ther); b.disabled = !r; });
    $('step').disabled = !t; $('step').value = s.step; $('heal').disabled = !r;
    $('stepl').textContent = !r ? 'Click an area of the brain first' : !t ? 'Now pick a therapy' : `After ${sess[s.step]} practice rounds`;
    const sp = !r ? H.talk : t && s.step === 4 ? t.talk : r.talk;
    $('ask').textContent = !r ? 'Healthy GPT-2, asked how to make a peanut butter sandwich:' : t && s.step === 4 ? 'After therapy, asked about the sandwich:' : 'After the stroke, asked about the sandwich:';
    $('talk').textContent = sp[0].replace(/\s*\n+\s*/g, ' … ').trim();
    $('tscore').textContent = Math.round(n.c * 50 + n.u * 50);
    $('split').textContent = `Common words: ${Math.round(n.c * 50)} of 50. Unusual words: ${Math.round(n.u * 50)} of 50. None were practiced in therapy.`;
    $('quiz').innerHTML = H.words.map((w, i) => [w, cats[n.a[i]], n.a[i] === i % 10]).filter((_, i) => [0, 2, 5, 7, 8, 10, 12, 15, 17, 18].includes(i)).map(([w, g, ok]) => `<li>${w}<span class="${ok ? 'ok' : 'no'}">${g}</span></li>`).join('');
  }
  draw();
}

/* ---------- live lab: layer map ---------- */
if (D.livemap) {
  const L = D.livemap, avg = (v) => v.reduce((a, b) => a + b, 0) / v.length, h = Math.round(L.healthy * 100);
  $('map').innerHTML = L.byLayer.map((v, i) => { const m = Math.round(avg(v) * 100), lo = Math.round(Math.min(...v) * 100), hi = Math.round(Math.max(...v) * 100);
    return `<div class="row"><span>Half of layer ${i + 1} lost</span><div class="bar"><i class="${i ? '' : 'b'}" style="width:${m}%"></i><em style="left:${lo}%;width:${Math.max(1, hi - lo)}%"></em></div><b>${m}%</b></div>`; }).join('');
  $('mapnote').textContent = `Healthy AI: ${h}% of next words guessed right in the test sentences. Bars show the average of five tries, and the brackets show the lowest and highest. Spread thinly instead, losing just 5% of cells across every layer dropped the score to ${Math.round(avg(L.dose[0][1]) * 100)}%.`;
}

/* ---------- findings ---------- */
{
  const met = (v, ci, c) => `<div class="m"><div class="bar"><i class="${c}" style="width:${v}%"></i>${ci ? `<em style="left:${Math.max(0, v - ci)}%;width:${Math.min(100, v + ci) - Math.max(0, v - ci)}%"></em>` : ''}</div><b>${v}%${ci != null ? ` <small>±${ci || '<1'}</small>` : ''}</b></div>`;
  const table = (G) => '<div class="pair hd"><span></span><span>New words sorted right</span><span>Next word guessed right in stories</span></div>' + G.rows.map((r) => `<div class="pair"><div><b></b><small></small></div>${met(r[2], r[5], 'b')}${met(r[3], r[6], '')}<q></q></div>`).join('');
  const fill = (el, G) => {
    el.innerHTML = table(G);
    el.querySelectorAll('.pair:not(.hd)').forEach((p, i) => {
      p.querySelector('b').textContent = G.rows[i][0];
      p.querySelector('small').textContent = G.rows[i][1];
      const q = p.querySelector('q');
      if (G.rows[i][4]) q.textContent = G.rows[i][4].replace(/\s*\n+\s*/g, ' … ').trim(); else q.remove();
    });
  };
  const G = D.timing; $('wt').textContent = G.title; $('wp').textContent = G.text; $('wn').textContent = G.note; fill($('wb'), G);
  if (D.robust) { $('rt').textContent = D.robust.title; $('rp').textContent = D.robust.text; fill($('rb'), D.robust); } else $('robust').remove();
  const F = D.study; $('find').textContent = F.title; $('findp').textContent = F.text; $('findn').textContent = F.note;
  $('bars').innerHTML = F.rows.map((r) => `<div class="row"><span></span><div class="bar"><i class="${r[2]}" style="width:${r[1]}%"></i>${r[3] ? `<em style="left:${r[1] - r[3]}%;width:${2 * r[3]}%"></em>` : ''}</div><b>${r[1]}%${r[3] ? ` <small class="soft" style="font-size:13px">±${r[3]}</small>` : ''}</b></div>`).join('');
  $('bars').querySelectorAll('.row>span').forEach((s, i) => (s.textContent = F.rows[i][0]));
}

/* ---------- practice ---------- */
{
  const W = { bird: ['robin sparrow parrot dove crow', 'penguin ostrich flamingo peacock owl', 'Which birds do you see near home?'], fruit: ['apple banana orange grape cherry', 'coconut papaya fig guava pomegranate', 'Which fruit do you like best?'], vegetable: ['carrot broccoli lettuce cabbage celery', 'artichoke leek radish yam kale', 'What dish would you make with it?'], furniture: ['chair table sofa bed desk', 'hammock stool ottoman cradle footstool', 'Where is your favorite place to sit?'], vehicle: ['car bus truck van taxi', 'canoe sled tractor scooter blimp', 'Where would you like to travel?'], sport: ['tennis soccer baseball golf swimming', 'archery curling fencing bowling sailing', 'Which sport did you enjoy, or like to watch?'], tool: ['hammer saw drill wrench pliers', 'crowbar anvil tweezers rake chisel', 'What have you built or fixed?'], insect: ['ant bee fly wasp mosquito', 'ladybug moth termite mantis dragonfly', 'Do any insects bother you in summer?'], animal: ['dog cat horse cow rabbit', 'otter badger llama yak hedgehog', 'Have you ever had a pet?'], clothing: ['shirt shoe hat coat sock', 'apron poncho kimono scarf vest', 'What do you like to wear on a cold day?'] };
  const kinds = Object.keys(W), mix = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((v) => v[1]), card = $('card');
  let g = null;
  const say = (w) => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(w); u.lang = 'en-US'; u.rate = 0.8; speechSynthesis.speak(u); } catch (e) {} };
  function intro() { card.innerHTML = '<p style="font-size:20px">Eight words, no time limit. Choose a set to begin.</p><div class="seg"><button type="button" class="go" data-a="0">Everyday words</button><button type="button" class="go" data-a="1">Less common words</button></div>'; }
  function show() {
    const [k, w] = g.list[g.i]; g.opts = mix([k, ...mix(kinds.filter((x) => x !== k)).slice(0, 2)]); g.miss = 0;
    card.innerHTML = `<div class="prog"><i style="width:${(g.i / 8) * 100}%"></i></div><p>Word ${g.i + 1} of 8</p><div id="word">${w}</div>${'speechSynthesis' in window ? '<button type="button" data-a="say">Hear the word</button>' : ''}<p style="margin:16px auto 0;font-size:20px">What kind of thing is it?</p><div class="seg pick">${g.opts.map((o) => `<button type="button" data-k="${o}">${o}</button>`).join('')}</div><p id="msg"></p><button type="button" class="go" data-a="next" hidden>${g.i < 7 ? 'Next word' : 'Finish'}</button>`;
  }
  card.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a, o = b.dataset.k;
    if (a === '0' || a === '1') { g = { i: 0, first: 0, list: mix(kinds).slice(0, 8).map((k) => [k, mix(W[k][a].split(' '))[0]]) }; show(); }
    else if (a === 'say') say(g.list[g.i][1]);
    else if (a === 'next') { if (++g.i < 8) { show(); card.querySelector('[data-k]').focus({ preventScroll: true }); } else card.innerHTML = `<div class="prog"><i style="width:100%"></i></div><div id="word">Well done</div><p style="font-size:20px">You sorted ${g.first} of 8 words on the first try. The conversations matter as much as the score.</p><div class="seg"><button type="button" class="go" data-a="again">Practice again</button></div>`; }
    else if (a === 'again') intro();
    else if (o) {
      const [k] = g.list[g.i];
      if (o === k) { if (!g.miss) g.first++; b.className = 'yes'; card.querySelectorAll('[data-k]').forEach((x) => (x.disabled = true)); $('msg').innerHTML = '<b>Yes.</b> Talk about it: <span></span>'; $('msg').querySelector('span').textContent = W[k][2]; card.querySelector('[data-a=next]').hidden = false; }
      else { g.miss = 1; b.disabled = true; $('msg').textContent = 'Not that one. Take your time and try another.'; }
    }
  };
  intro();
}

route();
heroFrame();
live.start();
}
