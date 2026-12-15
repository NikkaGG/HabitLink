// Run after the Playwright visual test with all four local references available.
import { readFileSync } from "node:fs";
import sharp from "sharp";

const dir = "artifacts/visual/";
const names = ["Общие привычки", "Сетка привычек", "Приглашение", "Лента активности"];
const base = (n, poster) => `${dir}large-refined-${poster && (n === 1 || n === 4) ? "poster-" : ""}${n}`;
const score = (n, poster) =>
  `${JSON.parse(readFileSync(`${base(n, poster)}.json`, "utf8"))
    .match.toFixed(2)
    .replace(".", ",")}%`;

function label(text, left, top, width, size = 17, color = "#c2c2c6", bold = false) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40"><text x="0" y="29" font-family="Segoe UI, Arial, sans-serif" font-weight="${bold ? "bold" : "normal"}" font-size="${size}" fill="${color}">${text}</text></svg>`;
  return { input: Buffer.from(svg), left, top };
}
function canvas(width, height) {
  return sharp({ create: { width, height, channels: 3, background: "#222225" } });
}
for (const poster of [true, false]) {
  const layers = [];
  for (const [index, name] of names.entries()) {
    const n = index + 1,
      x = 24 + 688 * (index % 2),
      y = 14 + 660 * Math.floor(index / 2);
    const art = poster && (n === 1 || n === 4);
    layers.push(
      label(`${n}   ${name}`, x, y, 520, 23, "#fafafa", true),
      label(score(n, poster), x + 573, y, 92, 22, "#ade6df", true),
      label("Образец", x, y + 32, 320),
      label(art ? "Приложение с оформлением" : "Приложение", x + 332, y + 32, 332),
      { input: `${base(n, poster)}-pair.png`, left: x, top: y + 75 },
    );
  }
  await canvas(1400, 1338)
    .composite(layers)
    .png()
    .toFile(`${dir + (poster ? "comparison" : "app-comparison")}.png`);
}
const inputs = [];
for (const [i, title] of [
  "Образец",
  `С эмблемой   ${score(4, true)}`,
  `Без эмблемы   ${score(4, false)}`,
].entries()) {
  const left = 16 + i * 344;
  const input = await sharp(`${base(4, i === 1)}-pair.png`)
    .extract({ left: i === 0 ? 0 : 332, top: 0, width: 332, height: 566 })
    .png()
    .toBuffer();
  inputs.push(label(title, left, 9, 332, 19, "#efeff2", true), { input, left, top: 56 });
}
await canvas(1052, 638).composite(inputs).png().toFile(`${dir}activity-comparison.png`);
