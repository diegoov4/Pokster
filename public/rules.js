// Reglas de Pokster, sin nada de pantalla. El estado es JSON puro: se puede guardar y recuperar tal cual.
(() => {
  const REGIONS = ["Kanto", "Johto", "Hoenn", "Sinnoh", "Teselia", "Kalos", "Alola", "Galar / Hisui", "Paldea"];
  const STAGES = ["No evoluciona", "1.ª fase", "2.ª fase", "3.ª fase"];
  const MAX_TOKENS = 5, START_TOKENS = 2, TEAM_TOKENS = 3, MINI_PER_TOKEN = 3, BUY_COST = 3;
  const DEFAULTS = {
    names: ["Jugador 1"], gens: [1, 2, 3, 4, 5, 6, 7, 8, 9], kinds: ["base", "regional", "mega", "gmax", "forma"],
    hint: "imagen", cries: true, asks: ["nombre", "region", "tipo", "fase"], goal: 10, lives: 3, coop: false, bots: 1, level: "normal",
  };
  // La máquina "recuerda" el número con un error (según el rango de la partida), acierta retos y se anima a robar.
  const LEVELS = {
    facil: { blur: 0.24, know: 0.25, dare: 0.3 }, normal: { blur: 0.12, know: 0.45, dare: 0.5 }, dificil: { blur: 0.04, know: 0.75, dare: 0.8 },
  };

  // Convierte las filas compactas de data/pokemon.js en un índice por número.
  function readDex(rows) {
    const dex = new Map(rows.map(([n, gen, es, en, genus, forms, from, tag]) => [n, {
      n, gen, es, en, genus, from, tag, next: [],
      forms: forms.map(([img, kind, form, types, cry]) => ({ img, kind, form, types, cry })),
    }]));
    for (const p of dex.values()) if (p.from) dex.get(p.from).next.push(p.n);
    return dex;
  }

  const depth = (dex, n) => dex.get(n).from ? depth(dex, dex.get(n).from) + 1 : 1;
  const stage = (dex, n) => !dex.get(n).from && !dex.get(n).next.length ? 0 : depth(dex, n);

  // Línea evolutiva completa por fases: [[1], [2], [3]]
  function family(dex, n) {
    while (dex.get(n).from) n = dex.get(n).from;
    const out = [];
    for (let row = [n]; row.length; row = row.flatMap(x => dex.get(x).next)) out.push(row);
    return out;
  }

  const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // Cómo suena un nombre escrito de oído en español: "yiglipaf" y "Jigglypuff" quedan casi iguales.
  const SOUNDS = [[/^es(?=[^aeiou])/, "s"], [/([bdgkptz])le$/, "$1el"], [/i([dklmnt])e$/, "ai$1"], [/a([dklmntv])e$/, "ei$1"], [/ew/g, "iu"], [/ph/g, "f"], [/sch|sh|ch/g, "x"], [/ck|qu|q/g, "k"], [/gh/g, "g"], [/wh|w/g, "u"], [/h/g, ""],
    [/ee|ea/g, "i"], [/oo|ou/g, "u"], [/c(?=[eiy])/g, "s"], [/c/g, "k"], [/z/g, "s"], [/v/g, "b"], [/ll|[jy]/g, "i"], [/(.)\1+/g, "$1"]];
  const ear = s => SOUNDS.reduce((t, [a, b]) => t.replace(a, b), s);

  function edits(a, b) { // letras de diferencia
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
      row = next;
    }
    return row[b.length];
  }
  const allowed = n => n < 4 ? 0 : n < 6 ? 1 : n < 9 ? 2 : 3;

  // No hace falta la ortografía exacta: vale si se parece lo suficiente (escrito o de oído)
  // y ningún otro Pokémon se parece más a lo escrito.
  function nameOk(dex, n, text) {
    const full = String(text || "");
    const bare = full.replace(/(^|\s)(mega|gigamax|primigenio|(de )?(alola|galar|hisui|paldea))(?=\s|$)/gi, " ");
    const t = plain(bare) || plain(full);
    if (!t) return false;
    const heard = ear(t);
    const far = p => Math.min(...[p.es, p.en].filter(Boolean).map(x => {
      const w = plain(x);
      return w === t ? -1 : Math.min(edits(w, t), edits(ear(w), heard));
    }));
    const me = dex.get(n), mine = far(me);
    if (mine < 0) return true;
    if (mine > allowed(Math.min(t.length, plain(me.es).length))) return false;
    for (const p of dex.values()) if (p.n !== n && far(p) < mine) return false;
    return true;
  }

  // Tipos marcados: uno o dos, sin repetir. Acepta también el número suelto de partidas antiguas.
  const cleanTypes = v => [...new Set([].concat(v ?? []))].filter(t => Number.isInteger(t) && t >= 1 && t <= 18).slice(0, 2);
  const sameTypes = (a, b) => a.length === b.length && a.every(t => b.includes(t));

  function pool(dex, cfg) {
    const out = [];
    for (const p of dex.values()) {
      if (!cfg.gens.includes(p.gen)) continue;
      const forms = p.forms.flatMap((f, i) => cfg.kinds.includes(f.kind) ? [i] : []);
      if (forms.length) out.push([p.n, forms]);
    }
    return out;
  }
  const minPool = cfg => (cfg.coop ? 1 : cfg.names.length) * ((cfg.goal || 10) + 2) + 5;

  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Cada especie sale una vez por partida, con una forma al azar: así Unown o Vivillon no acaparan el mazo.
  function create(dex, cfg, rng = Math.random) {
    const deck = shuffle(pool(dex, cfg).map(([n, f]) => [n, f[Math.floor(rng() * f.length)]]), rng);
    const g = {
      v: 1, cfg, deck, discard: [], turn: 0, round: 1, phase: "place", steals: [], answers: {}, slot: null,
      players: cfg.names.map(name => newcomer(name, cfg.coop ? null : deck.pop())),
    };
    // En cooperativo la línea, las balls y los fallos son del equipo; cada jugador solo guarda sus aciertos.
    if (cfg.coop) g.team = { ...newcomer("Equipo", deck.pop()), tokens: TEAM_TOKENS };
    deal(dex, g, rng);
    return g;
  }

  function draw(g, rng) {
    if (!g.deck.length) { g.deck = shuffle(g.discard, rng); g.discard = []; }
    return g.deck.pop();
  }

  function deal(dex, g, rng = Math.random) {
    g.current = draw(g, rng) || null;
    g.steals = []; g.answers = {}; g.slot = null; g.result = null;
    if (!g.current) { g.phase = "over"; g.winner = null; return; }
    g.phase = "place";
    const h = g.cfg.hint === "mezcla" ? ["imagen", "silueta", "grito"][Math.floor(rng() * 3)] : g.cfg.hint;
    const cry = dex.get(g.current[0]).forms[g.current[1]].cry;
    g.hint = h === "grito" && cry < 0 ? "silueta" : h;
  }

  const fits = (cards, slot, n) =>
    (slot === 0 || cards[slot - 1][0] <= n) && (slot === cards.length || cards[slot][0] >= n);
  function insert(cards, card) {
    let i = cards.findIndex(c => c[0] > card[0]);
    if (i < 0) i = cards.length;
    cards.splice(i, 0, card);
    return i;
  }
  const active = g => g.team || g.players[g.turn];
  const won = (g, p) => g.cfg.goal > 0 && p.cards.length >= g.cfg.goal;
  function finish(g, winner) { g.phase = "over"; g.winner = winner; }

  function skip(dex, g, rng = Math.random) {
    const p = active(g);
    if (g.phase !== "place" || p.tokens < 1) return false;
    p.tokens--;
    g.discard.push(g.current);
    deal(dex, g, rng);
    return true;
  }

  // Compra la carta de arriba del mazo: entra directa en la línea y el turno sigue.
  function buy(g, rng = Math.random) {
    const p = active(g);
    if (g.phase !== "place" || p.tokens < BUY_COST) return null;
    const card = draw(g, rng);
    if (!card) return null;
    p.tokens -= BUY_COST;
    insert(p.cards, card);
    g.slot = null;
    if (won(g, p)) finish(g, g.team ? "team" : g.turn);
    return card;
  }

  const rivals = g => g.team ? [] : g.players.map((_, i) => i).filter(i =>
    i !== g.turn && g.players[i].tokens > 0 && !g.steals.some(s => s.p === i));
  // Un hueco solo existe si cabe algún número de las generaciones en juego: entre el 62 y el 63 no hay nada.
  function slotOpen(dex, g, slot) {
    const cards = active(g).cards, lo = cards[slot - 1]?.[0] ?? 0, hi = cards[slot]?.[0] ?? dex.size + 1;
    for (let n = lo + 1; n < hi; n++) if (g.cfg.gens.includes(dex.get(n).gen)) return true;
    return false;
  }
  const openSlots = (dex, g) => Array.from({ length: active(g).cards.length + 1 }, (_, i) => i).filter(i => slotOpen(dex, g, i));
  // Huecos que quedan para robar
  const freeSlots = (dex, g) => openSlots(dex, g).filter(i => i !== g.slot && !g.steals.some(s => s.slot === i)).length;

  function confirm(dex, g) {
    if (g.phase !== "place" || g.slot === null) return false;
    if (rivals(g).length) g.phase = "steal"; else reveal(dex, g);
    return true;
  }

  function steal(g, i, slot) {
    if (g.phase !== "steal" || !rivals(g).includes(i) || slot === g.slot || g.steals.some(s => s.slot === slot)) return false;
    g.players[i].tokens--;
    g.steals.push({ p: i, slot });
    return true;
  }

  function reward(p, tokens, mini) {
    p.tokens = Math.min(MAX_TOKENS, p.tokens + tokens);
    p.mini += mini;
    while (p.mini >= MINI_PER_TOKEN && p.tokens < MAX_TOKENS) { p.mini -= MINI_PER_TOKEN; p.tokens++; }
    p.mini = Math.min(p.mini, MINI_PER_TOKEN - 1);
  }

  function reveal(dex, g) {
    const p = active(g), [n, f] = g.current, mon = dex.get(n), a = g.answers;
    const checks = {
      nombre: () => nameOk(dex, n, a.nombre), region: () => a.region === mon.gen,
      tipo: () => sameTypes(cleanTypes(a.tipo), mon.forms[f].types), fase: () => a.fase === stage(dex, n),
    };
    const bonus = {};
    for (const k of g.cfg.asks) if (a[k] !== undefined && a[k] !== "" && a[k]?.length !== 0) bonus[k] = checks[k]();
    const good = Object.keys(bonus).filter(k => bonus[k]);
    const before = p.tokens * MINI_PER_TOKEN + p.mini;
    reward(p, good.includes("nombre") ? 1 : 0, good.filter(k => k !== "nombre").length);
    const scorers = g.team ? [p, g.players[g.turn]] : [p];
    for (const x of scorers) x.bonus += good.length;

    const right = fits(p.cards, g.slot, n);
    const at = p.cards.filter(c => c[0] < n).length;
    const r = g.result = {
      right, bonus, gained: p.tokens * MINI_PER_TOKEN + p.mini - before, thief: null,
      between: [p.cards[at - 1]?.[0] ?? null, p.cards[at]?.[0] ?? null], line: p.cards.slice(),
    };
    const thief = right ? null : g.steals.find(s => fits(p.cards, s.slot, n));
    if (right) insert(p.cards, g.current);
    for (const x of scorers) x[right ? "hits" : "fails"]++;
    if (thief) { r.thief = thief.p; insert(g.players[thief.p].cards, g.current); g.players[thief.p].steals++; }
    if (!right && !thief) g.discard.push(g.current);
    g.phase = "reveal";
  }

  function next(dex, g, rng = Math.random) {
    if (g.phase !== "reveal") return;
    if (g.team) {
      if (won(g, g.team)) return finish(g, "team");
      if (g.cfg.lives && g.team.fails >= g.cfg.lives) return finish(g, null);
      return pass(dex, g, rng);
    }
    const i = g.players.findIndex(p => won(g, p));
    if (i >= 0) return finish(g, i);
    if (g.players.length === 1 && g.cfg.lives && g.players[0].fails >= g.cfg.lives) return finish(g, null);
    pass(dex, g, rng);
  }

  function pass(dex, g, rng) {
    g.turn = (g.turn + 1) % g.players.length;
    if (!g.turn) g.round++;
    deal(dex, g, rng);
  }

  // Salta a quien se ha desconectado. Devuelve las balls de los robos que quedan sin resolver.
  function skipTurn(dex, g, rng = Math.random) {
    if (g.phase !== "place" && g.phase !== "steal") return false;
    for (const s of g.steals) g.players[s.p].tokens++;
    g.discard.push(g.current);
    pass(dex, g, rng);
    return true;
  }

  const newcomer = (name, card) => ({ name, tokens: START_TOKENS, mini: 0, cards: card ? [card] : [], fails: 0, hits: 0, bonus: 0, steals: 0 });

  // Alguien entra con la partida empezada: recibe su carta y sus balls y juega cuando le toque.
  function join(g, name, rng = Math.random) {
    if (g.phase === "over") return false;
    const card = g.team ? null : draw(g, rng);
    if (!g.team && !card) return false;
    g.players.push(newcomer(name, card));
    g.cfg.names.push(name);
    return true;
  }

  function guess(dex, g, level, rng) {
    const all = [...dex.values()].filter(p => g.cfg.gens.includes(p.gen)).map(p => p.n);
    const bell = Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    const n = g.current[0] + bell * LEVELS[level].blur * (all.at(-1) - all[0]);
    const want = active(g).cards.filter(c => c[0] < n).length;
    return openSlots(dex, g).reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a);
  }

  // Jugada de la máquina: hueco y respuestas a los mini retos.
  function botPlay(dex, g, level, rng = Math.random) {
    const [n, f] = g.current, mon = dex.get(n), any = a => a[Math.floor(rng() * a.length)];
    const right = { nombre: mon.es, region: mon.gen, tipo: mon.forms[f].types, fase: stage(dex, n) };
    const other = { nombre: "", region: any(g.cfg.gens), tipo: [1 + Math.floor(rng() * 18)], fase: Math.floor(rng() * 4) };
    g.answers = {};
    for (const k of g.cfg.asks) g.answers[k] = rng() < LEVELS[level].know ? right[k] : other[k];
    g.slot = guess(dex, g, level, rng);
  }

  // La máquina roba si cree que la carta va en otro hueco y se atreve.
  function botSteal(dex, g, i, level, rng = Math.random) {
    const slot = guess(dex, g, level, rng);
    return slot !== g.slot && rng() < LEVELS[level].dare && steal(g, i, slot);
  }

  // Compra carta si le sobran balls o si con ella gana.
  const botBuys = g => active(g).tokens >= MAX_TOKENS || (active(g).tokens >= BUY_COST && active(g).cards.length === g.cfg.goal - 1);

  // Deja una configuración recibida de fuera en valores válidos.
  function cleanCfg(c) {
    const list = (v, ok, d) => { const r = ok.filter(x => Array.isArray(v) && v.includes(x)); return r.length ? r : d; };
    const one = (v, ok, d) => ok.includes(v) ? v : d;
    c = c && typeof c === "object" ? c : {};
    const coop = c.coop === true, lives = coop ? one(c.lives, [1, 3, 5, 0], 3) : 0;
    return {
      names: [], gens: list(c.gens, DEFAULTS.gens, DEFAULTS.gens), kinds: list(c.kinds, DEFAULTS.kinds, DEFAULTS.kinds),
      hint: one(c.hint, ["imagen", "silueta", "grito", "mezcla"], "imagen"), cries: c.cries !== false,
      asks: list(c.asks, DEFAULTS.asks, []), goal: one(c.goal, lives ? [5, 10, 15, 0] : [5, 10, 15], 10), lives, coop,
    };
  }

  const api = { REGIONS, STAGES, MAX_TOKENS, MINI_PER_TOKEN, BUY_COST, DEFAULTS, readDex, stage, family, nameOk, cleanTypes, pool,
    minPool, create, fits, active, skip, buy, rivals, slotOpen, openSlots, freeSlots, confirm, steal, reveal, next, skipTurn, join, cleanCfg, botPlay, botSteal, botBuys };
  globalThis.Rules = api;
  if (typeof module !== "undefined") module.exports = api;
})();
