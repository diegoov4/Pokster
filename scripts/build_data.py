#!/usr/bin/env python3
"""Genera data/pokemon.js, img/*.webp y audio/*.mp3 con los datos, dibujos y gritos de PokeAPI.

Uso: python3 scripts/build_data.py [carpeta_cache]
Requiere Pillow y ffmpeg. Solo hace falta repetirlo cuando salgan Pokémon nuevos.
"""
import collections, concurrent.futures as cf, csv, hashlib, io, json, pathlib, subprocess, sys, time
import http.client, urllib.error, urllib.request
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / ".cache")
CSV = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/"
ART = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/"
CRY = "https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/"
TYPE_ICON = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/types/generation-viii/sword-shield/small/"
RATE, GAP = 22050, 0.3  # gritos: mono, con silencio entre uno y otro
ULTRA = {*range(793, 800), *range(803, 807)}
CELL, SIDE = 256, 4  # cada atlas: 4x4 dibujos de 256 px

# Formas que se ven igual que otra (o que no tienen dibujo propio).
SKIP_IDS = {"starter", "battle-bond", "own-tempo", "antique", "artisan", "masterpiece",
            "10-power-construct", "50-power-construct", "spiky-eared"}
SKIP_SPECIES = {414, 664, 665}
REGIONS = {"alola": "Forma de Alola", "galar": "Forma de Galar", "hisui": "Forma de Hisui",
           "paldea": "Forma de Paldea"}
ES = {
    "50": "Forma 50%",
    "galar-standard": "Forma de Galar", "galar-zen": "Modo Daruma de Galar",
    "paldea-combat-breed": "Forma de Paldea (variedad combatiente)",
    "paldea-blaze-breed": "Forma de Paldea (variedad ardiente)",
    "paldea-aqua-breed": "Forma de Paldea (variedad acuática)",
    "origin": "Forma Origen", "therian": "Forma Tótem", "white-striped": "Forma Raya Blanca",
    "family-of-three": "Familia de tres", "blue-plumage": "Plumaje azul",
    "yellow-plumage": "Plumaje amarillo", "white-plumage": "Plumaje blanco",
    "hero": "Forma Heroica", "droopy": "Forma Lánguida", "stretchy": "Forma Recta",
    "three-segment": "Forma Trinodular", "roaming": "Forma Andante", "female": "Hembra",
    "limited-build": "Configuración limitada", "sprinting-build": "Configuración de carrera",
    "swimming-build": "Configuración de nado", "gliding-build": "Configuración de planeo",
    "low-power-mode": "Modo limitado", "drive-mode": "Modo conducción",
    "aquatic-mode": "Modo acuático", "glide-mode": "Modo planeo",
}


def get(url):
    path = CACHE / hashlib.sha1(url.encode()).hexdigest()
    if path.exists():
        return path.read_bytes() or None
    for attempt in range(5):
        try:
            data = urllib.request.urlopen(url, timeout=60).read()
            break
        except urllib.error.HTTPError as e:
            if e.code == 404:
                data = b""
                break
            time.sleep(2 ** attempt)
        except (OSError, http.client.HTTPException):
            time.sleep(2 ** attempt)
    else:
        raise RuntimeError("No se pudo descargar " + url)
    path.write_bytes(data)
    return data or None


def table(name):
    return list(csv.DictReader(io.StringIO(get(CSV + name + ".csv").decode())))


def names(rows, key, *cols):
    out = collections.defaultdict(dict)
    for r in rows:
        out[int(r[key])][r["local_language_id"]] = tuple(r[c] for c in cols)
    return out


def classify(ident):
    if ident.startswith("mega") or ident == "primal":
        return "mega"
    if ident in ("gmax", "eternamax"):
        return "gmax"
    if ident.split("-")[0] in REGIONS:
        return "regional"
    return "forma"


def label(ident, form, kind, gmax_of):
    if ident == "eternamax":
        return "Dinamax Infinito"
    if kind == "gmax":
        return "Gigamax" + gmax_of
    if ident in ES:
        return ES[ident]
    if ident in REGIONS:
        return REGIONS[ident]
    if kind == "mega" and ident != "primal":
        suffix = {"mega-x": " X", "mega-y": " Y", "mega-z": " Z"}.get(ident, "")
        return "Megaevolución" + suffix
    text = (form.get("7") or form.get("9") or ("",))[0]
    return text or ident.replace("-", " ").capitalize()


def decode(ogg):
    return subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-t", "5", "-f", "s16le", "-ac", "1",
                           "-ar", str(RATE), "pipe:1"], input=ogg, capture_output=True, check=True).stdout


def build_cries(pids):
    """Agrupa los gritos de 16 en 16 y devuelve {id: índice} y [[archivo, inicio, duración], ...]."""
    with cf.ThreadPoolExecutor(16) as ex:
        found = [(p, d) for p, d in zip(pids, ex.map(lambda p: get(f"{CRY}{p}.ogg"), pids)) if d]
        pcm = list(ex.map(lambda x: decode(x[1]), found))
    out = ROOT / "public/audio"
    out.mkdir(exist_ok=True)
    for old in out.glob("*.mp3"):
        old.unlink()
    index, cries = {}, []
    for start in range(0, len(found), 16):
        track = b""
        for (pid, _), raw in zip(found[start:start + 16], pcm[start:start + 16]):
            index[pid] = len(cries)
            cries.append([start // 16, round(len(track) / 2 / RATE, 3), round(len(raw) / 2 / RATE, 3)])
            track += raw + b"\0\0" * int(RATE * GAP)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ac", "1", "-ar", str(RATE), "-i", "pipe:0",
                        "-b:a", "48k", str(out / f"{start // 16}.mp3")], input=track, check=True)
    return index, cries


