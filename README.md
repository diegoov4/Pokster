# Pokster

Juego de navegador al estilo de Hitster, pero con Pokémon: coloca cada carta en tu línea según su número de Pokédex. Gana quien reúne antes 10 cartas.

## Jugar

- **Cada uno con su móvil:** alguien crea la partida y comparte el código de 4 letras, el enlace o el QR. De 2 a 8 personas.
- **Un jugador:** contra 1 a 3 rivales de la máquina, en tres niveles, o tú solo a por tu récord.
- **Un móvil para todos:** de 2 a 6 personas, pasándoos el dispositivo.

Los dos últimos también funcionan abriendo `public/index.html`.

## Desarrollo

```sh
npm install
npm run dev      # web y salas en http://localhost:8787
npm test         # reglas
npm run deploy   # publica en Cloudflare Workers
```

La web es estática. Cada sala es un Durable Object que aplica las reglas, guarda la partida y avisa a todos por WebSocket. Las salas se borran tras 24 horas sin actividad. No hace falta D1 ni R2.

La versión publicada está en https://pokster.diego-ov4.workers.dev. Se subió con `python3 scripts/deploy_kv.py`, que guarda los archivos de la web en KV y usa `wrangler.kv.jsonc`: sirve cuando el entorno no permite subir assets. Con `--solo-codigo` no repite dibujos ni gritos.

## Modos

- **Competitivo:** cada uno su línea, con robos. Gana quien reúne antes las cartas.
- **Cooperativo:** una sola línea, 3 Poké Balls iniciales y fallos compartidos. Decide una persona por turno, y las demás sugieren hueco y resuelven los mini retos.

## Reglas

- Empiezas con 1 carta y 2 Poké Balls (máximo 5).
- Aparece un Pokémon misterioso y eliges su hueco. Las formas usan el número de su especie.
- **Poké Balls:** 1 cambia el Pokémon, 1 intenta robar la carta de otro jugador, 3 dan una carta ya colocada.
- **Mini retos:** el nombre da 1 Poké Ball; región, tipo y fase evolutiva dan 1 punto, y 3 puntos hacen otra Poké Ball. El nombre vale escrito de oído o con erratas; en el tipo hay que acertar los dos si tiene dos.
- En solitario pierdes al llegar al límite de fallos.

Con varios móviles, los demás tienen 25 segundos para robar o pasar. Se puede entrar con la partida empezada y volver tras una desconexión.

Antes de cada partida se eligen generaciones, formas, pista (imagen, silueta, grito o mezcla), sonido, retos, cartas para ganar y fallos.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `public/rules.js` | Reglas, compartidas por la web y el servidor |
| `worker/index.js` | Salas online |
| `public/net.js` | Conexión y reconexión con la sala |
| `public/game.js`, `sound.js`, `style.css` | Pantallas, sonido y estilo |
| `public/data/`, `img/`, `audio/` | Generados por `scripts/build_data.py` (Python, Pillow y ffmpeg) |
| `tests/` | `node --test` |

## Créditos

Datos, dibujos y gritos de [PokeAPI](https://pokeapi.co). Proyecto de fans sin ánimo de lucro, sin relación con Nintendo, Game Freak, The Pokémon Company ni Hitster. Pokémon y sus imágenes y sonidos son de sus propietarios.
