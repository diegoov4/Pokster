// Genera los iconos de la web (altavoz con forma de Poké Ball). Uso: node scripts/build_icons.js (requiere Playwright)
const { chromium } = require("playwright"), fs = require("node:fs"), path = require("node:path");
const out = path.join(__dirname, "../public/icons");

const defs = `<defs><linearGradient id="m" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="#8d8aa5"/><stop offset="1" stop-color="#e6e3f2"/></linearGradient>
<radialGradient id="u" cx=".5" cy="1" r="1"><stop stop-color="#a3123f"/><stop offset="1" stop-color="#ff3b5f"/></radialGradient>
<radialGradient id="d" cx=".5" cy="0" r="1"><stop stop-color="#a09db6"/><stop offset="1" stop-color="#fff"/></radialGradient>
<linearGradient id="b" x2="1" y2="1"><stop stop-color="#8f1fa3"/><stop offset=".45" stop-color="#2a1080"/><stop offset="1" stop-color="#0a4b86"/></linearGradient></defs>`;
const speaker = `<circle r="142" fill="url(#m)"/><circle r="118" fill="#0c0920"/>
${[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => `<circle cx="${x * 92}" cy="${y * 92}" r="8" fill="#2c2942"/>`).join("")}
<path fill="url(#u)" d="M-107-12A108 108 0 0 1 107-12Z"/><path fill="url(#d)" d="M-107 12A108 108 0 0 0 107 12Z"/>
<g fill="none" stroke="#0c0920" stroke-opacity=".22" stroke-width="4"><circle r="88"/><circle r="68"/></g>
<circle r="48" fill="#0c0920"/><circle r="33" fill="url(#m)"/><circle r="20" fill="#17142c"/><circle cx="-7" cy="-8" r="6" fill="#fff" opacity=".75"/>`;
const glow = `<circle r="149" fill="none" stroke="#ff56b8" stroke-width="7"/>`;
const svg = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 320 320">${defs}${body}</svg>`;
const round = svg(glow + speaker); // pestaña del navegador: fondo transparente
const app = k => svg(`<path fill="url(#b)" d="M-160-160H160V160H-160Z"/><g transform="scale(${k})">${glow}${speaker}</g>`); // el sistema recorta las esquinas

(async () => {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "favicon.svg"), round);
  const browser = await chromium.launch(), page = await browser.newPage();
  for (const [name, size, art] of [["favicon-32", 32, round], ["apple-touch-icon", 180, app(.88)], ["icon-192", 192, app(.88)], ["icon-512", 512, app(.88)], ["maskable-512", 512, app(.72)]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${art}`);
    await page.screenshot({ path: path.join(out, name + ".png"), omitBackground: true });
  }
  await browser.close();
})();
