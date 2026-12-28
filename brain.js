// A tiny story-writing language AI (TinyStories-3M, 8 layers) that runs in the browser.
// Damage is applied by switching off memory cells (MLP neurons) and attention heads.
const Brain = (() => {
  let M = null, T = {}, mlpOn = [], headOn = [], act = null;

  function half(u) {
    const s = u & 0x8000 ? -1 : 1, e = (u >> 10) & 31, f = u & 1023;
    if (e === 0) return s * f * 2 ** -24;
    if (e === 31) return f ? NaN : s * Infinity;
    return s * (1 + f / 1024) * 2 ** (e - 15);
  }

  function load(meta, buffer) {
    M = meta;
    const raw = new Uint16Array(buffer);
    const table = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) table[i] = half(i);
    let at = 0;
    for (const [name, shape] of meta.tensors) {
      const n = shape.reduce((a, b) => a * b, 1), a = new Float32Array(n);
      for (let i = 0; i < n; i++) a[i] = table[raw[at + i]];
      T[name] = a;
      at += n;
    }
    heal();
  }

  function heal() {
    mlpOn = Array.from({ length: M.layers }, () => new Float32Array(M.ffn).fill(1));
    headOn = Array.from({ length: M.layers }, () => new Float32Array(M.heads).fill(1));
  }

  function setDamage(mlpDead, headDead) {
    heal();
    for (const [l, i] of mlpDead) mlpOn[l][i] = 0;
    for (const [l, h] of headDead) headOn[l][h] = 0;
  }

  function norm(x, w, b) {
    const n = x.length;
    let mu = 0, v = 0;
    for (let i = 0; i < n; i++) mu += x[i];
    mu /= n;
    for (let i = 0; i < n; i++) v += (x[i] - mu) ** 2;
    const r = 1 / Math.sqrt(v / n + 1e-5), y = new Float32Array(n);
    for (let i = 0; i < n; i++) y[i] = (x[i] - mu) * r * w[i] + b[i];
    return y;
  }

  function mat(W, x, rows, cols, bias) {
    const y = new Float32Array(rows);
    for (let r = 0; r < rows; r++) {
      let s = bias ? bias[r] : 0;
      const o = r * cols;
      for (let c = 0; c < cols; c++) s += W[o + c] * x[c];
      y[r] = s;
    }
    return y;
  }

  // One token in, logits for the next token out. cache holds keys and values per layer.
  function step(token, pos, cache) {
    const H = M.hidden, nh = M.heads, hd = H / nh, F = M.ffn;
    const x = new Float32Array(H);
    for (let i = 0; i < H; i++) x[i] = T.wte[token * H + i] + T.wpe[pos * H + i];
    for (let l = 0; l < M.layers; l++) {
      const p = l + '.', a = norm(x, T[p + 'ln_1.weight'], T[p + 'ln_1.bias']);
      const q = mat(T[p + 'attn.attention.q_proj.weight'], a, H, H);
      cache[l].k.push(mat(T[p + 'attn.attention.k_proj.weight'], a, H, H));
      cache[l].v.push(mat(T[p + 'attn.attention.v_proj.weight'], a, H, H));
      const ks = cache[l].k, vs = cache[l].v, n = ks.length, mix = new Float32Array(H);
      for (let h = 0; h < nh; h++) {
        if (!headOn[l][h]) continue;
        const o = h * hd, w = new Float32Array(n);
        let top = -Infinity;
        for (let j = 0; j < n; j++) {
          let s = 0;
          for (let d = 0; d < hd; d++) s += q[o + d] * ks[j][o + d];
          w[j] = s;
          if (s > top) top = s;
        }
        let sum = 0;
        for (let j = 0; j < n; j++) sum += (w[j] = Math.exp(w[j] - top));
        for (let j = 0; j < n; j++) for (let d = 0; d < hd; d++) mix[o + d] += (w[j] / sum) * vs[j][o + d];
      }
      const att = mat(T[p + 'attn.attention.out_proj.weight'], mix, H, H, T[p + 'attn.attention.out_proj.bias']);
      for (let i = 0; i < H; i++) x[i] += att[i];
      const b = norm(x, T[p + 'ln_2.weight'], T[p + 'ln_2.bias']);
      const f = mat(T[p + 'mlp.c_fc.weight'], b, F, H, T[p + 'mlp.c_fc.bias']), on = mlpOn[l];
      for (let i = 0; i < F; i++) {
        const z = f[i];
        f[i] = on[i] * 0.5 * z * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z * z * z)));
      }
      if (act) for (let i = 0; i < F; i++) act[l * F + i] = Math.abs(f[i]);
      const out = mat(T[p + 'mlp.c_proj.weight'], f, H, F, T[p + 'mlp.c_proj.bias']);
      for (let i = 0; i < H; i++) x[i] += out[i];
    }
    return mat(T.wte, norm(x, T['ln_f.weight'], T['ln_f.bias']), M.vocab, H);
  }

  const fresh = () => Array.from({ length: M.layers }, () => ({ k: [], v: [] }));
  const best = (z) => { let b = 0; for (let i = 1; i < z.length; i++) if (z[i] > z[b]) b = i; return b; };

  // Greedy writing: always the most likely next word, so the same brain always says the same thing.
  function write(ids, n, onWord) {
    const cache = fresh(), out = [];
    let z;
    act = null;
    ids.forEach((t, i) => (z = step(t, i, cache)));
    if (onWord) act = new Float32Array(M.layers * M.ffn);
    for (let i = 0; i < n; i++) {
      const t = best(z);
      if (t === M.eos) break;
      out.push(t);
      if (ids.length + out.length >= 255) break;
      z = step(t, ids.length + out.length - 1, cache);
      if (onWord) onWord(M.words[t], act);
    }
    act = null;
    return out;
  }

  // Share of next words guessed right in sentences the test always uses.
  function score() {
    let right = 0, all = 0;
    for (const s of M.evals) {
      const cache = fresh();
      for (let i = 0; i < s.length - 1; i++) {
        right += best(step(s[i], i, cache)) === s[i + 1];
        all++;
      }
    }
    return right / all;
  }

  return { load, setDamage, write, score, meta: () => M };
})();

if (typeof module !== 'undefined') module.exports = Brain;
else if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = async (e) => {
    const m = e.data;
    try {
      if (m.type === 'load') {
        const meta = await (await fetch(m.base + 'model.json')).json();
        const buf = await (await fetch(m.base + 'model.bin')).arrayBuffer();
        Brain.load(meta, buf);
        self.postMessage({ type: 'ready', meta: { words: meta.words, prompts: meta.prompts, layers: meta.layers, ffn: meta.ffn, heads: meta.heads } });
      } else if (m.type === 'run') {
        Brain.setDamage(m.mlp, m.heads);
        const words = [];
        Brain.write(Brain.meta().prompts[m.prompt].ids, m.length || 40, (w, a) => {
          words.push(w);
          self.postMessage({ type: 'words', id: m.id, text: words.join(''), act: a.slice() });
        });
        self.postMessage({ type: 'words', id: m.id, text: words.join(''), done: true });
        self.postMessage({ type: 'score', id: m.id, score: Brain.score() });
      }
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err) });
    }
  };
}
