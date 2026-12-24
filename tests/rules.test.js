// node --test
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const R = require("../public/rules.js");
require("../public/data/pokemon.js");
const dex = R.readDex(POKEDEX);
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const cfg = o => ({ ...structuredClone(R.DEFAULTS), ...o });
const rightSlot = g => R.active(g).cards.filter(c => c[0] < g.current[0]).length;
const wrongSlot = g => rightSlot(g) ? 0 : R.active(g).cards.length;

test("la Pokédex está completa y sus archivos existen", () => {
  assert.equal(dex.size, 1025);
  for (let n = 1; n <= 1025; n++) assert.equal(dex.get(n).forms[0].kind, "base");
  for (const p of dex.values()) for (const f of p.forms) {
    assert.ok(fs.existsSync(path.join(__dirname, `../public/img/${f.img >> 4}.webp`)));
    assert.ok(f.types.length && f.types.every(t => TYPES[t]));
    assert.ok(f.cry >= 0 && fs.existsSync(path.join(__dirname, `../public/audio/${CRIES[f.cry][0]}.mp3`)), p.es);
  }
});

test("evoluciones y fases", () => {
  assert.deepEqual(R.family(dex, 2), [[1], [2], [3]]);
  assert.deepEqual([1, 2, 3, 128, 25].map(n => R.stage(dex, n)), [1, 2, 3, 0, 2]);
});

test("nombres: tildes, erratas e inglés", () => {
  assert.ok(R.nameOk(dex, 25, " PIKACHU "));
  assert.ok(R.nameOk(dex, 25, "pikachi"));
  assert.ok(R.nameOk(dex, 669, "flabebe"));
  assert.ok(R.nameOk(dex, 29, "nidoran"));
  assert.ok(R.nameOk(dex, 984, "great tusk") && R.nameOk(dex, 984, "Colmilargo"));
  assert.ok(!R.nameOk(dex, 150, "mew") && !R.nameOk(dex, 25, "raichu") && !R.nameOk(dex, 25, ""));
});

test("filtros de generación y formas", () => {
  assert.equal(R.pool(dex, cfg({ gens: [1] })).length, 151);
  assert.equal(R.pool(dex, cfg({ gens: [1, 2], kinds: ["base"] })).length, 251);
  const g = R.create(dex, cfg({ kinds: ["mega"] }), seeded(3));
  assert.ok(g.deck.every(([n, f]) => dex.get(n).forms[f].kind === "mega"));
});

test("se gana con 10 cartas contando la inicial", () => {
  const g = R.create(dex, cfg({}), seeded(1));
  let turns = 0;
  while (g.phase !== "over") { g.slot = rightSlot(g); R.confirm(dex, g); assert.ok(g.result.right); R.next(dex, g, seeded(turns + 2)); turns++; }
  assert.equal(turns, 9);
  assert.equal(g.winner, 0);
  const n = g.players[0].cards.map(c => c[0]);
  assert.deepEqual(n, [...n].sort((a, b) => a - b));
});

test("en solitario se pierde al tercer fallo", () => {
  const g = R.create(dex, cfg({}), seeded(5));
  for (let i = 0; i < 3; i++) { g.slot = wrongSlot(g); R.confirm(dex, g); assert.ok(!g.result.right); R.next(dex, g); }
  assert.equal(g.phase, "over"); assert.equal(g.winner, null);
});

test("robo: cuesta una ball y se lleva la carta solo si el titular falla", () => {
  for (const fail of [true, false]) {
    const g = R.create(dex, cfg({ names: ["A", "B"] }), seeded(7));
    const good = rightSlot(g), bad = wrongSlot(g);
    g.slot = fail ? bad : good;
    R.confirm(dex, g);
    assert.equal(g.phase, "steal");
    assert.ok(!R.steal(g, 1, g.slot), "no vale el mismo hueco");
    assert.ok(R.steal(g, 1, fail ? good : bad));
    R.reveal(dex, g);
    assert.equal(g.players[1].tokens, 1);
    assert.equal(g.players[1].cards.length, fail ? 2 : 1);
    assert.equal(g.players[0].cards.length, fail ? 1 : 2);
  }
});

