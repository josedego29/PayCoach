// Capturas de las pantallas v8 a 390 px (para revisión visual). Uso:
//   BASE_URL=http://localhost:3400/PayCoach node e2e/capturas-v8.mjs
// Escribe PNG en $SCRATCH/flexivo/verif8/ (por defecto /tmp/claude-0/s/693055069845/scratchpad/flexivo/verif8).
// Un solo contexto para todas las capturas: el logo del coach se sube al inicio y así se ve en cobros,
// progreso y medidas.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("/opt/node-tools/node_modules/playwright");

const BASE = (process.env.BASE_URL ?? "http://localhost:3400/PayCoach").replace(/\/$/, "");
const SCRATCH = process.env.SCRATCH ?? "/tmp/claude-0/s/693055069845/scratchpad";
const OUT = `${SCRATCH}/flexivo/verif8`;
const LOGO = `${SCRATCH}/flexivo/e2e-v8/logo-captura.png`;
mkdirSync(OUT, { recursive: true });
mkdirSync(`${SCRATCH}/flexivo/e2e-v8`, { recursive: true });

const W390 = { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } };
const VALERIA = "client_valeria";

const SCREENS = [
  ["01-portada", "/"],
  ["02-panel", "/t/"],
  ["03-agenda", "/t/agenda/"],
  ["04-cobros", "/t/cobros/"],
  ["05-cobros-diciembre", "/t/cobros/?mes=2026-12"],
  ["06-ajustes", "/t/ajustes/"],
  ["07-membresia", "/t/ajustes/membresia/"],
  ["08-paquetes", "/t/ajustes/paquetes/"],
  ["09-personalizacion", "/t/ajustes/personalizacion/"],
  ["10-progreso", `/t/progreso/?cliente=${VALERIA}`],
  ["11-cliente-detalle", `/t/cliente/?id=${VALERIA}`],
  ["12-rutinas-coach", "/t/rutinas/"],
  ["13-clientes", "/t/clientes/"],
  ["14-cliente-inicio", "/c/"],
  ["15-cliente-rutinas", "/c/rutinas/"],
  ["16-cliente-medidas", "/c/medidas/"],
  ["17-cliente-paquete", "/c/paquete/"],
  ["18-cliente-agendar", "/c/agendar/"],
  ["19-cliente-ajustes", "/c/ajustes/"],
];

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ ...W390, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error" && !/favicon/i.test(m.text())) errors.push(`console: ${m.text()}`);
});

try {
  // Logo de prueba (canvas 300×300) subido desde Personalización.
  await page.goto(`${BASE}/t/ajustes/personalizacion/`, { waitUntil: "load" });
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 300;
    const x = c.getContext("2d");
    x.fillStyle = "#07151C";
    x.fillRect(0, 0, 300, 300);
    x.fillStyle = "#1CC9C6";
    x.beginPath();
    x.arc(150, 150, 110, 0, Math.PI * 2);
    x.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  writeFileSync(LOGO, Buffer.from(b64, "base64"));
  await page.locator('input[type="file"]').first().setInputFiles(LOGO);
  await page.getByText("Logo guardado").first().waitFor();
  await page.waitForTimeout(400);

  for (const [name, path] of SCREENS) {
    await page.goto(`${BASE}${path}`, { waitUntil: "load" });
    await page.waitForTimeout(900);
    const file = `${OUT}/${name}.png`;
    await page.screenshot({ path: file, fullPage: true });
    console.log(`CAPTURA ${file}`);
  }
} catch (e) {
  console.log(`ERROR ${String(e?.message ?? e).split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  for (const e of errors) console.log(`CONSOLA ${e}`);
  await browser.close();
}
