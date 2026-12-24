{
  const R = Rules, dex = R.readDex(POKEDEX);
  const $ = id => document.getElementById(id), app = $("app"), dlg = $("dlg");
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
  const num = n => "#" + String(n).padStart(4, "0");
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("pokster." + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("pokster." + k, JSON.stringify(v)); } catch {} },
  };
  const TYPE_COLOR = { 1: "#a0a29f", 2: "#d3425f", 3: "#8fa8dd", 4: "#b763cf", 5: "#da7c4d", 6: "#c9bb8a", 7: "#92bc2c",
    8: "#8f9ae0", 9: "#5695a3", 10: "#fb9b51", 11: "#539ddf", 12: "#5fbd58", 13: "#f2d94e", 14: "#fa8581", 15: "#75d0c1",
    16: "#4f9bea", 17: "#918e9c", 18: "#ee90e6" };
  const KINDS = [["base", "Los de siempre"], ["regional", "Formas regionales"], ["mega", "Megas y primigenios"], ["gmax", "Gigamax"], ["forma", "Otras formas"]];
  const HINTS = [["imagen", "Imagen", "Ves el dibujo"], ["silueta", "Silueta", "Solo la sombra"], ["grito", "Solo grito", "De oído"], ["mezcla", "Mezcla", "Cada carta, una pista"]];
  const ASKS = [["nombre", "Nombre", "1 Poké Ball"], ["region", "Región", "1 punto"], ["tipo", "Tipo", "1 punto"], ["fase", "Fase evolutiva", "1 punto"]];
  const GENS = [["Todas", [1, 2, 3, 4, 5, 6, 7, 8, 9]], ["Solo la 1.ª", [1]], ["1.ª y 2.ª", [1, 2]], ["1.ª a 3.ª", [1, 2, 3]], ["1.ª a 5.ª", [1, 2, 3, 4, 5]]];

  let cfg = { ...R.DEFAULTS, ...store.get("cfg", {}) };
  let mute = store.get("mute", false), g = store.get("game", null), tab = null, thief = null;
  if (g?.v !== 1) g = null;

  const form = c => dex.get(c[0]).forms[c[1]];
  const sprite = (c, cls = "", alt = "") => {
    const i = form(c).img, k = i % 16;
    return `<i class="mon ${cls}" ${alt ? `role="img" aria-label="${esc(alt)}"` : 'aria-hidden="true"'} style="background-image:url(img/${i >> 4}.webp);background-position:${k % 4 * 100 / 3}% ${(k >> 2) * 100 / 3}%"></i>`;
  };
  const ball = on => `<i class="ball${on ? "" : " off"}"></i>`;
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const say = t => { $("say").textContent = ""; requestAnimationFrame(() => $("say").textContent = t); };
  const fx = n => mute || Sound.fx(n);
  const cry = () => { const f = g?.current && form(g.current); if (f && f.cry >= 0) Sound.cry(f.cry); };
  const canHear = () => g.cfg.cries || g.hint === "grito";
  const autoCry = () => { if (!mute && canHear()) cry(); };
  const save = () => net || store.set("game", g);

  // ---------- Partida online: net es la última foto de la sala que manda el servidor ----------
  let net = null, editing = false, draft = {}, until = 0;
  const invited = (new URLSearchParams(location.search).get("sala") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  let myName = store.get("name", ""), codeDraft = "", homeError = "", busy = false;
  let myId = store.get("id", null);
  if (!myId) { myId = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join(""); store.set("id", myId); }
  // Asiento de quien mira esta pantalla: el suyo online o contra la máquina; null si se comparte el dispositivo.
  const seat = () => net ? net.me : g.players.some(p => p.bot) ? 0 : null;
  const myTurn = () => seat() === null || seat() === g.turn;
  const turnName = () => g.players[g.turn].name;
  const cardKey = x => [x.round, x.turn, ...(x.current || [])].join("-");
  const canSteal = () => seat() !== null && g.phase === "steal" && !(net ? net.passed.includes(net.me) : g.done === cardKey(g)) && R.rivals(g).includes(seat()) && R.freeSlots(dex, g) > 0;
  const roomUrl = code => `${location.origin}${location.pathname}?sala=${code}`;
  const setUrl = code => { try { history.replaceState(null, "", code ? "?sala=" + code : location.pathname); } catch {} };
  let toastTimer;
  function toast(t) {
    const el = $("toast");
    el.textContent = t; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.hidden = true, 3500);
  }
  function enter(code) {
    store.set("name", myName); store.set("room", code);
    busy = true; homeError = "";
    setUrl(code);
    Net.connect(code, { id: myId, name: myName }, { room: onRoom, error: onError, link: onLink, gone: onGone });
  }
  function onRoom(m) {
    const was = net && g, before = was && { key: cardKey(g), phase: g.phase, over: g.phase === "over" };
    net = m; g = m.g; busy = false;
    until = m.left ? Date.now() + m.left : 0;
    if (m.note) toast(m.note);
    if (!g) { thief = tab = null; if (!editing) lobby(); return; }
    editing = false;
    if (g.phase !== "over") counted = "";
    if (g.phase === "over") {
      if (!before?.over) { Sound.stop(); fx(g.winner === m.me || g.winner === "team" ? "win" : g.team ? "bad" : "good"); scrollTo(0, 0); }
      return play();
    }
    const key = cardKey(g), fresh = !before || before.key !== key;
    if (draft.key !== key) { draft = { key, answers: {}, slot: null }; tab = null; }
    if (myTurn() && g.phase === "place") g.slot = draft.slot;
    if (g.phase === "place") {
      if (!g.team) { if (myTurn()) g.answers = draft.answers; }
      else if (!fresh && document.activeElement?.id === "guess") g.answers.nombre = $("guess").value; // no pisar lo que se escribe
    }
    thief = canSteal() ? m.me : null;
    if (g.phase === "reveal" && before?.phase !== "reveal") shown();
    play();
    if (fresh) {
      if (g.phase !== "reveal") autoCry();
      scrollTo(0, 0);
      if (g.phase === "place") {
        say(myTurn() ? "Te toca" : g.team ? `Decide ${turnName()}` : `Turno de ${turnName()}`);
        if (myTurn() && before) { navigator.vibrate?.(120); toast("¡Te toca!"); }
      }
    } else if (g.phase === "steal" && before.phase === "place" && thief !== null) navigator.vibrate?.(60);
  }
  function onError(t) { if (net) toast(t); homeError = t; }
  function onLink(state) { document.body.classList.toggle("offline", !!net && state !== "ok"); }
  function onGone() { // el servidor nos ha cerrado la puerta: no hay que reintentar
    const t = homeError || "La partida ya no está disponible.";
    leaveNet(); homeError = t; home();
  }
  function leaveNet() {
    Net.close();
    net = g = null; busy = editing = false; thief = tab = null; homeError = "";
    store.set("room", null); setUrl(null); onLink("ok");
  }
  setInterval(() => { const el = $("left"); if (el) el.textContent = Math.max(0, Math.ceil((until - Date.now()) / 1000)); }, 250);

  // Un altavoz que es una Poké Ball, con un carril de neón hacia cada carta.
  const SPEAKER = `<svg viewBox="0 0 520 420"><defs>
      <linearGradient id="neon-la" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#ff56b8" stop-opacity=".1"/><stop offset="1" stop-color="#ff56b8" stop-opacity=".85"/></linearGradient>
      <linearGradient id="neon-lb" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#46e892" stop-opacity=".1"/><stop offset="1" stop-color="#46e892" stop-opacity=".8"/></linearGradient>
      <linearGradient id="neon-lc" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffdc4d" stop-opacity=".1"/><stop offset="1" stop-color="#ffdc4d" stop-opacity=".85"/></linearGradient>
      <linearGradient id="neon-me" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="#8d8aa5"/><stop offset="1" stop-color="#e6e3f2"/></linearGradient>
      <radialGradient id="neon-up" cx=".5" cy="1" r="1"><stop stop-color="#8d0f35"/><stop offset="1" stop-color="#ff3b5f"/></radialGradient>
      <radialGradient id="neon-dn" cx=".5" cy="0" r="1"><stop stop-color="#8b88a3"/><stop offset="1" stop-color="#fff"/></radialGradient></defs>
    <g stroke-width="4" stroke-linejoin="round"><path fill="url(#neon-la)" stroke="#ff56b8" d="M150 150C140 270 90 310 4 336V416H158C190 350 214 300 226 230Z"/>
      <path fill="url(#neon-lb)" stroke="#46e892" d="M222 230L176 416H344L298 230Z"/>
      <path fill="url(#neon-lc)" stroke="#ffdc4d" d="M370 150C380 270 430 310 516 336V416H362C330 350 306 300 294 230Z"/></g>
    <circle cx="260" cy="148" r="142" fill="url(#neon-me)"/><circle cx="260" cy="148" r="120" fill="#0c0920"/>
    ${[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => `<circle cx="${260 + x * 93}" cy="${148 + y * 93}" r="7" fill="#2c2942" stroke="#fff" stroke-opacity=".6"/>`).join("")}
    <path fill="url(#neon-up)" d="M152 138A108 108 0 0 1 368 138Z"/><path fill="url(#neon-dn)" d="M152 158A108 108 0 0 0 368 158Z"/>
    <g fill="none" stroke="#0c0920" stroke-opacity=".22" stroke-width="3"><circle cx="260" cy="148" r="90"/><circle cx="260" cy="148" r="70"/></g>
    <circle cx="260" cy="148" r="46" fill="#0c0920"/><circle cx="260" cy="148" r="32" fill="url(#neon-me)"/><circle cx="260" cy="148" r="21" fill="#17142c"/><circle cx="253" cy="140" r="6" fill="#fff" opacity=".75"/></svg>`;
  const NEON = ["pink", "cyan", "sun", "green", "orange", "violet", "coral", "lime", "sky"];
  const tone = i => `var(--${NEON[i % NEON.length]})`; // color de cada jugador y de cada generación
  const hero = (text, extra = "") => `<header class="hero">
      <div><h1>Pokster</h1>${extra}<p>${text}</p><button class="ghost" data-a="rules">Cómo se juega</button></div>
      <div class="fan" aria-hidden="true">${SPEAKER}${[[1, 0], [25, 0], [150, 0]].map((c, i) => `<div class="card" style="--g:var(--${["pink", "green", "sun"][i]})">${sprite(c, i === 1 ? "dark" : "")}<b>${i === 1 ? "#????" : num(c[0])}</b></div>`).join("")}</div>
    </header>`;
  const credits = `<footer>Juego de fans sin ánimo de lucro, sin relación con Nintendo, The Pokémon Company ni Hitster. Datos, dibujos y gritos de <a href="https://pokeapi.co">PokeAPI</a>.</footer>`;

  function home() {
    const nameField = `<label for="me">Tu nombre</label><input id="me" maxlength="16" autocomplete="nickname" value="${esc(myName)}">`;
    const err = homeError ? `<p class="err" role="alert">${esc(homeError)}</p>` : "";
    const code = codeDraft || invited;
    app.className = "setup home";
    app.innerHTML = hero("Coloca cada Pokémon en tu línea y sé el primero en reunir las cartas, o jugad en equipo.", `<p class="sign">¿Antes o después en la Pokédex?</p>`) +
      `<div class="panel doors">
        <section class="online"><h2>Cada uno con su móvil</h2><p class="note">Competitivo o cooperativo. Crea una partida y comparte el código, o entra en la de otra persona.</p>
          ${nameField}${err}
          <button class="${code ? "" : "main"}" data-a="create">Crear partida</button>
          <form id="joinf"><label for="code">Código de partida</label><div><input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="BCDF" value="${esc(code)}">
          <button class="${code ? "main" : ""}" id="join">Unirse</button></div></form></section>
        <section><h2>Un jugador</h2><p class="note">Contra la máquina, con el nivel que elijas, o tú solo a por tu récord.</p><button class="${code ? "" : "main"}" data-a="solo">Jugar contra la máquina</button>
          <h2 class="next">Un móvil para todos</h2><p class="note">De 2 a 6 personas, pasándoos este dispositivo.</p><button data-a="local">Jugar aquí</button></section>
      </div>` + credits;
  }

  function lobby() {
    const host = net.me === net.host, c = net.cfg, n = net.players.length;
    const qr = qrcode(0, "M");
    qr.addData(roomUrl(net.code)); qr.make();
    const list = [
      c.gens.length === 9 ? "Todas las generaciones" : `Generaciones: ${c.gens.join(", ")}`,
      `Entran: ${KINDS.filter(k => c.kinds.includes(k[0])).map(k => k[1].toLowerCase()).join(", ")}`,
      `Pista: ${HINTS.find(h => h[0] === c.hint)[1].toLowerCase()}${c.cries || c.hint === "grito" ? ", con sonido" : ", sin sonido"}`,
      c.asks.length ? `Mini retos: ${ASKS.filter(a => c.asks.includes(a[0])).map(a => a[1].toLowerCase()).join(", ")}` : "Sin mini retos",
      c.coop ? `Cooperativo: ${c.goal ? `reunid ${c.goal} cartas` : "sin fin, a por el récord"}${c.lives ? `, y perdéis al fallo número ${c.lives}` : ", sin límite de fallos"}` : `Competitivo: gana quien reúna ${c.goal} cartas`];
    app.className = "lobby";
    app.innerHTML = `<header class="top"><h1>Pokster</h1><button class="ghost" data-a="rules">Reglas</button><button class="ghost" data-a="quit">Salir</button></header>
      <div class="board"><section class="panel share"><h2>Código de la partida</h2><p class="code">${net.code}</p>
        <div class="qr" role="img" aria-label="Código QR para entrar en la partida">${qr.createSvgTag({ scalable: true, margin: 2 })}</div>
        <p class="note">Escanead el QR o entrad en ${esc(location.host)} y escribid el código.</p>
        <button data-a="share">Compartir enlace</button></section>
      <section class="panel linep"><h2>Jugadores (${n} de ${net.max})</h2>
        <ul class="people">${net.players.map((p, i) => `<li style="--p:${tone(i)}"><b>${esc(p.name)}</b><small>${[i === net.me && "tú", i === net.host && "organiza", !p.on && "sin conexión"].filter(Boolean).join(", ")}</small>${host && i !== net.me ? `<button class="x" data-a="kick" data-v="${i}" aria-label="Sacar a ${esc(p.name)}">×</button>` : ""}</li>`).join("")}</ul>
        <h2>Ajustes</h2><ul class="opts">${list.map(t => `<li>${t}</li>`).join("")}</ul>
        <div class="go">${host ? `<button data-a="edit">Cambiar ajustes</button><button class="main" data-a="begin" ${n < 2 ? "disabled" : ""}>${n < 2 ? "Esperando a más gente" : "Empezar partida"}</button>`
          : `<p>Esperando a que ${esc(net.players[net.host].name)} empiece la partida…</p>`}</div></section></div>`;
  }
  const shareBox = () => open(`<h2 id="dlg-t">Invitar a la partida</h2><p class="code">${net.code}</p><p><input id="link" readonly value="${esc(roomUrl(net.code))}" aria-label="Enlace"></p><div class="go"><button data-a="close">Cerrar</button><button class="main" data-a="copy">Copiar enlace</button></div>`);

  // ---------- Preparar partida ----------
  const pick = (type, name, value, on, title, sub = "", off = false) =>
    `<label class="pick"><input type="${type}" name="${name}" id="${name}-${value}" value="${value}" ${on ? "checked" : ""} ${off ? "disabled" : ""}><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span></label>`;

  let mode = "local"; // "solo" (un jugador), "local" (compartiendo dispositivo), "new" (crear sala) o "edit" (ajustes de una sala ya creada)
  function setup() {
    const local = mode === "local", n = cfg.names.length, solo = mode === "solo", alone = solo && !cfg.bots, coop = cfg.coop && !solo, shared = alone || coop;
    if (solo && !alone && !cfg.goal) cfg.goal = 10;
    const size = R.pool(dex, cfg).length, need = R.minPool(solo ? { ...cfg, coop, names: Array(1 + cfg.bots) } : local ? { ...cfg, coop } : { ...cfg, names: Array(Math.max(2, net?.players.length || 0)) });
    app.className = "setup";
    app.innerHTML = `
      ${hero({ solo: "Elige rivales y cómo quieres jugar.", local: "Prepara la partida en este dispositivo.", new: "Elige cómo será la partida. Después te damos el código.", edit: `Ajustes de la sala ${net?.code}.` }[mode])}
      <form id="setup" class="panel">
        ${local ? `<fieldset><legend>Jugadores</legend>
          <div class="names">${cfg.names.map((x, i) => `<div><input id="name-${i}" maxlength="16" value="${esc(x)}" aria-label="Nombre del jugador ${i + 1}">${n > 2 ? `<button type="button" class="x" data-a="del" data-v="${i}" aria-label="Quitar a ${esc(x)}">×</button>` : ""}</div>`).join("")}
          ${n < 6 ? `<button type="button" class="add" data-a="add">Añadir jugador</button>` : ""}</div>
          <p class="note">Os pasáis el mismo dispositivo.</p></fieldset>` : ""}
        ${!solo ? "" : `<fieldset><legend>Rivales</legend><div class="picks">${[[1, "1 máquina"], [2, "2 máquinas"], [3, "3 máquinas"], [0, "Ninguna", "Tú solo, a por tu récord"]].map(([v, t, s]) => pick("radio", "bots", v, cfg.bots === v, t, s)).join("")}</div></fieldset>
          ${alone ? "" : `<fieldset><legend>Nivel de la máquina</legend><div class="picks">${[["facil", "Fácil", "Se despista mucho"], ["normal", "Normal", "Falla a veces"], ["dificil", "Difícil", "Casi se la sabe"]].map(([v, t, s]) => pick("radio", "level", v, cfg.level === v, t, s)).join("")}</div></fieldset>`}`}
        ${solo ? "" : `<fieldset><legend>Modo</legend><div class="picks">${pick("radio", "coop", "0", !coop, "Competitivo", "Cada uno su línea, con robos")}${pick("radio", "coop", "1", coop, "Cooperativo", "Una línea entre todos")}</div></fieldset>`}
        <fieldset><legend>Generaciones</legend>
          <div class="row">${GENS.map(([t, v], i) => `<button type="button" class="chip" data-a="gens" data-v="${i}" aria-pressed="${v.join() === cfg.gens.join()}">${t}</button>`).join("")}</div>
          <div class="picks gens">${R.REGIONS.map((r, i) => pick("checkbox", "gens", i + 1, cfg.gens.includes(i + 1), `${i + 1}.ª`, r)).join("")}</div></fieldset>
        <fieldset><legend>Qué Pokémon entran</legend>
          <div class="picks">${KINDS.map(([k, t]) => pick("checkbox", "kinds", k, cfg.kinds.includes(k), t)).join("")}</div></fieldset>
        <fieldset><legend>Pista</legend>
          <div class="picks">${HINTS.map(([k, t, s]) => pick("radio", "hint", k, cfg.hint === k, t, s)).join("")}</div>
          <div class="picks one">${pick("checkbox", "cries", "1", cfg.cries || cfg.hint === "grito", "Con sonido", "Suena el grito de cada Pokémon", cfg.hint === "grito")}</div></fieldset>
        <fieldset><legend>Mini retos</legend>
          <div class="picks">${ASKS.map(([k, t, s]) => pick("checkbox", "asks", k, cfg.asks.includes(k), t, s, k === "region" && cfg.gens.length < 2)).join("")}</div>
          <p class="note">Cada 3 puntos se convierten en una Poké Ball. Fallar un reto no resta.</p></fieldset>
        <fieldset><legend>Cartas para ganar</legend>
          <div class="picks">${[[5, "5", "Rápida"], [10, "10", "Como Hitster"], [15, "15", "Larga"], ...(shared ? [[0, "Sin fin", "A por el récord"]] : [])].map(([v, t, s]) => pick("radio", "goal", v, cfg.goal === v, t, s)).join("")}</div></fieldset>
        ${shared ? `<fieldset><legend>${coop ? "Fallos del equipo" : "Fallos permitidos"}</legend><div class="picks">${[[1, "1"], [3, "3"], [5, "5"], [0, "Sin límite"]].map(([v, t]) => pick("radio", "lives", v, cfg.lives === v, t, "", !cfg.goal && !v)).join("")}</div></fieldset>` : ""}
        <div class="go"><p>${size < need ? `<strong>Solo hay ${size} Pokémon con estos filtros y hacen falta ${need}.</strong> Añade generaciones o formas.` : `<b>${size}</b> Pokémon en el mazo`}</p>
          <button type="button" data-a="back">Volver</button><button class="main" id="start" ${size < need || busy ? "disabled" : ""}>${busy ? "Creando…" : { solo: "Empezar partida", local: "Empezar partida", new: "Crear partida", edit: "Guardar ajustes" }[mode]}</button></div>
      </form>` + credits;
  }

  function readSetup() {
    const vals = n => [...document.querySelectorAll(`[name=${n}]:checked`)].map(e => e.value);
    if (mode === "local") cfg.names = cfg.names.map((x, i) => $("name-" + i)?.value ?? x);
    cfg.gens = vals("gens").map(Number);
    cfg.kinds = vals("kinds");
    if (cfg.hint !== "grito") cfg.cries = vals("cries").length > 0;
    cfg.hint = vals("hint")[0];
    const regionOff = $("asks-region").disabled && cfg.asks.includes("region");
    cfg.asks = ASKS.map(a => a[0]).filter(k => vals("asks").includes(k) || (k === "region" && regionOff));
    if ($("bots-0")) cfg.bots = Number(vals("bots")[0]);
    if ($("level-facil")) cfg.level = vals("level")[0];
    if ($("coop-1")) cfg.coop = vals("coop")[0] === "1";
    cfg.goal = Number(vals("goal")[0] ?? 10);
    if ($("lives-3")) cfg.lives = Number(vals("lives")[0] ?? 3);
    fixCfg();
  }
  function fixCfg() {
    if (!(mode === "solo" ? !cfg.bots : cfg.coop) && !cfg.goal) cfg.goal = 10;
    if (!cfg.goal && !cfg.lives) cfg.lives = 3; // sin fin y sin fallos no acabaría nunca
    store.set("cfg", cfg);
  }

  const BOTS = ["Porygon", "Rotom", "Magnemite"];
  function start() {
    const c = structuredClone(cfg);
    c.names = c.names.map((x, i) => x.trim() || `Jugador ${i + 1}`);
    if (mode === "solo") c.names = [myName || "Tú", ...BOTS.slice(0, c.bots)];
    c.coop = c.coop && mode !== "solo";
    if (c.gens.length < 2) c.asks = c.asks.filter(k => k !== "region");
    if (R.pool(dex, c).length < R.minPool(c)) return;
    g = R.create(dex, c);
    g.mode = mode;
    if (mode === "solo") g.players.forEach((p, i) => p.bot = i > 0);
    tab = thief = null;
    save(); play(); autoCry();
    scrollTo(0, 0);
  }

  // ---------- Partida ----------
  const options = {
    region: () => g.cfg.gens.map(v => [v, R.REGIONS[v - 1]]),
    tipo: () => Object.entries(TYPES).map(([k, t]) => [+k, t]),
    fase: () => R.STAGES.map((t, i) => [i, t]),
  };
  const answerText = k => {
    const v = g.answers[k];
    if (k === "tipo") return R.cleanTypes(v).map(t => TYPES[t]).join(" y ");
    return v === undefined || v === "" ? "" : k === "nombre" ? v : options[k]().find(o => o[0] === v)[1];
  };
  const typeIcon = t => `<i class="ti" aria-hidden="true" style="background-position:${(t - 1) * 100 / 17}% 0"></i>`;
  const typeTag = t => `<span class="type" style="--c:${TYPE_COLOR[t]}">${typeIcon(t)}${esc(TYPES[t])}</span>`;

  function asksHtml() {
    if (!g.cfg.asks.length) return "";
    const list = ASKS.filter(a => g.cfg.asks.includes(a[0]));
    return `<section class="asks"><h2>Mini retos</h2><div class="tabs">${list.map(([k, t, s]) =>
      `<button data-a="tab" data-v="${k}" id="tab-${k}" aria-expanded="${tab === k}" class="${answerText(k) ? "set" : ""}"><b>${t}</b><small>${k === "tipo" ? R.cleanTypes(g.answers.tipo).map(typeIcon).join("") : ""}${esc(answerText(k) || "+" + s)}</small></button>`).join("")}</div>
      ${!tab ? "" : tab === "nombre" ? `<input id="guess" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="30" placeholder="Escríbelo como suena" aria-label="Nombre del Pokémon" value="${esc(g.answers.nombre ?? "")}">`
        : `${tab === "tipo" ? `<p class="note">Marca su tipo, o los dos si tiene dos. Hay que acertarlos todos.</p>` : ""}<div class="row">${options[tab]().map(([v, t]) => `<button class="chip" id="o-${v}" data-a="answer" data-v="${v}" aria-pressed="${tab === "tipo" ? R.cleanTypes(g.answers.tipo).includes(v) : g.answers[tab] === v}">${tab === "tipo" ? typeIcon(v) : ""}${t}</button>`).join("")}</div>`}</section>`;
  }

  function screenHtml() {
    const c = g.current, f = form(c), mon = dex.get(c[0]), open = g.phase === "reveal";
    const hear = f.cry >= 0 && (canHear() || open) ? `<button class="hear" id="hear" data-a="cry">Oír grito</button>` : "";
    if (!open) return `<div class="screen">${g.hint === "grito" ? `<div class="wave" role="img" aria-label="Adivina por el grito">${[3, 6, 10, 7, 12, 8, 11, 5, 8, 4].map(h => `<i style="height:${h * 8}%"></i>`).join("")}</div>`
      : sprite(c, g.hint === "silueta" ? "dark" : "", "Pokémon misterioso")}<p class="big">#????</p>${hear}</div>`;
    const fam = R.family(dex, c[0]);
    return `<div class="screen open">${sprite(c, "pop", mon.es)}<p class="big">${num(c[0])}</p>${hear}</div>
      <div class="info"><h2>${esc(mon.es)}</h2>${f.form ? `<p>${esc(f.form)}</p>` : ""}
      <p class="row">${f.types.map(typeTag).join("")}${mon.tag ? `<span class="type" style="--c:#ffd23f">${mon.tag}</span>` : ""}</p>
      <p>${esc(mon.genus)}. ${mon.gen}.ª generación, ${R.REGIONS[mon.gen - 1]}.</p>
      ${fam.length > 1 ? `<div class="fam" aria-label="Línea evolutiva">${fam.map(r => `<div>${r.map(n => `<span class="${n === c[0] ? "me" : ""}">${sprite([n, 0], "", dex.get(n).es)}<small>${num(n)}</small></span>`).join("")}</div>`).join("<b>›</b>")}</div>` : `<p>No tiene evoluciones.</p>`}</div>`;
  }

  const cardHtml = c => `<div class="card" style="--g:${tone(dex.get(c[0]).gen - 1)}">${sprite(c)}<b>${num(c[0])}</b><small>${esc(dex.get(c[0]).es)}</small></div>`;
  function lineHtml() {
    const p = R.active(g), r = g.result, open = g.phase === "reveal", cards = open ? r.line : p.cards;
    const votes = Object.values(net?.votes || {});
    const ghost = (cls, text) => `<div class="card ${cls}">${g.hint === "imagen" || open ? sprite(g.current) : `<i class="q">?</i>`}<b>${open ? num(g.current[0]) : "#????"}</b><small>${esc(text)}</small></div>`;
    let h = "";
    for (let i = 0; i <= cards.length; i++) {
      const s = g.steals.find(x => x.slot === i);
      if (g.slot === i) h += ghost(open ? (r.right ? "ok" : "ko") : "mine", open ? (r.right ? "¡Bien!" : "Aquí no") : g.phase === "steal" || !myTurn() ? turnName() : "¿Aquí?");
      else if (s) h += ghost(open ? (r.thief === s.p ? "ok" : "ko") : "thief", g.players[s.p].name);
      else if (R.slotOpen(dex, g, i) && ((g.phase === "place" && (myTurn() || g.team)) || (g.phase === "steal" && thief !== null))) {
        const a = cards[i - 1], b = cards[i];
        const v = votes.filter(x => x === i).length;
        h += `<button class="slot${v ? " voted" : ""}" id="slot-${i}" data-a="slot" data-v="${i}" aria-label="${!a ? `Antes de ${num(b[0])}` : !b ? `Después de ${num(a[0])}` : `Entre ${num(a[0])} y ${num(b[0])}`}${v ? `, ${count(v, "voto", "votos")}` : ""}">${v || "+"}</button>`;
      }
      if (cards[i]) h += cardHtml(cards[i]);
    }
    return h;
  }

  // Sugerencias del equipo a quien decide
  function votesHtml() {
    if (!net || !g.team || g.phase !== "place") return "";
    const c = g.team.cards, list = Object.entries(net.votes).map(([i, s]) =>
      `<li><b>${esc(g.players[i].name)}</b> ${!s ? `antes de ${num(c[0][0])}` : s === c.length ? `después de ${num(c[s - 1][0])}` : `entre ${num(c[s - 1][0])} y ${num(c[s][0])}`}</li>`);
    return list.length ? `<div class="votes"><h2>Sugerencias</h2><ul>${list.join("")}</ul></div>` : "";
  }

  function resultText() {
    const r = g.result, [a, b] = r.between, p = R.active(g);
    const where = a === null ? `antes de ${num(b)}` : b === null ? `después de ${num(a)}` : `entre ${num(a)} y ${num(b)}`;
    const head = r.right ? (g.team ? "¡Bien colocado! Una carta más para el equipo." : myTurn() ? "¡Bien colocado! La carta es tuya." : `${turnName()} acierta y se queda la carta.`) : seat() !== null && r.thief === seat() ? `¡Has robado la carta! Iba ${where}.` : r.thief !== null ? `${g.players[r.thief].name} roba la carta: iba ${where}.` : `No era ahí: iba ${where}.`;
    const list = Object.entries(r.bonus).map(([k, ok]) => `${ASKS.find(x => x[0] === k)[1]} ${ok ? "✓" : "✗"}`).join(" · ");
    return { head, list, solo: (g.team || g.players.length === 1) && g.cfg.lives ? `Fallos: ${p.fails} de ${g.cfg.lives}` : "" };
  }

  function barHtml() {
    const p = R.active(g), name = turnName(), jump = net && net.me === net.host && !myTurn() ? `<button data-a="jump">Saltar turno</button>` : "";
    if (g.phase === "place" && !myTurn()) return g.team ? `<p>Decide <b>${esc(name)}</b>. Toca un hueco para darle tu opinión.</p>${jump}` : `<p>${esc(name)} está pensando dónde va.${g.players[seat()].tokens ? " Prepárate por si quieres robarle." : ""}</p>${jump}`;
    if (seat() !== null && g.phase === "steal") {
      const time = !net ? "" : `<b class="time"><span id="left">${Math.max(0, Math.ceil((until - Date.now()) / 1000))}</span> s</b>`;
      return canSteal() ? `<p>¿Crees que <b>${esc(name)}</b> falla? Toca otro hueco para robar (1 ball). ${time}</p><button class="main" id="ok" data-a="pass">No robar</button>`
        : `<p>Esperando por si alguien roba… ${time}</p>`;
    }
    if (g.phase === "place") return `
      <button data-a="skip" id="skip" ${p.tokens < 1 ? "disabled" : ""}>Cambiar carta <small>1 ball</small></button>
      <button data-a="buy" id="buy" ${p.tokens < R.BUY_COST ? "disabled" : ""}>Carta gratis <small>${R.BUY_COST} balls</small></button>
      <button class="main" id="ok" data-a="confirm" ${g.slot === null ? "disabled" : ""}>${g.slot === null ? "Elige un hueco" : "Confirmar"}</button>`;
    if (g.phase === "steal") {
      const who = R.freeSlots(dex, g) > 0 ? R.rivals(g) : [];
      return thief !== null ? `<p><b>${esc(g.players[thief].name)}</b>, toca el hueco donde crees que va.</p><button data-a="thief" id="nothief">Cancelar</button>`
        : `<p>${who.length ? `¿Alguien cree que ${esc(name)} falla? Robar cuesta 1 ball.` : "No quedan más robos."}</p>${who.map(i => `<button data-a="thief" id="th-${i}" data-v="${i}">Roba ${esc(g.players[i].name)}</button>`).join("")}<button class="main" id="ok" data-a="reveal">Revelar</button>`;
    }
    const t = resultText();
    return `<p class="${g.result.right || (seat() !== null && g.result.thief === seat()) ? "yes" : "no"}"><b>${esc(t.head)}</b>${t.list || t.solo ? `<br>${[t.list, t.solo].filter(Boolean).join(" · ")}` : ""}</p>${!net || myTurn() || net.me === net.host ? `<button class="main" id="ok" data-a="next">Siguiente</button>` : `<small>${esc(name)} pasa al siguiente</small>`}`;
  }

  const teamHtml = () => { const t = g.team; return `<li class="on"><b>Equipo${g.cfg.lives ? `<small> · fallos ${t.fails}/${g.cfg.lives}</small>` : ""}</b>
      <span class="count">${t.cards.length}${g.cfg.goal ? `<small>/${g.cfg.goal}</small>` : ""}</span>
      <span class="balls" role="img" aria-label="${t.tokens} Poké Balls y ${t.mini} puntos">${Array.from({ length: R.MAX_TOKENS }, (_, k) => ball(k < t.tokens)).join("")}
      ${g.cfg.asks.length ? `<em>${"●".repeat(t.mini)}${"○".repeat(R.MINI_PER_TOKEN - t.mini)}</em>` : ""}</span></li>
    <li class="mates">${g.players.map((x, i) => `<span class="${i === g.turn ? "now" : ""}${net && !net.players[i].on ? " away" : ""}">${esc(x.name)}${net?.me === i ? " (tú)" : ""}</span>`).join("")}</li>`; };

  function play() {
    if (g.phase === "over") return end();
    const own = !g.team && !myTurn() ? g.players[seat()] : null;
    if (!net) { if (seat() !== null) thief = canSteal() ? 0 : null; botSoon(); }
    const p = R.active(g), focus = document.activeElement?.id, caret = document.activeElement?.selectionStart;
    app.className = "play " + g.phase;
    app.innerHTML = `
      <header class="top"><h1>Pokster</h1>${net ? `<button class="ghost" data-a="invite">Sala ${net.code}</button>` : ""}
        <button class="ghost" data-a="mute" id="mute" aria-pressed="${mute}">${mute ? "Activar sonido" : "Silenciar"}</button>
        <button class="ghost" data-a="rules">Reglas</button><button class="ghost" data-a="quit">Salir</button></header>
      <ul class="players">${g.team ? teamHtml() : g.players.map((x, i) => `<li style="--p:${tone(i)}" class="${i === g.turn ? "on" : ""}${net && !net.players[i].on ? " away" : ""}"><b>${esc(x.name)}${seat() === i && x.name !== "Tú" ? " (tú)" : ""}</b>
        <span class="count">${x.cards.length}${g.cfg.goal ? `<small>/${g.cfg.goal}</small>` : ""}</span>
        <span class="balls" role="img" aria-label="${x.tokens} Poké Balls y ${x.mini} puntos">${Array.from({ length: R.MAX_TOKENS }, (_, k) => ball(k < x.tokens)).join("")}
        ${g.cfg.asks.length ? `<em>${"●".repeat(x.mini)}${"○".repeat(R.MINI_PER_TOKEN - x.mini)}</em>` : ""}</span></li>`).join("")}</ul>
      <div class="board">
        <section class="panel dexp"><div class="lens" aria-hidden="true"><i></i><i></i><i></i><i></i></div>${screenHtml()}</section>
        <section class="panel linep"><h2>${g.team ? (net && myTurn() ? "Decides tú" : `Decide ${esc(turnName())}`) : seat() !== null ? (myTurn() ? "Te toca: tu línea" : `Turno de ${esc(turnName())}`) : g.players.length > 1 ? `Línea de ${esc(turnName())}` : "Tu línea"}</h2><p class="note">De menor a mayor número de Pokédex.</p><div class="line">${lineHtml()}</div>${votesHtml()}
          ${own ? `<div class="own"><h2>Tu línea</h2><div class="line">${own.cards.map(cardHtml).join("")}</div></div>` : ""}</section>
        ${g.phase === "place" && g.cfg.asks.length && (myTurn() || g.team) ? `<div class="panel asksp">${asksHtml()}</div>` : ""}
      </div>
      <div class="bar"><div>${barHtml()}</div></div>`;
    const el = focus && $(focus);
    if (el) { el.focus({ preventScroll: true }); if (focus === "guess") el.setSelectionRange(caret, caret); }
  }

  let counted = ""; // texto del récord ya calculado, para no contarlo dos veces en partidas online
  function end() {
    const team = g.team, solo = !!team || g.players.length === 1, w = g.winner === null ? null : team || g.players[g.winner], me = team || g.players[0];
    const key = [g.cfg.goal, g.cfg.lives, g.cfg.hint, g.cfg.gens.join(""), ...(team ? ["coop"] : [])].join("-");
    const best = store.get("best", {});
    let rec = "";
    if (solo) {
      const now = g.cfg.goal ? (w ? me.fails : null) : me.cards.length, old = best[key];
      const better = now !== null && (old === undefined || (g.cfg.goal ? now < old : now > old));
      if (net) g.counted = counted;
      if (better && !g.counted) { best[key] = now; store.set("best", best); rec = "¡Nuevo récord con estos ajustes!"; }
      else if (old !== undefined) rec = g.cfg.goal ? `Tu récord con estos ajustes: ganar con ${old} ${old === 1 ? "fallo" : "fallos"}.` : `Tu récord con estos ajustes: ${old} cartas.`;
      if (g.counted) rec = g.counted;
      g.counted = counted = rec || " "; save();
    }
    const top = team ? [team] : [...(w ? [w] : []), ...g.players.filter(x => x !== w).sort((a, b) => b.cards.length - a.cards.length)];
    app.className = "end";
    app.innerHTML = `<header class="hero"><div><h1>${w ? (team ? "¡Lo habéis conseguido!" : solo ? "¡Has ganado!" : g.winner === seat() ? "¡Has ganado!" : `¡Gana ${esc(w.name)}!`) : solo ? "Se acabó" : "Fin de la partida"}</h1>
      <p>${w ? `${w.cards.length} Pokémon bien ordenados.` : `${solo ? `${team ? "Habéis" : "Has"} reunido ${count(me.cards.length, "carta", "cartas")}.` : "No quedan cartas en el mazo."}`} ${rec}</p></div></header>
      <section class="panel">${top.map(x => `<article><h2>${esc(x.name)}</h2><p>${count(x.cards.length, "carta", "cartas")} · ${count(x.hits, "acierto", "aciertos")} · ${count(x.fails, "fallo", "fallos")} · ${count(x.bonus, "reto", "retos")}${solo ? "" : ` · ${count(x.steals, "robo", "robos")}`}</p>
      ${team ? `<ul class="opts">${g.players.map(y => `<li><b>${esc(y.name)}</b>: ${count(y.hits, "acierto", "aciertos")} y ${count(y.fails, "fallo", "fallos")}</li>`).join("")}</ul>` : ""}
      <div class="line">${x.cards.map(cardHtml).join("")}</div></article>`).join("")}
      <div class="go">${net ? `<button data-a="quit">Salir</button>${net.me === net.host ? `<button class="main" data-a="tolobby">Volver a la sala</button>` : `<p>Esperando a que ${esc(net.players[net.host].name)} prepare otra partida…</p>`}`
        : `<button data-a="${g.mode || (solo ? "solo" : "local")}">Cambiar ajustes</button><button class="main" data-a="again">Otra partida</button>`}</div></section>`;
  }

  // ---------- La máquina juega ----------
  let botTimer;
  function botSoon() {
    clearTimeout(botTimer);
    if (seat() === null || g.phase === "over" || g.phase === "reveal") return;
    const mine = g, thinking = g.phase === "place" && !myTurn();
    if (thinking || (g.phase === "steal" && !canSteal())) botTimer = setTimeout(() => { if (g === mine && !net) botStep(); }, thinking && g.slot === null ? 1700 : 1100);
  }
  function botStep() {
    const level = g.cfg.level;
    if (g.phase === "steal") {
      for (const i of R.rivals(g)) if (i !== seat()) R.botSteal(dex, g, i, level);
      return acts.reveal();
    }
    if (g.slot !== null) return acts.confirm();
    if (R.botBuys(g)) {
      const c = R.buy(g);
      if (c) toast(`${turnName()} usa ${R.BUY_COST} balls y consigue a ${dex.get(c[0]).es}`);
      if (g.phase === "over") { fx("bad"); save(); play(); return scrollTo(0, 0); }
    }
    R.botPlay(dex, g, level);
    fx("tap"); save(); play();
  }

  // ---------- Diálogos ----------
  function open(html) { dlg.innerHTML = html; dlg.showModal(); }
  const rules = () => open(`<h2 id="dlg-t">Cómo se juega</h2>
    <ol><li>Empiezas con una carta en tu línea y 2 Poké Balls.</li>
    <li>Aparece un Pokémon misterioso. Toca el hueco donde encaja por su número de Pokédex. Las formas (megas, regionales, Gigamax…) usan el número de su especie.</li>
    <li>Antes de confirmar puedes responder a los mini retos. El nombre da 1 Poké Ball; región, tipo y fase dan 1 punto cada uno, y 3 puntos hacen otra Poké Ball. Cuentan aunque coloques mal la carta.</li>
    <li>Si aciertas el hueco, te quedas la carta. Si fallas, se descarta.</li>
    <li>Con varios jugadores, los demás pueden gastar 1 Poké Ball para señalar otro hueco. Si tú fallas y ellos aciertan, se llevan la carta.</li>
    <li>Gana quien llega antes a las cartas acordadas: 10 en la partida normal, contando la inicial.</li></ol>
    <p><b>Cada uno con su móvil:</b> cuando alguien coloca su carta, los demás tienen 25 segundos para robar o pasar. Se puede entrar con el código aunque la partida haya empezado.</p>
    <p><b>Contra la máquina:</b> mismas reglas. Cada rival recuerda los números con más o menos error según el nivel, responde a los mini retos y puede robarte si fallas. Tú también puedes robarle.</p>
    <p><b>Cooperativo:</b> hay una sola línea y empezáis con 3 Poké Balls compartidas. En cada turno decide una persona; las demás le sugieren hueco y cualquiera puede responder a los mini retos. No hay robos: ganáis todos al llegar a las cartas, o perdéis todos al agotar los fallos.</p>
    <p><b>Poké Balls</b> (máximo 5): 1 cambia el Pokémon, 1 intenta robar y 3 dan una carta ya colocada.</p>
    <p>En Región cuenta la de su generación, también para las formas regionales. En Tipo hay que marcar todos los que tenga: uno o dos, ni más ni menos. En Nombre no hace falta la ortografía exacta: vale si se entiende, aunque lo escribas como suena.</p>
    <div class="go"><button class="main" data-a="close">Entendido</button></div>`);

  // ---------- Acciones ----------
  function shown() {
    Sound.stop();
    fx(g.result.right || (seat() !== null && g.result.thief === seat()) ? "good" : "bad");
    if (g.result.gained > 0 && (myTurn() || g.team) && !mute) setTimeout(() => fx("coin"), 350);
    setTimeout(() => { if (g?.phase === "reveal") autoCry(); }, 650);
    say(`${dex.get(g.current[0]).es}, ${num(g.current[0])}. ${resultText().head}`);
    tab = thief = null;
  }
  let nameTimer = 0;
  function sendName() { // en cooperativo el nombre escrito se comparte con el equipo
    if (!nameTimer) return;
    clearTimeout(nameTimer); nameTimer = 0;
    if (g?.team && g.phase === "place") Net.send({ t: "answer", k: "nombre", v: g.answers.nombre ?? "" });
  }
  const acts = {
    rules, close: () => dlg.close(),
    add() { readSetup(); cfg.names.push(`Jugador ${cfg.names.length + 1}`); fixCfg(); setup(); },
    del(v) { readSetup(); cfg.names.splice(+v, 1); fixCfg(); setup(); },
    gens(v) { readSetup(); cfg.gens = [...GENS[v][1]]; fixCfg(); setup(); },
    cry,
    mute() { mute = !mute; store.set("mute", mute); if (mute) Sound.stop(); play(); },
    quit: () => open(`<h2 id="dlg-t">¿Salir de la partida?</h2><p>${!net ? "Se perderá el progreso." : g && g.phase !== "over" ? "Los demás siguen jugando. Puedes volver a entrar con el mismo código." : "Puedes volver a entrar con el mismo código."}</p><div class="go"><button data-a="close">Quedarme</button><button class="main" data-a="home">Salir</button></div>`),
    home() { if (dlg.open) dlg.close(); Sound.stop(); if (net) leaveNet(); g = null; save(); home(); scrollTo(0, 0); },
    local() { Sound.stop(); g = null; save(); mode = "local"; while (cfg.names.length < 2) cfg.names.push(`Jugador ${cfg.names.length + 1}`); setup(); scrollTo(0, 0); },
    solo() { if ($("me")) { myName = $("me").value.trim(); store.set("name", myName); } Sound.stop(); g = null; save(); mode = "solo"; setup(); scrollTo(0, 0); },
    create() { if (!nameReady()) return; mode = "new"; setup(); scrollTo(0, 0); },
    back() { readSetup(); if (mode === "edit") { editing = false; lobby(); } else home(); scrollTo(0, 0); },
    edit() { editing = true; cfg = { ...cfg, ...net.cfg, names: cfg.names, lives: net.cfg.coop ? net.cfg.lives : cfg.lives }; mode = "edit"; setup(); scrollTo(0, 0); },
    begin: () => Net.send({ t: "start" }),
    tolobby: () => Net.send({ t: "lobby" }),
    kick: v => Net.send({ t: "kick", i: +v }),
    pass() { if (net) return Net.send({ t: "pass" }); g.done = cardKey(g); save(); play(); },
    jump: () => open(`<h2 id="dlg-t">¿Saltar el turno de ${esc(turnName())}?</h2><p>Úsalo si se ha ido o no contesta. Se descarta este Pokémon.</p><div class="go"><button data-a="close">Esperar</button><button class="main" data-a="dojump" data-v="${g.turn}">Saltar turno</button></div>`),
    dojump(v) { dlg.close(); Net.send({ t: "skipTurn", turn: +v }); },
    invite: shareBox,
    async share() {
      if (!navigator.share) return shareBox();
      try { await navigator.share({ title: "Pokster", text: `Únete a mi partida de Pokster con el código ${net.code}`, url: roomUrl(net.code) }); }
      catch (e) { if (e.name !== "AbortError") shareBox(); }
    },
    async copy() {
      try { await navigator.clipboard.writeText($("link").value); dlg.close(); toast("Enlace copiado"); }
      catch { $("link").select(); }
    },
    again() { mode = g.mode || (g.players.length > 1 ? "local" : "solo"); start(); },
    tab(v) { tab = tab === v ? null : v; play(); if (tab === "nombre") $("guess").focus(); },
    answer(v) {
      if (net && !g.team) draft.answers = g.answers;
      if (tab === "tipo") { // hasta dos: al marcar un tercero se quita el más antiguo
        const now = R.cleanTypes(g.answers.tipo);
        g.answers.tipo = now.includes(+v) ? now.filter(t => t !== +v) : [...now, +v].slice(-2);
      } else g.answers[tab] = g.answers[tab] === +v ? undefined : +v;
      if (net && g.team) Net.send({ t: "answer", k: tab, v: g.answers[tab] ?? null });
      save(); play();
    },
    slot(v) {
      fx("tap");
      if (net) {
        if (g.phase === "steal") return Net.send({ t: "steal", slot: +v });
        if (g.team && !myTurn()) return Net.send({ t: "vote", slot: +v });
        draft.slot = g.slot = +v;
        Net.send({ t: "slot", slot: +v });
        play();
        return $("ok").focus({ preventScroll: true });
      }
      if (g.phase === "place") g.slot = +v;
      else if (R.steal(g, thief, +v)) thief = null;
      save(); play();
      if (g.phase === "place") $("ok").focus({ preventScroll: true });
    },
    skip() { if (net) return Net.send({ t: "skip" }); if (R.skip(dex, g)) { tab = null; save(); play(); autoCry(); say("Pokémon nuevo"); } },
    buy() {
      if (net) { draft.slot = null; return Net.send({ t: "buy" }); }
      const c = R.buy(g);
      if (!c) return;
      save(); fx(g.phase === "over" ? "win" : "coin"); play();
      say(`Has conseguido a ${dex.get(c[0]).es}, ${num(c[0])}`);
    },
    confirm() { if (net && g.team) sendName(); if (net) return Net.send({ t: "confirm", slot: g.slot, answers: g.answers }); if (R.confirm(dex, g)) { save(); if (g.phase === "reveal") shown(); play(); } },
    thief(v) { thief = v === undefined ? null : +v; play(); },
    reveal() { R.reveal(dex, g); save(); shown(); play(); },
    next() { if (net) return Net.send({ t: "next", round: g.round, turn: g.turn }); R.next(dex, g); save(); play(); if (g.phase === "over") { Sound.stop(); fx(g.winner !== null && (seat() === null || g.winner === seat()) ? "win" : "bad"); } else autoCry(); scrollTo(0, 0); },
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-a]");
    if (b && !b.disabled) acts[b.dataset.a](b.dataset.v);
  });
  document.addEventListener("input", e => {
    if (e.target.id === "guess") {
      g.answers.nombre = e.target.value; save();
      if (net && g.team) { clearTimeout(nameTimer); nameTimer = setTimeout(sendName, 350); }
      const t = $("tab-nombre");
      t.className = e.target.value ? "set" : "";
      t.querySelector("small").textContent = e.target.value || "+1 Poké Ball";
    } else if (e.target.id === "me") myName = e.target.value;
    else if (e.target.id === "code") codeDraft = e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, "");
    else if (e.target.id.startsWith("name-")) readSetup();
  });
  document.addEventListener("change", e => {
    if (!e.target.closest("#setup") || e.target.id.startsWith("name-")) return;
    readSetup(); setup(); $(e.target.id)?.focus({ preventScroll: true });
  });
  function nameReady() {
    myName = $("me").value.trim();
    if (myName) return store.set("name", myName), true;
    homeError = "Escribe tu nombre para entrar."; home(); $("me").focus();
  }
  async function create() {
    busy = true; setup();
    try {
      const r = await fetch("api/rooms", { method: "POST", body: JSON.stringify(cfg) });
      if (!r.ok) throw 0;
      enter((await r.json()).code);
    } catch { busy = false; homeError = "No se pudo crear la partida. Comprueba tu conexión e inténtalo otra vez."; home(); }
  }
  document.addEventListener("submit", e => {
    e.preventDefault();
    if (busy) return;
    if (e.target.id === "joinf") {
      if (!nameReady()) return;
      const code = $("code").value;
      if (code.length < 4) { homeError = "El código tiene 4 letras."; home(); return $("code").focus(); }
      enter(code);
      $("join").textContent = "Entrando…";
      return;
    }
    readSetup();
    if (mode === "local" || mode === "solo") return start();
    if (mode === "new") return create();
    editing = false; Net.send({ t: "cfg", cfg }); lobby();
  });
  document.addEventListener("keydown", e => {
    if (!g || dlg.open || g.phase !== "place" || !myTurn() || e.target.id === "guess") return;
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const all = R.openSlots(dex, g), at = all.indexOf(g.slot);
    acts.slot(at < 0 ? all.at(d > 0 ? 0 : -1) : all[Math.max(0, Math.min(all.length - 1, at + d))]);
  });

  const back = store.get("room", null);
  if (back && myName && (!invited || invited === back)) { g = null; home(); enter(back); }
  else if (invited) { g = null; home(); }
  else g ? play() : home();
}
