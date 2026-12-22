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
  const save = () => store.set("game", g);

  // ---------- Preparar partida ----------
  const pick = (type, name, value, on, title, sub = "", off = false) =>
    `<label class="pick"><input type="${type}" name="${name}" id="${name}-${value}" value="${value}" ${on ? "checked" : ""} ${off ? "disabled" : ""}><span><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span></label>`;

  function setup() {
    const n = cfg.names.length, solo = n === 1, size = R.pool(dex, cfg).length, need = R.minPool(cfg);
    const demo = [[1, 0], [25, 0], [150, 0]];
    app.className = "setup";
    app.innerHTML = `
      <header class="hero">
        <div><h1>Pokster</h1><p>¿Va antes o después en la Pokédex? Coloca cada Pokémon en tu línea y sé el primero en reunir ${cfg.goal || "todas las"} cartas.</p>
          <button class="ghost" data-a="rules">Cómo se juega</button></div>
        <div class="fan" aria-hidden="true">${demo.map((c, i) => `<div class="card">${sprite(c, i === 1 ? "dark" : "")}<b>${i === 1 ? "#????" : num(c[0])}</b></div>`).join("")}</div>
      </header>
      <form id="setup" class="panel">
        <fieldset><legend>Jugadores</legend>
          <div class="names">${cfg.names.map((x, i) => `<div><input id="name-${i}" maxlength="16" value="${esc(x)}" aria-label="Nombre del jugador ${i + 1}">${n > 1 ? `<button type="button" class="x" data-a="del" data-v="${i}" aria-label="Quitar a ${esc(x)}">×</button>` : ""}</div>`).join("")}
          ${n < 6 ? `<button type="button" class="add" data-a="add">Añadir jugador</button>` : ""}</div>
          <p class="note">${solo ? "En solitario juegas contra tus fallos." : "Os pasáis el mismo dispositivo. Podéis robaros cartas."}</p></fieldset>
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
          <div class="picks">${[[5, "5", "Rápida"], [10, "10", "Como Hitster"], [15, "15", "Larga"], ...(solo ? [[0, "Sin fin", "A por el récord"]] : [])].map(([v, t, s]) => pick("radio", "goal", v, cfg.goal === v, t, s)).join("")}</div></fieldset>
        ${solo ? `<fieldset><legend>Fallos permitidos</legend><div class="picks">${[[1, "1"], [3, "3"], [5, "5"], [0, "Sin límite"]].map(([v, t]) => pick("radio", "lives", v, cfg.lives === v, t, "", !cfg.goal && !v)).join("")}</div></fieldset>` : ""}
        <div class="go"><p>${size < need ? `<strong>Solo hay ${size} Pokémon con estos filtros y hacen falta ${need}.</strong> Añade generaciones o formas.` : `<b>${size}</b> Pokémon en el mazo`}</p>
          <button class="main" id="start" ${size < need ? "disabled" : ""}>Empezar partida</button></div>
      </form>
      <footer>Juego de fans sin ánimo de lucro, sin relación con Nintendo, The Pokémon Company ni Hitster. Datos, dibujos y gritos de <a href="https://pokeapi.co">PokeAPI</a>.</footer>`;
  }

  function readSetup() {
    const vals = n => [...document.querySelectorAll(`[name=${n}]:checked`)].map(e => e.value);
    cfg.names = cfg.names.map((x, i) => $("name-" + i)?.value ?? x);
    cfg.gens = vals("gens").map(Number);
    cfg.kinds = vals("kinds");
    if (cfg.hint !== "grito") cfg.cries = vals("cries").length > 0;
    cfg.hint = vals("hint")[0];
    const regionOff = $("asks-region").disabled && cfg.asks.includes("region");
    cfg.asks = ASKS.map(a => a[0]).filter(k => vals("asks").includes(k) || (k === "region" && regionOff));
    cfg.goal = Number(vals("goal")[0] ?? 10);
    if ($("lives-3")) cfg.lives = Number(vals("lives")[0] ?? 3);
    fixCfg();
  }
  function fixCfg() {
    if (cfg.names.length > 1 && !cfg.goal) cfg.goal = 10;
    if (!cfg.goal && !cfg.lives) cfg.lives = 3; // sin fin y sin fallos no acabaría nunca
    store.set("cfg", cfg);
  }

  function start() {
    const c = structuredClone(cfg);
    c.names = c.names.map((x, i) => x.trim() || `Jugador ${i + 1}`);
    if (c.gens.length < 2) c.asks = c.asks.filter(k => k !== "region");
    if (R.pool(dex, c).length < R.minPool(c)) return;
    g = R.create(dex, c);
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
    return v === undefined || v === "" ? "" : k === "nombre" ? v : options[k]().find(o => o[0] === v)[1];
  };
  const typeTag = t => `<span class="type" style="--c:${TYPE_COLOR[t]}">${esc(TYPES[t])}</span>`;

  function asksHtml() {
    if (!g.cfg.asks.length) return "";
    const list = ASKS.filter(a => g.cfg.asks.includes(a[0]));
    return `<section class="asks"><h2>Mini retos</h2><div class="tabs">${list.map(([k, t, s]) =>
      `<button data-a="tab" data-v="${k}" id="tab-${k}" aria-expanded="${tab === k}" class="${answerText(k) ? "set" : ""}"><b>${t}</b><small>${esc(answerText(k) || "+" + s)}</small></button>`).join("")}</div>
      ${!tab ? "" : tab === "nombre" ? `<input id="guess" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="30" placeholder="¿Quién es ese Pokémon?" aria-label="Nombre del Pokémon" value="${esc(g.answers.nombre ?? "")}">`
        : `<div class="row">${options[tab]().map(([v, t]) => `<button class="chip" id="o-${v}" data-a="answer" data-v="${v}" aria-pressed="${g.answers[tab] === v}" ${tab === "tipo" ? `style="--c:${TYPE_COLOR[v]}"` : ""}>${t}</button>`).join("")}</div>`}</section>`;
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

  function lineHtml() {
    const p = R.active(g), r = g.result, open = g.phase === "reveal", cards = open ? r.line : p.cards;
    const card = c => `<div class="card">${sprite(c)}<b>${num(c[0])}</b><small>${esc(dex.get(c[0]).es)}</small></div>`;
    const ghost = (cls, text) => `<div class="card ${cls}">${g.hint === "imagen" || open ? sprite(g.current) : `<i class="q">?</i>`}<b>${open ? num(g.current[0]) : "#????"}</b><small>${esc(text)}</small></div>`;
    let h = "";
    for (let i = 0; i <= cards.length; i++) {
      const s = g.steals.find(x => x.slot === i);
      if (g.slot === i) h += ghost(open ? (r.right ? "ok" : "ko") : "mine", open ? (r.right ? "¡Bien!" : "Aquí no") : g.phase === "steal" ? p.name : "¿Aquí?");
      else if (s) h += ghost(open ? (r.thief === s.p ? "ok" : "ko") : "thief", g.players[s.p].name);
      else if (g.phase === "place" || (g.phase === "steal" && thief !== null)) {
        const a = cards[i - 1], b = cards[i];
        h += `<button class="slot" id="slot-${i}" data-a="slot" data-v="${i}" aria-label="${!a ? `Antes de ${num(b[0])}` : !b ? `Después de ${num(a[0])}` : `Entre ${num(a[0])} y ${num(b[0])}`}">+</button>`;
      }
      if (cards[i]) h += card(cards[i]);
    }
    return h;
  }

  function resultText() {
    const r = g.result, [a, b] = r.between, p = R.active(g);
    const where = a === null ? `antes de ${num(b)}` : b === null ? `después de ${num(a)}` : `entre ${num(a)} y ${num(b)}`;
    const head = r.right ? "¡Bien colocado! La carta es tuya." : r.thief !== null ? `${g.players[r.thief].name} roba la carta: iba ${where}.` : `No era ahí: iba ${where}.`;
    const list = Object.entries(r.bonus).map(([k, ok]) => `${ASKS.find(x => x[0] === k)[1]} ${ok ? "✓" : "✗"}`).join(" · ");
    return { head, list, solo: g.players.length === 1 && g.cfg.lives ? `Fallos: ${p.fails} de ${g.cfg.lives}` : "" };
  }

  function barHtml() {
    const p = R.active(g);
    if (g.phase === "place") return `
      <button data-a="skip" id="skip" ${p.tokens < 1 ? "disabled" : ""}>Cambiar carta <small>1 ball</small></button>
      <button data-a="buy" id="buy" ${p.tokens < R.BUY_COST ? "disabled" : ""}>Carta gratis <small>${R.BUY_COST} balls</small></button>
      <button class="main" id="ok" data-a="confirm" ${g.slot === null ? "disabled" : ""}>${g.slot === null ? "Elige un hueco" : "Confirmar"}</button>`;
    if (g.phase === "steal") {
      const who = R.freeSlots(g) > 0 ? R.rivals(g) : [];
      return thief !== null ? `<p><b>${esc(g.players[thief].name)}</b>, toca el hueco donde crees que va.</p><button data-a="thief" id="nothief">Cancelar</button>`
        : `<p>${who.length ? `¿Alguien cree que ${esc(p.name)} falla? Robar cuesta 1 ball.` : "No quedan más robos."}</p>${who.map(i => `<button data-a="thief" id="th-${i}" data-v="${i}">Roba ${esc(g.players[i].name)}</button>`).join("")}<button class="main" id="ok" data-a="reveal">Revelar</button>`;
    }
    const t = resultText();
    return `<p class="${g.result.right ? "yes" : "no"}"><b>${esc(t.head)}</b>${t.list || t.solo ? `<br>${[t.list, t.solo].filter(Boolean).join(" · ")}` : ""}</p><button class="main" id="ok" data-a="next">Siguiente</button>`;
  }

  function play() {
    if (g.phase === "over") return end();
    const p = R.active(g), focus = document.activeElement?.id, caret = document.activeElement?.selectionStart;
    app.className = "play " + g.phase;
    app.innerHTML = `
      <header class="top"><h1>Pokster</h1>
        <button class="ghost" data-a="mute" id="mute" aria-pressed="${mute}">${mute ? "Activar sonido" : "Silenciar"}</button>
        <button class="ghost" data-a="rules">Reglas</button><button class="ghost" data-a="quit">Salir</button></header>
      <ul class="players">${g.players.map((x, i) => `<li class="${i === g.turn ? "on" : ""}"><b>${esc(x.name)}</b>
        <span class="count">${x.cards.length}${g.cfg.goal ? `<small>/${g.cfg.goal}</small>` : ""}</span>
        <span class="balls" role="img" aria-label="${x.tokens} Poké Balls y ${x.mini} puntos">${Array.from({ length: R.MAX_TOKENS }, (_, k) => ball(k < x.tokens)).join("")}
        ${g.cfg.asks.length ? `<em>${"●".repeat(x.mini)}${"○".repeat(R.MINI_PER_TOKEN - x.mini)}</em>` : ""}</span></li>`).join("")}</ul>
      <div class="board">
        <section class="panel dexp"><div class="lens" aria-hidden="true"><i></i><i></i><i></i><i></i></div>${screenHtml()}</section>
        <section class="panel linep"><h2>${g.players.length > 1 ? `Línea de ${esc(p.name)}` : "Tu línea"}</h2><p class="note">De menor a mayor número de Pokédex.</p><div class="line">${lineHtml()}</div></section>
        ${g.phase === "place" && g.cfg.asks.length ? `<div class="panel asksp">${asksHtml()}</div>` : ""}
      </div>
      <div class="bar"><div>${barHtml()}</div></div>`;
    const el = focus && $(focus);
    if (el) { el.focus({ preventScroll: true }); if (focus === "guess") el.setSelectionRange(caret, caret); }
  }

  function end() {
    const solo = g.players.length === 1, w = g.winner !== null ? g.players[g.winner] : null, me = g.players[0];
    const key = [g.cfg.goal, g.cfg.lives, g.cfg.hint, g.cfg.gens.join("")].join("-");
    const best = store.get("best", {});
    let rec = "";
    if (solo) {
      const now = g.cfg.goal ? (w ? me.fails : null) : me.cards.length, old = best[key];
      const better = now !== null && (old === undefined || (g.cfg.goal ? now < old : now > old));
      if (better && !g.counted) { best[key] = now; store.set("best", best); rec = "¡Nuevo récord con estos ajustes!"; }
      else if (old !== undefined) rec = g.cfg.goal ? `Tu récord con estos ajustes: ganar con ${old} ${old === 1 ? "fallo" : "fallos"}.` : `Tu récord con estos ajustes: ${old} cartas.`;
      if (g.counted) rec = g.counted;
      g.counted = rec; save();
    }
    const top = [...(w ? [w] : []), ...g.players.filter(x => x !== w).sort((a, b) => b.cards.length - a.cards.length)];
    app.className = "end";
    app.innerHTML = `<header class="hero"><div><h1>${w ? (solo ? "¡Has ganado!" : `¡Gana ${esc(w.name)}!`) : solo ? "Se acabó" : "Fin de la partida"}</h1>
      <p>${w ? `${w.cards.length} Pokémon bien ordenados.` : `${solo ? `Has reunido ${count(me.cards.length, "carta", "cartas")}.` : "No quedan cartas en el mazo."}`} ${rec}</p></div></header>
      <section class="panel">${top.map(x => `<article><h2>${esc(x.name)}</h2><p>${count(x.cards.length, "carta", "cartas")} · ${count(x.hits, "acierto", "aciertos")} · ${count(x.fails, "fallo", "fallos")} · ${count(x.bonus, "reto", "retos")}${solo ? "" : ` · ${count(x.steals, "robo", "robos")}`}</p>
      <div class="line">${x.cards.map(c => `<div class="card">${sprite(c)}<b>${num(c[0])}</b><small>${esc(dex.get(c[0]).es)}</small></div>`).join("")}</div></article>`).join("")}
      <div class="go"><button data-a="home">Cambiar ajustes</button><button class="main" data-a="again">Otra partida</button></div></section>`;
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
    <p><b>Poké Balls</b> (máximo 5): 1 cambia el Pokémon, 1 intenta robar y 3 dan una carta ya colocada.</p>
    <p>En Región cuenta la de su generación, también para las formas regionales. En Tipo basta con acertar uno.</p>
    <div class="go"><button class="main" data-a="close">Entendido</button></div>`);

  // ---------- Acciones ----------
  function shown() {
    Sound.stop();
    fx(g.result.right ? "good" : "bad");
    if (g.result.gained > 0 && !mute) setTimeout(() => fx("coin"), 350);
    setTimeout(() => { if (g?.phase === "reveal") autoCry(); }, 650);
    say(`${dex.get(g.current[0]).es}, ${num(g.current[0])}. ${resultText().head}`);
    tab = thief = null;
  }
  const acts = {
    rules, close: () => dlg.close(),
    add() { readSetup(); cfg.names.push(`Jugador ${cfg.names.length + 1}`); fixCfg(); setup(); },
    del(v) { readSetup(); cfg.names.splice(+v, 1); fixCfg(); setup(); },
    gens(v) { readSetup(); cfg.gens = [...GENS[v][1]]; fixCfg(); setup(); },
    cry,
    mute() { mute = !mute; store.set("mute", mute); if (mute) Sound.stop(); play(); },
    quit: () => open(`<h2 id="dlg-t">¿Salir de la partida?</h2><p>Se perderá el progreso.</p><div class="go"><button data-a="close">Seguir jugando</button><button class="main" data-a="home">Salir</button></div>`),
    home() { if (dlg.open) dlg.close(); Sound.stop(); g = null; save(); setup(); scrollTo(0, 0); },
    again: start,
    tab(v) { tab = tab === v ? null : v; play(); if (tab === "nombre") $("guess").focus(); },
    answer(v) { g.answers[tab] = g.answers[tab] === +v ? undefined : +v; save(); play(); },
    slot(v) {
      fx("tap");
      if (g.phase === "place") g.slot = +v;
      else if (R.steal(g, thief, +v)) thief = null;
      save(); play();
      if (g.phase === "place") $("ok").focus({ preventScroll: true });
    },
    skip() { if (R.skip(dex, g)) { tab = null; save(); play(); autoCry(); say("Pokémon nuevo"); } },
    buy() {
      const c = R.buy(g);
      if (!c) return;
      save(); fx(g.phase === "over" ? "win" : "coin"); play();
      say(`Has conseguido a ${dex.get(c[0]).es}, ${num(c[0])}`);
    },
    confirm() { if (R.confirm(dex, g)) { save(); if (g.phase === "reveal") shown(); play(); } },
    thief(v) { thief = v === undefined ? null : +v; play(); },
    reveal() { R.reveal(dex, g); save(); shown(); play(); },
    next() { R.next(dex, g); save(); play(); if (g.phase === "over") { Sound.stop(); fx(g.winner !== null ? "win" : "bad"); } else autoCry(); scrollTo(0, 0); },
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-a]");
    if (b && !b.disabled) acts[b.dataset.a](b.dataset.v);
  });
  document.addEventListener("input", e => {
    if (e.target.id === "guess") {
      g.answers.nombre = e.target.value; save();
      const t = $("tab-nombre");
      t.className = e.target.value ? "set" : "";
      t.querySelector("small").textContent = e.target.value || "+1 Poké Ball";
    } else if (e.target.id.startsWith("name-")) readSetup();
  });
  document.addEventListener("change", e => {
    if (!e.target.closest("#setup") || e.target.id.startsWith("name-")) return;
    readSetup(); setup(); $(e.target.id)?.focus({ preventScroll: true });
  });
  document.addEventListener("submit", e => { e.preventDefault(); readSetup(); start(); });
  document.addEventListener("keydown", e => {
    if (!g || dlg.open || g.phase !== "place" || e.target.id === "guess") return;
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const max = R.active(g).cards.length;
    acts.slot(g.slot === null ? (d > 0 ? 0 : max) : Math.max(0, Math.min(max, g.slot + d)));
  });

  g ? play() : setup();
}
