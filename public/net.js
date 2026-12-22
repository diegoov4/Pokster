// Conexión con la sala: se reconecta sola si el móvil se bloquea o cambia de red.
(() => {
  let ws, on, code, who, tries = 0, timer, ping, seen;
  const url = () => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/rooms/${code}`;
  function dial() {
    clearTimeout(timer);
    let mine;
    try { mine = ws = new WebSocket(url()); } catch { return retry(); }
    mine.onopen = () => { seen = Date.now(); mine.send(JSON.stringify({ t: "join", ...who })); };
    mine.onmessage = e => {
      if (mine !== ws) return;
      seen = Date.now();
      if (e.data === "pong") return;
      const m = JSON.parse(e.data);
      if (m.t === "error") return on.error(m.error);
      tries = 0;
      on.link("ok");
      on.room(m);
    };
    mine.onclose = e => {
      if (mine !== ws) return;
      if (e.code >= 4000) { ws = null; return on.gone(); }
      retry();
    };
  }
  function retry() {
    if (!code) return;
    ws = null;
    on.link("wait");
    timer = setTimeout(dial, Math.min(5000, 400 * 2 ** tries++));
  }
  function wake() {
    if (!code || document.hidden) return;
    if (!ws) return dial();
    if (ws.readyState === 1) { // puede parecer abierta y estar muerta: si no contesta, se rehace
      const was = ws, t = Date.now();
      was.send("ping");
      setTimeout(() => { if (ws === was && seen < t) { ws = null; was.close(); on.link("wait"); dial(); } }, 3000);
    }
  }
  document.addEventListener("visibilitychange", wake);
  addEventListener("online", wake);
  globalThis.Net = {
    connect(c, me, handlers) { this.drop(); code = c; who = me; on = handlers; tries = 0; ping = setInterval(wake, 20000); dial(); },
    send(m) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); else wake(); },
    drop() { clearInterval(ping); clearTimeout(timer); code = null; const w = ws; ws = null; w?.close(); },
    close() { this.send({ t: "leave" }); this.drop(); },
  };
})();
