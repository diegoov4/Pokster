// Gritos (varios por archivo, se reproduce solo el trozo) y efectos sintetizados.
(() => {
  let ctx, playing, tag, timer, ask = 0;
  const files = new Map();
  const audio = () => {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };
  const load = f => {
    if (!files.has(f)) {
      const job = fetch(`audio/${f}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
        .then(b => audio().decodeAudioData(b));
      files.set(f, job);
      job.catch(() => files.delete(f));
      if (files.size > 6) files.delete(files.keys().next().value);
    }
    return files.get(f);
  };
  function stop() {
    ask++;
    try { playing?.stop(); } catch {}
    playing = null;
    clearTimeout(timer);
    tag?.pause();
  }
  async function cry(i) {
    stop();
    const mine = ask, c = CRIES[i];
    if (!c) return 0;
    const [file, start, len] = c;
    try {
      const buffer = await load(file);
      if (mine !== ask) return 0;
      const src = playing = audio().createBufferSource(), vol = audio().createGain();
      vol.gain.value = 0.6;
      src.buffer = buffer;
      src.connect(vol).connect(audio().destination);
      src.start(0, start, len + 0.1);
    } catch { // sin servidor (file://) fetch no funciona: etiqueta de audio normal
      if (mine !== ask) return 0;
      tag = new Audio(`audio/${file}.mp3`);
      tag.volume = 0.6;
      tag.currentTime = start;
      await tag.play().catch(() => {});
      timer = setTimeout(() => tag.pause(), len * 1000 + 100);
    }
    return len;
  }
  const TUNES = { good: [523, 659, 784], bad: [220, 165], win: [523, 659, 784, 1047, 784, 1047], tap: [440], coin: [988, 1319] };
  function fx(name) {
    try {
      const a = audio();
      TUNES[name].forEach((hz, i) => {
        const o = a.createOscillator(), v = a.createGain(), t = a.currentTime + i * 0.09;
        o.type = "square"; o.frequency.value = hz;
        v.gain.setValueAtTime(0.05, t);
        v.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        o.connect(v).connect(a.destination);
        o.start(t); o.stop(t + 0.13);
      });
    } catch {}
  }
  globalThis.Sound = { cry, fx, stop };
})();