test("mini retos: 3 puntos hacen una ball, el nombre da otra y el tope es 5", () => {
  const g = R.create(dex, cfg({}), seeded(9));
  const [n, f] = g.current, m = dex.get(n);
  g.answers = { nombre: m.es, region: m.gen, tipo: m.forms[f].types, fase: R.stage(dex, n) };
  g.slot = wrongSlot(g); R.confirm(dex, g);
  assert.deepEqual([g.players[0].tokens, g.players[0].mini, g.result.gained], [4, 0, 6]);
  R.next(dex, g);
  g.players[0].tokens = 5; g.answers = { nombre: dex.get(g.current[0]).es }; g.slot = 0; R.confirm(dex, g);
  assert.equal(g.players[0].tokens, 5);
});

test("cambiar y comprar carta", () => {
  const g = R.create(dex, cfg({}), seeded(11)), old = g.current;
  assert.equal(R.buy(g), null);
  R.skip(dex, g); assert.notDeepEqual(g.current, old); assert.equal(g.players[0].tokens, 1);
  g.players[0].tokens = 3; assert.ok(R.buy(g)); assert.equal(g.players[0].cards.length, 2); assert.equal(g.players[0].tokens, 0);
});

test("200 partidas al azar terminan sin cartas repetidas", () => {
  for (let s = 1; s <= 200; s++) {
    const rng = seeded(s), n = 1 + s % 6;
    const g = R.create(dex, cfg({ names: Array(n).fill("x"), gens: n < 5 ? [1 + s % 9] : [1, 2], hint: "mezcla", goal: n > 3 ? 5 : 10 }), rng);
    let k = 0;
    while (g.phase !== "over" && k++ < 3000) {
      if (rng() < .1) R.skip(dex, g, rng);
      g.slot = Math.floor(rng() * (R.active(g).cards.length + 1)); R.confirm(dex, g);
      if (g.phase === "steal") { for (const i of R.rivals(g)) if (rng() < .4) R.steal(g, i, Math.floor(rng() * (R.active(g).cards.length + 1))); R.reveal(dex, g); }
      const all = [...g.deck, ...g.discard, ...g.players.flatMap(p => p.cards)].map(c => c[0]);
      assert.equal(new Set(all).size, all.length);
      R.next(dex, g, rng);
    }
    assert.equal(g.phase, "over");
  }
});

test("cooperativo: línea y fallos del equipo, sin robos, y ganan o pierden todos", () => {
  const c = cfg({ names: ["A", "B", "C"], coop: true, lives: 3 });
  const g = R.create(dex, c, seeded(21));
  assert.equal(g.team.tokens, 3);
  assert.ok(R.join(g, "D"));
  const turns = [];
  while (g.phase !== "over") { turns.push(g.turn); g.slot = rightSlot(g); R.confirm(dex, g); assert.equal(g.phase, "reveal"); R.next(dex, g); }
  assert.equal(g.winner, "team"); assert.equal(g.team.cards.length, 10);
  assert.deepEqual(turns.slice(0, 5), [0, 1, 2, 3, 0]);
  assert.equal(g.players.reduce((n, p) => n + p.hits, 0), 9);
  const h = R.create(dex, c, seeded(22));
  for (let i = 0; i < 3; i++) { h.slot = wrongSlot(h); R.confirm(dex, h); R.next(dex, h); }
  assert.equal(h.phase, "over"); assert.equal(h.winner, null);
});

test("la configuración que llega de fuera queda siempre válida", () => {
  assert.deepEqual(R.cleanCfg(null), R.cleanCfg({ goal: "x", lives: -1, gens: ["a"], hint: 3 }));
  assert.equal(R.cleanCfg({ goal: 0 }).goal, 10);
  assert.equal(R.cleanCfg({ goal: 0, coop: true, lives: 0 }).goal, 10);
  assert.equal(R.cleanCfg({ goal: 0, coop: true, lives: 3 }).goal, 0);
});

test("la máquina acierta más cuanto más nivel, y sus partidas terminan", () => {
  const rate = {};
  for (const level of ["facil", "normal", "dificil"]) {
    let hits = 0, all = 0;
    for (let s = 1; s <= 60; s++) {
      const rng = seeded(s * 31), g = R.create(dex, cfg({ names: ["a", "b", "c"] }), rng);
      for (let k = 0; g.phase !== "over"; k++) {
        assert.ok(k < 500);
        if (R.botBuys(g)) { R.buy(g, rng); if (g.phase === "over") break; }
        R.botPlay(dex, g, level, rng);
        R.confirm(dex, g);
        if (g.phase === "steal") { for (const i of R.rivals(g)) R.botSteal(dex, g, i, level, rng); R.reveal(dex, g); }
        all++; if (g.result.right) hits++;
        R.next(dex, g, rng);
      }
    }
    rate[level] = hits / all;
  }
  console.log("aciertos", rate);
  assert.ok(rate.facil < rate.normal - 0.08 && rate.normal < rate.dificil - 0.08);
});

