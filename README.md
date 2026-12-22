# Pokster

Juego de navegador al estilo de Hitster, pero con Pokémon: coloca cada carta en tu línea según su número de Pokédex. Gana quien reúne antes 10 cartas.

## Jugar

Abre `index.html`, o sirve la carpeta con `python3 -m http.server` y entra en `http://localhost:8000`. Es una web estática, sin compilación ni claves: vale cualquier alojamiento de archivos (GitHub Pages, Cloudflare Pages…).

## Reglas

- Empiezas con 1 carta y 2 Poké Balls (máximo 5).
- Aparece un Pokémon misterioso y eliges su hueco. Las formas usan el número de su especie.
- **Poké Balls:** 1 cambia el Pokémon, 1 intenta robar la carta de otro jugador, 3 dan una carta ya colocada.
- **Mini retos:** el nombre da 1 Poké Ball; región, tipo y fase evolutiva dan 1 punto, y 3 puntos hacen otra Poké Ball.
- En solitario pierdes al llegar al límite de fallos.

Antes de cada partida se eligen jugadores (1 a 6), generaciones, formas, pista (imagen, silueta, grito o mezcla), sonido, retos, cartas para ganar y fallos.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `rules.js` | Reglas, sin interfaz |
| `game.js`, `sound.js`, `style.css` | Pantallas, sonido y estilo |
| `data/`, `img/`, `audio/` | Generados por `scripts/build_data.py` (Python, Pillow y ffmpeg) |
| `tests/` | `node --test` |

## Créditos

Datos, dibujos y gritos de [PokeAPI](https://pokeapi.co). Proyecto de fans sin ánimo de lucro, sin relación con Nintendo, Game Freak, The Pokémon Company ni Hitster. Pokémon y sus imágenes y sonidos son de sus propietarios.
