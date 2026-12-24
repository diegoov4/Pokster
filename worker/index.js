// Servidor de Pokster: sirve la web y mantiene una sala (Durable Object) por cada código de partida.
import { DurableObject } from "cloudflare:workers";
import "../public/data/pokemon.js";
import "../public/rules.js";

const R = globalThis.Rules, dex = R.readDex(globalThis.POKEDEX);
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ"; // sin vocales: no salen palabras ni se confunde con números
const MAX_PLAYERS = 8, STEAL_MS = 25_000, IDLE_MS = 24 * 3600_000;
const json = (data, status = 200) => Response.json(data, { status });
const cleanName = s => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 16);

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path === "/api/rooms" && req.method === "POST") {
      const cfg = await req.json().catch(() => null);
      for (let i = 0; i < 8; i++) {
        const code = [...crypto.getRandomValues(new Uint32Array(4))].map(n => LETTERS[n % LETTERS.length]).join("");
        if (await env.ROOMS.getByName(code).open(code, cfg)) return json({ code });
      }
      return json({ error: "No se pudo crear la partida" }, 503);
    }
    const m = path.match(/^\/api\/rooms\/([A-Z]{4})$/);
    if (m && req.headers.get("Upgrade") === "websocket") return env.ROOMS.getByName(m[1]).fetch(req);
    return json({ error: "No existe" }, 404);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => { this.room = await ctx.storage.get("room") ?? null; });
  }

  // room: { code, cfg, host, owner, players: [{ id, name }], g, passed: [], votes: { jugador: hueco }, deadline, touched }
  async open(code, cfg) {
    if (this.room) return false;
    this.room = { code, cfg: R.cleanCfg(cfg), host: 0, owner: null, players: [], g: null, passed: [], votes: {}, deadline: 0 };
    await this.save();
    return true;
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async save() {
    const r = this.room;
    r.touched = Date.now();
    await this.ctx.storage.put("room", r);
    await this.ctx.storage.setAlarm(r.deadline || r.touched + IDLE_MS);
  }

  async alarm() {
    const r = this.room;
    if (!r) return;
    if (r.deadline && Date.now() >= r.deadline - 50) {
      this.reveal();
      return this.publish();
    }
    if (!r.deadline && Date.now() - r.touched >= IDLE_MS - 1000) {
      for (const ws of this.ctx.getWebSockets()) ws.close(4000, "La partida ha caducado");
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    await this.ctx.storage.setAlarm(r.deadline || r.touched + IDLE_MS);
  }

  ids(except) {
    return new Set(this.ctx.getWebSockets().filter(ws => ws !== except && ws.readyState === 1).map(ws => ws.deserializeAttachment()).filter(Boolean));
  }
  online(i, ids = this.ids()) { return ids.has(this.room.players[i]?.id); }

  view(i, ids) {
    const r = this.room;
    let g = null;
    if (r.g) {
      g = { ...r.g };
      delete g.deck; delete g.discard;
      if (g.phase !== "reveal" && !g.team) g.answers = {};
    }
    return {
      t: "room", code: r.code, cfg: r.cfg, host: r.host, me: i, g, passed: r.passed, votes: r.votes ?? {},
      left: r.deadline ? Math.max(0, r.deadline - Date.now()) : 0,
      players: r.players.map(p => ({ name: p.name, on: ids.has(p.id) })), max: MAX_PLAYERS,
    };
  }

  broadcast(note, except) {
    const ids = this.ids(except), views = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const i = this.room.players.findIndex(p => p.id === ws.deserializeAttachment());
      if (i < 0) continue;
      if (!views.has(i)) views.set(i, JSON.stringify({ ...this.view(i, ids), note }));
      try { ws.send(views.get(i)); } catch {}
    }
  }
  async publish(note) { await this.save(); this.broadcast(note); }

  reveal() {
    const r = this.room;
    if (r.g?.phase === "steal") R.reveal(dex, r.g);
    r.deadline = 0;
  }

  // Quién puede robar todavía: conectado, con balls, sin haber pasado y con algún hueco libre.
  pending(ids) {
    const r = this.room;
    return R.freeSlots(dex, r.g) < 1 ? [] : R.rivals(r.g).filter(i => this.online(i, ids) && !r.passed.includes(i));
  }
  settle(ids) {
    if (this.room.g?.phase === "steal" && !this.pending(ids).length) this.reveal();
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== "object") return;
    const r = this.room, fail = error => ws.send(JSON.stringify({ t: "error", error }));
    if (!r) { fail("No hay ninguna partida con ese código."); return ws.close(4004, "sin sala"); }
    if (m.t === "join") return this.join(ws, m, fail);

    const i = r.players.findIndex(p => p.id === ws.deserializeAttachment());
    if (i < 0) return;
    const host = i === r.host, g = r.g, mine = g && g.turn === i;
    const slotOk = g && Number.isInteger(m.slot) && m.slot >= 0 && m.slot <= R.active(g).cards.length && R.slotOpen(dex, g, m.slot);
    const moment = () => r.g && [r.g.round, r.g.turn, r.g.current, r.g.phase, R.active(r.g).cards.length].join();
    const before = moment();
    let note;
    switch (m.t) {
      case "cfg":
        if (!host || g) return;
        r.cfg = R.cleanCfg(m.cfg);
        break;
      case "start": {
        if (!host || (g && g.phase !== "over")) return;
        if (r.players.length < 2) return fail("Hace falta al menos otra persona.");
        const cfg = { ...r.cfg, names: r.players.map(p => p.name) };
        if (cfg.gens.length < 2) cfg.asks = cfg.asks.filter(k => k !== "region");
        const have = R.pool(dex, cfg).length, need = R.minPool(cfg);
        if (have < need) return fail(`Con estos ajustes solo hay ${have} Pokémon y hacen falta ${need}. Añade generaciones o formas.`);
        r.g = R.create(dex, cfg);
        r.passed = []; r.deadline = 0;
        break;
      }
      case "lobby": // volver a la sala al acabar, sin quienes se han ido
        if (!host || g?.phase !== "over") return;
        this.prune(this.ids());
        r.g = null;
        break;
      case "kick":
        if (!host || g || !Number.isInteger(m.i) || m.i === i || !r.players[m.i]) return;
        this.remove(m.i, "Te han sacado de la partida.");
        break;
      case "leave":
        if (!g) this.remove(i);
        else { ws.serializeAttachment(null); this.absent(this.ids()); }
        ws.close(1000, "adiós");
        if (!r.players.length) { this.room = null; await this.ctx.storage.deleteAll(); return; }
        break;
      case "slot":
        if (!mine || g.phase !== "place" || !slotOk) return;
        g.slot = m.slot;
        break;
      case "vote": // cooperativo: sugerir un hueco a quien decide
        if (!g?.team || mine || g.phase !== "place" || !slotOk) return;
        r.votes ??= {};
        if (r.votes[i] === m.slot) delete r.votes[i]; else r.votes[i] = m.slot;
        break;
      case "answer": // cooperativo: los mini retos los resuelve cualquiera
        if (!g?.team || g.phase !== "place" || !g.cfg.asks.includes(m.k)) return;
        if (m.k === "nombre") g.answers.nombre = String(m.v ?? "").slice(0, 30);
        else if (m.k === "tipo") g.answers.tipo = R.cleanTypes(m.v);
        else if (Number.isInteger(m.v)) g.answers[m.k] = m.v;
        else delete g.answers[m.k];
        break;
      case "skip":
        if (!mine || !R.skip(dex, g)) return;
        note = `${r.players[i].name} cambia de Pokémon`;
        break;
      case "buy": {
        const c = mine && R.buy(g);
        if (!c) return;
        note = `${r.players[i].name} consigue a ${dex.get(c[0]).es}`;
        break;
      }
      case "confirm": {
        if (!mine || g.phase !== "place" || !slotOk) return;
        g.slot = m.slot;
        if (!g.team) {
          const a = m.answers ?? {};
          g.answers = { nombre: String(a.nombre ?? "").slice(0, 30) };
          g.answers.tipo = R.cleanTypes(a.tipo);
          for (const k of ["region", "fase"]) if (Number.isInteger(a[k])) g.answers[k] = a[k];
        }
        r.passed = [];
        R.confirm(dex, g);
        if (g.phase === "steal") { r.deadline = Date.now() + STEAL_MS; this.settle(); }
        break;
      }
      case "steal":
        if (!slotOk || !R.steal(g, i, m.slot)) return fail("Ese hueco ya está cogido.");
        this.settle();
        break;
      case "pass":
        if (g?.phase !== "steal" || mine || r.passed.includes(i)) return;
        r.passed.push(i);
        this.settle();
        break;
      case "next":
        if (g?.phase !== "reveal" || m.round !== g.round || m.turn !== g.turn || !(mine || host)) return;
        R.next(dex, g);
        break;
      case "skipTurn":
        if (!host || !g || mine || m.turn !== g.turn) return;
        note = `Se salta el turno de ${r.players[g.turn].name}`;
        if (!R.skipTurn(dex, g)) return;
        r.deadline = 0;
        break;
      default: return;
    }
    if (moment() !== before) r.votes = {};
    await this.publish(note);
  }

  async join(ws, m, fail) {
    const r = this.room, id = String(m.id ?? ""), name = cleanName(m.name);
    if (!/^[\w-]{16,64}$/.test(id) || !name) return fail("Escribe tu nombre para entrar.");
    let i = r.players.findIndex(p => p.id === id), note;
    if (i < 0) {
      if (r.players.length >= MAX_PLAYERS) { fail("La partida está llena."); return ws.close(4003, "llena"); }
      let free = name;
      for (let k = 2; r.players.some(p => p.name.toLowerCase() === free.toLowerCase()); k++) free = `${name.slice(0, 13)} ${k}`;
      if (r.g && r.g.phase !== "over" && !R.join(r.g, free)) { fail("No quedan cartas para alguien más."); return ws.close(4003, "sin cartas"); }
      if (r.g?.phase === "over") { fail("Esa partida acaba de terminar. Espera a que vuelvan a la sala."); return ws.close(4003, "acabada"); }
      i = r.players.push({ id, name: free }) - 1;
      note = `${free} entra en la partida`;
    }
    r.owner ??= id;
    ws.serializeAttachment(id);
    this.absent(this.ids());
    await this.publish(note);
  }

  remove(i, why) {
    const r = this.room, [p] = r.players.splice(i, 1);
    for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment() === p.id) {
      if (why) { try { ws.send(JSON.stringify({ t: "error", error: why })); } catch {} ws.close(4001, "fuera"); }
      ws.serializeAttachment(null);
    }
    if (i < r.host) r.host--;
    else if (i === r.host) r.host = 0;
    this.absent(this.ids());
  }
  prune(ids) {
    const r = this.room, host = r.players[r.host];
    r.players = r.players.filter(p => ids.has(p.id));
    r.host = Math.max(0, r.players.indexOf(host));
  }
  // Si falta quien creó la partida, el mando pasa a otra persona conectada hasta que vuelva.
  // Tampoco se espera a los ausentes para robar.
  absent(ids) {
    const r = this.room, owner = r.players.findIndex(p => p.id === r.owner);
    if (owner >= 0 && ids.has(r.owner)) r.host = owner;
    else if (!ids.has(r.players[r.host]?.id)) {
      const k = r.players.findIndex(p => ids.has(p.id));
      if (k >= 0) r.host = k;
    }
    this.settle(ids);
  }

  async webSocketClose(ws) {
    if (!this.room || !ws.deserializeAttachment()) return;
    this.absent(this.ids(ws));
    await this.save();
    this.broadcast(undefined, ws);
  }
  webSocketError(ws) { return this.webSocketClose(ws); }
}