test("nombres escritos de oído", () => {
  const by = Object.fromEntries([...dex.values()].flatMap(p => [[p.en || p.es, p.n], [p.es, p.n]]));
  const yes = { Jigglypuff: "yiglipaf", Charizard: "charisar", Pikachu: "picachu", Bulbasaur: "bulbasor", Squirtle: "escuirtel", Mewtwo: "miutu",
    Gyarados: "guiarados", Rayquaza: "raicuaza", Feraligatr: "feraligator", Snorlax: "esnorlax", Dragonite: "dragonait", Arcanine: "arcanain",
    Typhlosion: "tiflosion", Lucario: "lukario", Greninja: "greninya", Sylveon: "silveon", Vaporeon: "baporeon", Butterfree: "buterfri",
    Alakazam: "alacasam", Eevee: "ivi", Beedrill: "bidril", Gengar: "guengar", Machamp: "machamp", Wobbuffet: "wobufet", Meganium: "meganium" };
  const failed = Object.entries(yes).filter(([p, t]) => !R.nameOk(dex, by[p], t));
  assert.deepEqual(failed, []);
  assert.ok(R.nameOk(dex, 6, "Mega Charizard") && R.nameOk(dex, 19, "ratata de alola"));
  for (const [n, t] of [[25, "raichu"], [150, "mew"], [30, "nidorino"], [6, "charmeleon"], [6, "charmander"], [311, "minun"], [133, "a"], [25, "pi"], [1, "ivysaur"]])
    assert.ok(!R.nameOk(dex, n, t), t);
});

test("ningún nombre exacto vale para otro Pokémon", () => {
  const all = [...dex.values()];
  for (const p of all) for (const q of [all[p.n % 1025], all[(p.n * 7) % 1025], ...p.next.map(n => dex.get(n))])
    assert.equal(R.nameOk(dex, q.n, p.es), q.n === p.n || (p.n === 29 && q.n === 32) || (p.n === 32 && q.n === 29), p.es + " / " + q.es);
});

test("el tipo exige todos los que tiene", () => {
  const ask = (n, tipo) => {
    const g = R.create(dex, cfg({ asks: ["tipo"] }), seeded(4));
    g.current = [n, 0]; g.answers = { tipo }; g.slot = 0; R.confirm(dex, g);
    return g.result.bonus.tipo;
  };
  assert.equal(ask(6, [3, 10]), true);   // Charizard: Fuego y Volador, en cualquier orden
  assert.equal(ask(6, [10]), false);
  assert.equal(ask(6, [10, 16]), false);
  assert.equal(ask(25, [13]), true);     // Pikachu: solo Eléctrico
  assert.equal(ask(25, [13, 3]), false);
  assert.equal(ask(25, 13), true);       // formato antiguo
  assert.equal(ask(25, []), undefined);  // sin contestar
});

test("no hay hueco donde no cabe ningún número", () => {
  const line = (gens, ...ns) => { const g = R.create(dex, cfg({ gens }), seeded(8)); g.players[0].cards = ns.map(n => [n, 0]); g.slot = null; return g; };
  const all = R.DEFAULTS.gens;
  assert.deepEqual(R.openSlots(dex, line(all, 62, 63)), [0, 2]);
  assert.deepEqual(R.openSlots(dex, line(all, 62, 64)), [0, 1, 2]);
  assert.deepEqual(R.openSlots(dex, line(all, 1, 2, 1024, 1025)), [2]);
  assert.deepEqual(R.openSlots(dex, line([1], 10, 151)), [0, 1]);
  assert.deepEqual(R.openSlots(dex, line([1, 3], 151, 252)), [0, 2]);
  const g = line(all, 62, 63);
  g.slot = 0; assert.equal(R.freeSlots(dex, g), 1);
  for (let s = 1; s < 200; s++) { R.botPlay(dex, g, "facil", seeded(s * 7)); assert.notEqual(g.slot, 1); }
});

test("el hueco correcto siempre está disponible", () => {
  for (let s = 1; s <= 60; s++) {
    const rng = seeded(s * 13), g = R.create(dex, cfg({ gens: [1 + s % 9], goal: 15 }), rng);
    while (g.phase !== "over") { g.slot = rightSlot(g); assert.ok(R.slotOpen(dex, g, g.slot)); R.confirm(dex, g); R.next(dex, g, rng); }
  }
});
