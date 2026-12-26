// Capturas de las pantallas nuevas de v9 a 390 px (para revisión visual). Uso:
//   BASE_URL=http://localhost:3400/PayCoach node e2e/capturas-v9.mjs
// Escribe PNG en $SCRATCH/flexivo/verif9 (por defecto /tmp/claude-0/s/693055069845/scratchpad/flexivo/verif9).
// Un solo contexto: primero el coach bloquea días y deja el comprobante SINPE; después se captura cada pantalla.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("/opt/node-tools/node_modules/playwright");

const BASE = (process.env.BASE_URL ?? "http://localhost:3400/PayCoach").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const SCRATCH = process.env.SCRATCH ?? "/tmp/claude-0/s/693055069845/scratchpad";
const OUT = `${SCRATCH}/flexivo/verif9`;
mkdirSync(OUT, { recursive: true });

const W390 = { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } };
const VALERIA = "client_valeria";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
/** PNG de muestra (gradiente turquesa): comprobante de prueba, nunca uno real. */
function makeSamplePng(w = 600, h = 900) {
  const row = w * 3 + 1;
  const raw = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * row + 1 + x * 3;
      raw[o] = 28 + Math.floor((x * 60) / w);
      raw[o + 1] = 201 - Math.floor((y * 60) / h);
      raw[o + 2] = 198;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const addISO = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const crToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const today = crToday();
let VAL_DAY = addISO(today, 1);
while (![1, 4].includes(new Date(`${VAL_DAY}T12:00:00Z`).getUTCDay())) VAL_DAY = addISO(VAL_DAY, 1);
const VAL_DAY2 = addISO(VAL_DAY, 1);

const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ ...W390, acceptDownloads: true });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ORIGIN });
const page = await ctx.newPage();
const goto = (path) => page.goto(`${BASE}${path}`, { waitUntil: "load" });
const shot = async (name, opts = {}) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.full ?? false });
  console.log(`OK ${OUT}/${name}.png`);
};

// 1. Coach bloquea dos días con motivo y captura la hoja abierta
await goto("/t/agenda/");
await page.getByRole("button", { name: "Bloquear días", exact: true }).click();
const dlg = page.getByRole("dialog", { name: "Bloquear días" });
await dlg.getByLabel("Desde").fill(VAL_DAY);
await dlg.getByLabel("Hasta").fill(VAL_DAY2);
await dlg.getByLabel("Motivo (opcional)").fill("Vacaciones");
await shot("01-hoja-bloquear-dias-con-aviso");
await dlg.getByRole("button", { name: "Bloquear días", exact: true }).click();
await dlg.waitFor({ state: "hidden" });

// 2. Agenda con la semana de los días bloqueados
await goto("/t/agenda/");
for (let i = 0; i < 4; i++) {
  if ((await page.locator('button[aria-label*="Bloqueado: Vacaciones"]').count()) >= 2) break;
  await page.getByRole("button", { name: "Semana siguiente" }).click();
}
await shot("02-agenda-dias-bloqueados");

// 3. Ajustes > Días bloqueados
await goto("/t/ajustes/bloqueos/");
await shot("03-ajustes-dias-bloqueados", { full: true });

// 4. Rutinas del coach y detalle de Valeria (rutina expandida y medidas)
await goto("/t/rutinas/");
await shot("04-rutinas-coach", { full: true });
await goto(`/t/cliente/?id=${VALERIA}`);
await page.getByRole("button", { name: /Tren superior A/ }).first().click();
await shot("05-detalle-cliente-rutina", { full: false });
await page.getByRole("button", { name: "Registrar medición", exact: true }).scrollIntoViewIfNeeded();
await shot("06-detalle-cliente-medidas", { full: false });

// 5. Cliente: Agendar con el día bloqueado
await goto("/c/agendar/");
await page.getByRole("radiogroup", { name: "Día" }).waitFor();
await shot("07-cliente-agendar-dia-bloqueado");

// 6. Cliente: SINPE con número, copiar y comprobante enviado
await goto("/c/paquete/");
await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
await page.getByRole("button", { name: "Copiar número", exact: true }).waitFor();
await shot("08-cliente-sinpe-numero", { full: true });
await page.locator('input[type="file"][aria-label="Foto del comprobante"]').setInputFiles({ name: "comprobante-prueba.png", mimeType: "image/png", buffer: makeSamplePng() });
await page.getByAltText("Vista previa del comprobante").waitFor();
await shot("09-cliente-sinpe-vista-previa", { full: true });
await page.getByRole("button", { name: "Enviar comprobante", exact: true }).click();
await page.getByText("esperando que Andrés lo confirme").waitFor();
await shot("10-cliente-sinpe-esperando", { full: true });

// 7. Coach: Panel con la miniatura y visor abierto
await goto("/t/");
await page.getByRole("button", { name: "Ver comprobante de Valeria Mora" }).scrollIntoViewIfNeeded();
await shot("11-coach-panel-sinpe-miniatura");
await page.getByRole("button", { name: "Ver comprobante de Valeria Mora" }).click();
await page.getByRole("dialog", { name: "Comprobante de Valeria Mora" }).waitFor();
await shot("12-coach-visor-comprobante");
await page.getByRole("dialog", { name: "Comprobante de Valeria Mora" }).getByRole("button", { name: "Cerrar" }).click();

// 8. Cliente: Inicio (botón +) y rutinas con la rutina de Valeria
await goto("/c/");
await shot("13-cliente-inicio-boton-mas");
await goto("/c/rutinas/");
await shot("14-cliente-rutinas", { full: true });
await goto("/c/medidas/");
await shot("15-cliente-medidas", { full: true });

await browser.close();
console.log("LISTO");