def build_atlas(number, blobs):
    sheet = Image.new("RGBA", (CELL * SIDE, CELL * SIDE))
    for i, data in enumerate(blobs):
        im = Image.open(io.BytesIO(data)).convert("RGBA")
        im = im.crop(im.getchannel("A").getbbox())
        im.thumbnail((CELL - 12, CELL - 12), Image.LANCZOS)
        sheet.paste(im, (i % SIDE * CELL + (CELL - im.width) // 2, i // SIDE * CELL + (CELL - im.height) // 2))
    sheet.save(ROOT / "public/img" / f"{number}.webp", quality=80, method=4)


def build_type_icons():
    """Los 18 iconos de tipo en una tira horizontal, en el orden de su número."""
    strip = Image.new("RGBA", (18 * 60, 60))
    for t in range(1, 19):
        strip.paste(Image.open(io.BytesIO(get(f"{TYPE_ICON}{t}.png"))).convert("RGBA"), ((t - 1) * 60, 0))
    strip.save(ROOT / "public/types.webp", quality=92, method=6)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    pokemon = {int(p["id"]): p for p in table("pokemon")}
    sp_names = names(table("pokemon_species_names"), "pokemon_species_id", "name", "genus")
    form_names = names(table("pokemon_form_names"), "pokemon_form_id", "form_name")
    types = collections.defaultdict(list)
    for t in table("pokemon_types"):
        types[int(t["pokemon_id"])].append(int(t["type_id"]))
    type_names = {k: v["7"][0] for k, v in names(table("type_names"), "type_id", "name").items() if k <= 18}
    build_type_icons()
    species, todo = [], []
    for s in table("pokemon_species"):
        n = int(s["id"])
        es, en = sp_names[n]["7"][0], sp_names[n]["9"][0]
        tag = ("Ultraente" if n in ULTRA else "Singular" if s["is_mythical"] == "1"
               else "Legendario" if s["is_legendary"] == "1" else "")
        species.append([n, int(s["generation_id"]), es, en if en != es else "", sp_names[n]["7"][1], [],
                        int(s["evolves_from_species_id"] or 0), tag])
        todo.append((n, "base", "", [f"official-artwork/{n}.png", f"home/{n}.png"], n))
    for f in table("pokemon_forms"):
        p = pokemon[int(f["pokemon_id"])]
        n, pid, ident = int(p["species_id"]), int(p["id"]), f["form_identifier"]
        default = p["is_default"] == "1"
        if (f["is_default"] == "1" and default) or not ident:
            continue
        if ident in SKIP_IDS or n in SKIP_SPECIES or ident.startswith("totem") or ident.endswith("-meteor"):
            continue
        if n == 869 and not ident.endswith("strawberry-sweet"):
            continue
        kind = classify(ident)
        gmax_of = {10226: " (Estilo Brusco)", 10227: " (Estilo Fluido)"}.get(pid, "")
        if default:
            srcs = [f"home/female/{n}.png"] if ident == "female" else [f"home/{n}-{ident}.png"]
        else:
            srcs = [f"official-artwork/{pid}.png", f"home/{pid}.png"]
        todo.append((n, kind, label(ident, form_names[int(f["id"])], kind, gmax_of), srcs, pid))

    def fetch(t):
        return next((d for d in (get(ART + s) for s in t[3]) if d), None)

    with cf.ThreadPoolExecutor(16) as ex:
        images = list(ex.map(fetch, todo))

    seen, cards = set(), []
    for t, data in zip(todo, images):
        if not data:
            print("sin dibujo:", t[0], t[1], t[2], t[3])
            continue
        key = (t[0], hashlib.sha1(data).digest())
        if key in seen:
            print("repetida:", t[0], t[2])
            continue
        seen.add(key)
        cards.append((t, data))

    cry_of, cries = build_cries(sorted({t[4] for t, _ in cards}))
    by_num = {s[0]: s for s in species}
    for i, ((n, kind, name, _, pid), _) in enumerate(cards):
        kinds = types[pid]
        if n in (493, 773) and name:  # Arceus y Silvally: el tipo es el de la forma
            kinds = [k for k, v in type_names.items() if name.endswith(" " + v)] or kinds
        by_num[n][5].append([i, kind, name, kinds, cry_of.get(pid, cry_of.get(n, -1))])

    (ROOT / "public/img").mkdir(exist_ok=True)
    for old in (ROOT / "public/img").glob("*.webp"):
        old.unlink()
    per = SIDE * SIDE
    with cf.ProcessPoolExecutor() as ex:
        list(ex.map(build_atlas, range(0, len(cards) // per + 1),
                    [[d for _, d in cards[k:k + per]] for k in range(0, len(cards), per)]))

    rows = ",\n".join(json.dumps(s, ensure_ascii=False, separators=(",", ":")) for s in species)
    (ROOT / "public/data" / "pokemon.js").write_text(
        "// Generado por scripts/build_data.py. No editar a mano.\n"
        "// [número, generación, nombre, nombre inglés si cambia, categoría,\n"
        "//  [[dibujo, clase, forma, tipos, grito], ...], evoluciona de, etiqueta]\n"
        "globalThis.POKEDEX = [\n" + rows + "\n];\n"
        "globalThis.TYPES = " + json.dumps(type_names, ensure_ascii=False) + ";\n"
        "// [archivo de audio, inicio, duración]\n"
        "globalThis.CRIES = " + json.dumps(cries, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(len(species), "especies,", len(cards), "dibujos",
          collections.Counter(t[1] for t, _ in cards))


if __name__ == "__main__":
    main()
