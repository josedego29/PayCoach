// E2E de Flexivo (v6 + v7 + v8 + v9 + v10 + v11): recorre los flujos de las secciones "v6 — Flexivo", "v7 — cambios pedidos por Bryan",
// "v8 — reunión de Diego con Bryan" y "v9 — ronda corta de Diego" de docs/DEMO_SPEC.md contra el sitio estático.
// Uso: BASE_URL=http://localhost:3400/PayCoach node e2e/smoke.mjs
// Cada caso usa un contexto nuevo (localStorage limpio) y imprime PASS/FAIL. Exit 1 si algo falla.
// La hora del panel se congela con el modo Demo (píldora "Demo" → Hora → Congelar → 07:30) para que la
// prueba no dependa de la hora real. Los hosts de YouTube nunca salen a red: se responde vacío y se registran.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("/opt/node-tools/node_modules/playwright");

const BASE = (process.env.BASE_URL ?? "http://localhost:3400/PayCoach").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const BASE_PATH_NAME = new URL(BASE).pathname.replace(/\/$/, "");
const SCRATCH = process.env.SCRATCH ?? "/tmp/claude-0/s/693055069845/scratchpad";
const WORK = `${SCRATCH}/flexivo/e2e-v8`;
mkdirSync(WORK, { recursive: true });
const IPHONE = devices["iPhone 13"];
const PIXEL = devices["Pixel 7"];
const W390 = { ...IPHONE, viewport: { width: 390, height: 844 } };
const W360 = { ...IPHONE, viewport: { width: 360, height: 780 } };

const results = [];
const allErrors = []; // strings
const notes = [];

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (e) {
    const msg = String(e?.message ?? e).split("\n")[0];
    results.push({ name, ok: false, msg });
    console.log(`FAIL ${name}: ${msg}`);
  }
}

function instrument(page, label, errs) {
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errs.push(`[${label}] pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errs.push(`[${label}] console.error: ${m.text()} @ ${m.location().url || "?"}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) errs.push(`[${label}] HTTP ${r.status()} ${r.url()}`);
  });
}

/** Hosts de YouTube: nunca se llega a red real; se responde vacío y se registra cada request. */
const YT_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|ytimg\.com|googlevideo\.com|ggpht\.com)$/i;
const ytRequests = []; // {label, host, type}
async function routeYouTube(ctx, label) {
  ctx.on("request", (r) => {
    const host = new URL(r.url()).hostname;
    if (YT_HOST.test(host)) ytRequests.push({ label, host, type: r.resourceType() });
  });
  await ctx.route((url) => YT_HOST.test(url.hostname), (route) => route.fulfill({ status: 200, contentType: "text/html", body: "" }));
}
const ytCount = (label) => ytRequests.filter((r) => r.label === label).length;

/** Caso de un solo paso con contexto nuevo. */
async function caseRun(browser, name, device, label, fn) {
  const ctx = await browser.newContext({ ...device, acceptDownloads: true });
  await routeYouTube(ctx, label);
  const errs = [];
  ctx.on("page", (p) => instrument(p, label, errs));
  const page = await ctx.newPage();
  try {
    await check(name, () => fn(page, ctx, errs));
  } finally {
    allErrors.push(...errs);
    await ctx.close();
  }
}

/** Varios pasos en un mismo contexto (estado compartido); cada paso es un check aparte. */
async function caseSteps(browser, device, label, steps, opts = {}) {
  const ctx = await browser.newContext({ ...device, acceptDownloads: true, ...(opts.ctx ?? {}) });
  if (opts.permissions) await ctx.grantPermissions(opts.permissions, { origin: ORIGIN });
  await routeYouTube(ctx, label);
  const errs = [];
  ctx.on("page", (p) => instrument(p, label, errs));
  const page = await ctx.newPage();
  try {
    for (const [name, fn] of steps) await check(name, () => fn(page, ctx, errs));
  } finally {
    allErrors.push(...errs);
    await ctx.close();
  }
}

const goto = (page, path) => page.goto(`${BASE}${path}`, { waitUntil: "load" });
/** Enlaces del sitio: pueden venir con o sin el prefijo /PayCoach. */
const absUrl = (href) => (href.startsWith(`${BASE_PATH_NAME}/`) ? new URL(href, ORIGIN) : new URL(`${BASE_PATH_NAME}${href}`, ORIGIN));

const demoDialog = (page) => page.getByRole("dialog");
const demoBtn = (page) => page.getByRole("button", { name: "Demo", exact: true });

async function closeDemo(page) {
  await demoDialog(page).getByRole("button", { name: "Cerrar", exact: true }).click();
  await demoDialog(page).waitFor({ state: "hidden" });
}

/** Abre la hoja Demo, fija la hora en `hhmm` con "Congelar" y cierra. */
async function freezeAt(page, hhmm) {
  await demoBtn(page).click();
  await demoDialog(page).getByRole("button", { name: "Congelar", exact: true }).click();
  const sel = demoDialog(page).locator("select");
  await sel.waitFor();
  await sel.selectOption(hhmm);
  await closeDemo(page);
}

async function openDemoSheet(page) {
  await demoBtn(page).click();
  await demoDialog(page).getByRole("button", { name: "Cerrar", exact: true }).waitFor();
}

async function openPanel(page) {
  await goto(page, "/t/");
  await page.getByText("Cobrado en").first().waitFor();
}

/** v11: elige el límite para reagendar en Ajustes del coach ("Sin límite", "12 horas", …). */
async function setCutoff(page, label) {
  await goto(page, "/t/ajustes/");
  await page.getByRole("button", { name: /Límite para reagendar/ }).click();
  await page.getByRole("group", { name: "Límite para reagendar" }).getByRole("button", { name: label, exact: true }).click();
  await page.getByText("Límite actualizado").first().waitFor();
}

/** v8: "+1 día", "+7 días" o "+30 días" desde la hoja Demo. */
async function advanceDays(page, label) {
  await openDemoSheet(page);
  await demoDialog(page).getByRole("button", { name: label, exact: true }).click();
  await closeDemo(page);
}

/** Días de prueba que muestra el Panel ("Prueba gratis · quedan N días"). */
async function trialDays(page) {
  await goto(page, "/t/");
  await page.getByText("Cobrado en").first().waitFor();
  const t = await page.locator("body").innerText();
  const m = t.match(/Prueba gratis · quedan (\d+) días?/);
  return m ? Number(m[1]) : null;
}

/** Ids estables de la semilla: Valeria es el cliente de la demo. */
const VALERIA = "client_valeria";

/** v8: texto de la semilla que no debe aparecer en ninguna pantalla (límites de Free/PRO y etiquetas). */
const TIER_RE = /Disponible en Pro|Free|\bPRO\b|\bPro\b|Probalo gratis|Ver Flexivo PRO/;

/** Voseo: con lookarounds Unicode, porque \b no reconoce "ú" como letra en JavaScript. */
const VOSEO_RE = /(?<![\p{L}])(tú|tienes|puedes|quieres|usted|ustedes|vosotros|queréis|tenéis|podéis|agenda tu|paga tu|elige|mira)(?![\p{L}])/giu;

/** v9: fecha de hoy en Costa Rica (la app usa esa zona para "hoy"), AAAA-MM-DD. */
const crToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/** Suma días a una fecha AAAA-MM-DD. */
const addISO = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Primer día después de hoy con sesión de Valeria (lunes o jueves), igual que la semilla. */
function nextValeriaDay(today) {
  let d = addISO(today, 1);
  while (![1, 4].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) || d === `${Number(today.slice(0, 4)) + 1}-01-01`) d = addISO(d, 1);
  return d;
}

/** v9: PNG de muestra (gradiente turquesa, sin texto): comprobante de prueba, nunca uno real. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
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
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
const SAMPLE_RECEIPT = { name: "comprobante-prueba.png", mimeType: "image/png", buffer: makeSamplePng() };

/** Número que muestra el temporizador de descanso ("Quedan 90 segundos"). */
async function timerSeconds(page) {
  const t = await page.getByRole("timer").getAttribute("aria-label");
  return Number(t.match(/\d+/)[0]);
}

/** Lista de la sección "SINPE por confirmar" (el contenedor que sigue al encabezado h2). */
const sinpeList = (page) => page.locator('xpath=//h2[normalize-space()="SINPE por confirmar"]/ancestor::div[1]/following-sibling::div[1]');
/** Fila de SINPE por confirmar de un cliente: el contenedor más interno con su nombre y el botón Confirmar. */
const sinpeRow = (page, name) =>
  sinpeList(page).locator(`xpath=.//div[.//p[normalize-space()="${name}"]][.//button[normalize-space()="Confirmar"]]`).last();

async function chipCounts(page) {
  const out = {};
  for (const k of ["Todos", "Al día", "Pendiente", "Vencido"]) {
    const t = await page.getByRole("button", { name: new RegExp(`^${k} \\d+$`) }).innerText();
    out[k] = Number(t.match(/\d+$/)[0]);
  }
  return out;
}

const clientLinks = (page) => page.locator('a[href*="/t/cliente/?id="]');

/** Medidas de táctil (botones y enlaces visibles con alto < 44 px). */
function measureTargets() {
  const out = [];
  for (const el of document.querySelectorAll("button, a")) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) continue; // sr-only u oculto
    if (r.height < 44) {
      out.push({
        tag: el.tagName,
        text: (el.getAttribute("aria-label") || el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60),
        h: Math.round(r.height * 10) / 10,
      });
    }
  }
  return out;
}

/** Rutas de la app (coach y cliente) para los barridos de texto, desbordes y táctiles. */
const ALL_ROUTES = [
  "/", "/t/", "/t/agenda/", "/t/cobros/", "/t/clientes/", "/t/clientes/nuevo/", `/t/cliente/?id=${VALERIA}`,
  `/t/progreso/?cliente=${VALERIA}`, "/t/rutinas/", `/t/rutina/?cliente=${VALERIA}`, "/t/biblioteca/", "/t/notificaciones/",
  "/t/favoritas/", "/t/ajustes/", "/t/ajustes/membresia/", "/t/ajustes/paquetes/", "/t/ajustes/mensajes/",
  "/t/ajustes/personalizacion/", "/t/reporte/", "/c/", "/c/rutinas/", "/c/medidas/", "/c/ajustes/", "/c/agendar/", "/c/paquete/",
  // v9: días bloqueados, rutinas favoritas y detalle con medidas
  "/t/ajustes/bloqueos/", "/t/ajustes/horarios-fijos/", "/t/favoritas/", `/t/favoritas/?cliente=${VALERIA}`,
];

/**
 * Contraste de todo el texto visible de la página contra su fondo efectivo (sube por los ancestros
 * componiendo fondos semitransparentes sobre blanco). Aproximación: ignora imágenes y gradientes de fondo.
 * Devuelve los textos con menos de 4.5:1 (solo texto < 24 px), sin los deshabilitados.
 */
function contrastAudit() {
  const parse = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || "");
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const lum = (c) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => {
    const x = lum(a);
    const y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const bgOf = (el) => {
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n);
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (const n of chain) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) bg = over(c, bg);
    }
    return bg;
  };
  const out = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const txt = node.nodeValue.replace(/\s+/g, " ").trim();
    if (!txt) continue;
    const el = node.parentElement;
    if (!el || el.closest("script,style,noscript,[aria-hidden='true'],.sr-only,:disabled,[aria-disabled='true']")) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const isSvg = el instanceof SVGElement;
    const colorStr = isSvg ? cs.fill : cs.color;
    if (isSvg && (cs.fill === "none" || !parse(cs.fill))) continue;
    let fg = parse(colorStr);
    if (!fg) continue;
    let op = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) op *= parseFloat(getComputedStyle(n).opacity || "1");
    fg = { ...fg, a: fg.a * op };
    const bg = bgOf(el);
    const color = over(fg, bg);
    const px = parseFloat(cs.fontSize);
    const rt = ratio(color, bg);
    if (px >= 24 || rt >= 4.5) continue;
    const key = `${txt.slice(0, 50)}|${colorStr}|${getComputedStyle(el).backgroundColor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const hex = (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
    out.push({ text: txt.slice(0, 50), px: Math.round(px * 10) / 10, ratio: Math.round(rt * 100) / 100, fg: hex(color), bg: hex(bg), tag: el.tagName.toLowerCase() });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
const browser = await chromium.launch({ headless: true });

try {
  // a. Portada
  await caseSteps(browser, IPHONE, "a", [
    ["a1. portada: logo, 'Soy coach' y 'Soy cliente'", async (page) => {
      await goto(page, "/");
      await page.getByRole("img", { name: "Flexivo" }).first().waitFor();
      await page.getByRole("link", { name: /Soy coach/ }).waitFor();
      await page.getByRole("link", { name: /Soy cliente/ }).waitFor();
    }],
    ["a2. 'Soy coach' lleva a /t/ tras la animación de 650 ms", async (page) => {
      await goto(page, "/");
      await page.getByRole("link", { name: /Soy coach/ }).click();
      await page.waitForTimeout(900);
      await page.waitForURL(/\/t\/$/);
      await page.getByText("Cobrado en").first().waitFor();
    }],
    ["a3. 'Soy cliente' lleva a /c/", async (page) => {
      await goto(page, "/");
      await page.getByRole("link", { name: /Soy cliente/ }).click();
      await page.waitForURL(/\/c\/$/, { timeout: 5000 });
      await page.getByText("Hola, Valeria").first().waitFor();
    }],
  ]);
  await caseRun(browser, "a4. reducedMotion 'reduce': 'Soy coach' navega igual", { ...IPHONE, reducedMotion: "reduce" }, "a-rm", async (page) => {
    await goto(page, "/");
    await page.getByRole("link", { name: /Soy coach/ }).click();
    await page.waitForURL(/\/t\/$/, { timeout: 3000 });
    await page.getByText("Cobrado en").first().waitFor();
  });
  await caseRun(browser, "a5. Pixel 7: 'Soy coach' lleva a /t/", PIXEL, "a-pixel", async (page) => {
    await goto(page, "/");
    await page.getByRole("link", { name: /Soy coach/ }).click();
    await page.waitForTimeout(900);
    await page.waitForURL(/\/t\/$/);
    await page.getByText("Cobrado en").first().waitFor();
  });

  // v8-P. Portada: logo, slogan, tarjetas con los textos de la spec y fondo blanco
  await caseSteps(browser, IPHONE, "v8p", [
    ["v8-p1. portada: logo (v10: centrado, ya no en la esquina), slogan 'Entrená, gestioná y crecé' y 'MOVE. MANAGE. EVOLVE.'", async (page) => {
      await goto(page, "/");
      const logo = await page.getByRole("img", { name: "Flexivo" }).first().boundingBox();
      assert(logo && logo.x > 40 && logo.y > 80, `logo en x=${logo?.x}, y=${logo?.y}`);
      await page.getByRole("heading", { name: "Entrená, gestioná y crecé" }).waitFor();
      const t = await page.locator("body").innerText();
      assert(/MOVE\.\s*MANAGE\.\s*EVOLVE/.test(t), "falta 'MOVE. MANAGE. EVOLVE.'");
    }],
    ["v8-p2. tarjetas 'Soy coach' y 'Soy cliente' con los textos de la spec; llevan a /t/ y /c/", async (page) => {
      await goto(page, "/");
      const t = await page.locator("body").innerText();
      assert(t.includes("Gestioná tus clientes, tu agenda y tus rutinas en un solo lugar."), "falta el texto de Soy coach");
      assert(t.includes("Tu vida fitness en un solo lugar: tu rutina, tus sesiones y tus pagos."), "falta el texto de Soy cliente");
      const coach = await page.getByRole("link", { name: /Soy coach/ }).getAttribute("href");
      const cliente = await page.getByRole("link", { name: /Soy cliente/ }).getAttribute("href");
      assert(absUrl(coach).pathname.endsWith("/t/"), `Soy coach → ${coach}`);
      assert(absUrl(cliente).pathname.endsWith("/c/"), `Soy cliente → ${cliente}`);
    }],
    ["v8-p3. fondo del body blanco: color computado rgb(255, 255, 255)", async (page) => {
      await goto(page, "/");
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      assert(bg === "rgb(255, 255, 255)", `body = ${bg}`);
    }],
  ]);

  // b. Panel (hora congelada a 07:30: Valeria ya terminó su sesión de 6:00 y la pregunta de asistencia aparece)
  {
    let before = "";
    await caseSteps(browser, IPHONE, "b", [
      ["b0. Demo → Congelar a 07:30 (hora fija para la prueba)", async (page) => {
        await openPanel(page);
        await freezeAt(page, "07:30");
        await goto(page, "/t/");
        await page.getByText("Cobrado en").first().waitFor();
      }],
      ["b1. 'Hola, Andrés' y 'Cobrado en …' con ₡ y punto de miles", async (page) => {
        await page.getByRole("heading", { name: "Hola, Andrés" }).waitFor();
        const sec = page.locator("a", { hasText: "Cobrado en" }).first();
        const txt = await sec.innerText();
        notes.push(`b1 cifra: ${txt.replace(/\n/g, " | ")}`);
        assert(/₡\d{1,3}(\.\d{3})+/.test(txt), `cifra sin formato ₡ y miles: ${txt.replace(/\n/g, " | ")}`);
      }],
      ["b2. agenda de hoy: 4 sesiones (Valeria, Daniel, Mariana, Esteban)", async (page) => {
        const rows = page.locator("ol > li:not([data-fixed])");
        assert((await rows.count()) === 4, `agenda tiene ${await rows.count()} filas`);
        const txt = await rows.allInnerTexts();
        for (const n of ["Valeria", "Daniel", "Mariana", "Esteban"]) assert(txt.some((t) => t.includes(n)), `falta ${n} en la agenda`);
      }],
      ["b3. Clientes: Valeria muestra '5 de 8' antes de marcar", async (page) => {
        await goto(page, "/t/clientes/");
        const row = page.locator('a[href*="/t/cliente/?id="]', { hasText: "Valeria" }).first();
        await row.waitFor();
        before = await row.innerText();
        assert(before.includes("5 de 8"), `Valeria antes: ${before.replace(/\n/g, " | ")}`);
      }],
      ["b4. 'Asistió' en Valeria → se compacta en una línea que dice 'Asistió' (v8)", async (page) => {
        await goto(page, "/t/");
        const row = page.locator("ol > li:not([data-fixed])", { hasText: "Valeria" });
        await row.getByRole("button", { name: /^Asistió$/ }).click();
        await row.getByRole("button", { name: /Asistió\. Tocá para ver más/ }).waitFor();
        const h = (await row.boundingBox())?.height ?? 999;
        assert(h <= 56, `la fila de Valeria no se compactó (alto ${h} px)`);
      }],
      ["b5. Clientes y Detalle de Valeria pasan de 5 a 6 de 8", async (page) => {
        await goto(page, "/t/clientes/");
        const row = page.locator('a[href*="/t/cliente/?id="]', { hasText: "Valeria" }).first();
        await row.waitFor();
        const t = await row.innerText();
        assert(t.includes("6 de 8"), `Clientes ahora: ${t.replace(/\n/g, " | ")}`);
        await row.click();
        await page.getByText("6 de 8 sesiones").waitFor();
      }],
      ["b6. tocar la fila compactada la expande; 'Tocá para corregir' + 'Deshacer marca' vuelve a 5 de 8", async (page) => {
        await goto(page, "/t/");
        const row = page.locator("ol > li:not([data-fixed])", { hasText: "Valeria" });
        await row.getByRole("button", { name: /Tocá para ver más/ }).click();
        await row.getByRole("button", { name: /Tocá para corregir/ }).click();
        await row.getByRole("button", { name: "Deshacer marca" }).click();
        await row.getByRole("button", { name: /^Asistió$/ }).waitFor();
        await goto(page, "/t/clientes/");
        const t = await page.locator('a[href*="/t/cliente/?id="]', { hasText: "Valeria" }).first().innerText();
        assert(t.includes("5 de 8"), `tras deshacer: ${t.replace(/\n/g, " | ")}`);
      }],
    ]);
  }

  // c. Mensajes ("Otro mensaje" abre la hoja con las opciones; elegir una cambia el texto)
  await caseSteps(browser, IPHONE, "c", [
    ["c1. 'Otro mensaje' abre la hoja; elegir otra cambia el texto de la sugerencia", async (page) => {
      await openPanel(page);
      const msg = page.locator("p.rounded-xl.bg-bg").first();
      const a = await msg.innerText();
      await page.getByRole("button", { name: "Otro mensaje" }).first().click();
      const sheet = page.getByRole("dialog");
      await sheet.waitFor();
      await sheet.locator('button[aria-pressed="false"]:not([disabled])').first().click();
      await sheet.waitFor({ state: "detached" });
      const b = await page.locator("p.rounded-xl.bg-bg").first().innerText();
      assert(a !== b, `el texto no cambió: "${a}"`);
    }],
    ["c2. 'Enviar mensaje' → muestra 'Enviado'", async (page) => {
      await page.getByRole("button", { name: "Enviar mensaje" }).first().click();
      await page.getByRole("button", { name: /Enviado/ }).first().waitFor();
    }],
    ["c3. hoja de mensajes: 'Quitar de la rotación' → 'Fuera de la rotación' y 'Mostrar' lo devuelve", async (page) => {
      await page.getByRole("button", { name: "Otro mensaje" }).nth(0).click();
      const sheet = page.getByRole("dialog");
      await sheet.waitFor();
      await sheet.getByRole("button", { name: "Quitar de la rotación" }).first().click();
      await sheet.getByText("Fuera de la rotación").first().waitFor();
      await sheet.getByRole("button", { name: "Mostrar", exact: true }).first().click();
      await sheet.getByText("Fuera de la rotación").first().waitFor({ state: "detached" });
      await sheet.getByRole("button", { name: "Cerrar", exact: true }).click();
    }],
    ["c4. no se puede ocultar la última visible: control deshabilitado o error en toast", async (page) => {
      await page.getByRole("button", { name: "Otro mensaje" }).nth(0).click();
      const sheet = page.getByRole("dialog");
      await sheet.waitFor();
      // Oculta hasta que quede una sola visible de ese tipo (máx. 20 pasos).
      for (let i = 0; i < 20; i++) {
        const visibles = sheet.getByRole("button", { name: "Quitar de la rotación" });
        if ((await visibles.count()) <= 1) break;
        await visibles.first().click();
        await page.waitForTimeout(120);
      }
      const last = sheet.getByRole("button", { name: "Quitar de la rotación" });
      assert((await last.count()) === 1, `quedan ${await last.count()} botones 'Quitar de la rotación'`);
      if (await last.first().isDisabled()) {
        notes.push("c4: la última visible tiene 'Quitar' deshabilitado");
      } else {
        await last.first().click();
        await page.getByText(/Tiene que quedar al menos un mensaje/).first().waitFor();
        notes.push("c4: la última visible muestra error en toast");
      }
      await sheet.getByRole("button", { name: "Cerrar", exact: true }).click();
    }],
  ]);

  // d. SINPE por confirmar
  await caseSteps(browser, IPHONE, "d", [
    ["d1. 'Confirmar' en Lucía → desaparece de la lista de SINPE", async (page) => {
      await openPanel(page);
      await sinpeRow(page, "Lucía Campos").getByRole("button", { name: "Confirmar", exact: true }).click();
      await page.getByText("SINPE de Lucía Campos confirmado").waitFor();
      assert((await sinpeList(page).locator('xpath=.//p[normalize-space()="Lucía Campos"]').count()) === 0, "Lucía sigue en SINPE por confirmar");
    }],
    ["d2. Clientes: Lucía queda 'Al día'", async (page) => {
      await goto(page, "/t/clientes/");
      const t = await page.locator('a[href*="/t/cliente/?id="]', { hasText: "Lucía" }).first().innerText();
      assert(t.includes("Al día"), `Lucía: ${t.replace(/\n/g, " | ")}`);
    }],
  ]);

  // e. Clientes: filtros
  await caseSteps(browser, IPHONE, "e", [
    ["e1. chips Todos/Al día/Pendiente/Vencido con conteos que suman", async (page) => {
      await goto(page, "/t/clientes/");
      const c = await chipCounts(page);
      notes.push(`e1 conteos: ${JSON.stringify(c)}`);
      assert(c.Todos === 8, `Todos = ${c.Todos}, se esperaban 8 clientes`);
      assert(c["Al día"] + c.Pendiente + c.Vencido === c.Todos, `la suma no da Todos: ${JSON.stringify(c)}`);
    }],
    ["e2. 'Vencido' deja solo a Esteban", async (page) => {
      await page.getByRole("button", { name: /^Vencido \d+$/ }).click();
      const links = clientLinks(page);
      assert((await links.count()) === 1, `Vencido muestra ${await links.count()} clientes`);
      assert((await links.first().innerText()).includes("Esteban"), "el único vencido no es Esteban");
    }],
  ]);

  // f. Detalle de Valeria y asignar rutina favorita
  {
    let routinesBefore = -1;
    let valeriaId = "";
    await caseSteps(browser, IPHONE, "f", [
      ["f1. Detalle de Valeria: 'Al día', 'Racha de 5', 5 de 8", async (page) => {
        await goto(page, "/t/clientes/");
        const link = page.locator('a[href*="/t/cliente/?id="]', { hasText: "Valeria" }).first();
        valeriaId = new URL(await link.getAttribute("href"), ORIGIN).searchParams.get("id");
        await link.click();
        await page.getByText("Al día", { exact: true }).first().waitFor();
        await page.getByText("Racha de 5").first().waitFor();
        await page.getByText("5 de 8 sesiones").first().waitFor();
      }],
      ["f2. 'Asignar' → Favoritas → 'Asignar a Valeria' agrega la rutina", async (page) => {
        await goto(page, `/t/cliente/?id=${valeriaId}`);
        routinesBefore = await page.getByRole("link", { name: "Editar", exact: true }).count();
        await page.getByRole("link", { name: /Asignar/ }).first().click();
        await page.getByRole("heading", { name: "Rutinas favoritas" }).waitFor();
        const card = page.locator(`xpath=//*[contains(normalize-space(.), "Cuerpo completo")][.//button[normalize-space()="Asignar a Valeria"]]`).last();
        await card.getByRole("button", { name: "Asignar a Valeria", exact: true }).click();
        await page.waitForURL(/\/t\/cliente\/\?id=/);
        await page.getByRole("link", { name: "Editar", exact: true }).nth(routinesBefore).waitFor();
        const after = await page.getByRole("link", { name: "Editar", exact: true }).count();
        assert(after === routinesBefore + 1, `rutinas: antes ${routinesBefore}, después ${after}`);
      }],
    ]);
  }

  // g. Editor: nueva rutina con 2 ejercicios, favorita
  await caseSteps(browser, IPHONE, "g", [
    ["g1. nueva rutina con 2 ejercicios de la biblioteca → aparece en el detalle", async (page) => {
      await goto(page, "/t/clientes/");
      await page.locator('a[href*="/t/cliente/?id="]', { hasText: "Valeria" }).first().click();
      await page.getByRole("link", { name: /Asignar/ }).first().click();
      await page.getByRole("link", { name: "Crear rutina nueva" }).click();
      await page.waitForURL(/\/t\/rutina\/\?cliente=/);
      await page.getByLabel("Nombre de la rutina").fill("Prueba Flexivo");
      await page.getByRole("button", { name: "Agregar", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Biblioteca de ejercicios" });
      await dlg.getByPlaceholder("Buscar ejercicio").waitFor();
      await dlg.locator("li button[aria-pressed]").nth(0).click();
      await dlg.locator("li button[aria-pressed]").nth(1).click();
      await dlg.getByRole("button", { name: /Agregar a la rutina \(2\)/ }).click();
      await page.getByRole("dialog", { name: "Biblioteca de ejercicios" }).waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Marcar como favorita" }).click();
      await page.getByRole("button", { name: "Guardar rutina", exact: true }).click();
      await page.waitForURL(/\/t\/cliente\/\?id=/);
      await page.getByText("Prueba Flexivo").first().waitFor();
    }],
    ["g2. estrella favorita: la rutina aparece en Favoritas", async (page) => {
      await goto(page, "/t/favoritas/");
      await page.getByText("Prueba Flexivo").first().waitFor();
    }],
  ]);

  // h. Biblioteca
  await caseSteps(browser, IPHONE, "h", [
    ["h1. Biblioteca muestra '107 ejercicios'", async (page) => {
      await goto(page, "/t/biblioteca/");
      await page.getByText("107 ejercicios").first().waitFor();
    }],
    ["h2. filtro de músculo 'Pecho' deja solo ejercicios de pecho", async (page) => {
      await page.getByRole("button", { name: "Pecho", exact: true }).click();
      await page.waitForTimeout(200);
      const items = await page.locator("ul li button").allInnerTexts();
      assert(items.length > 0 && items.length < 107, `filas tras filtrar: ${items.length}`);
      const bad = items.filter((t) => !t.includes("Pecho ·"));
      assert(bad.length === 0, `filas que no son de pecho: ${bad.slice(0, 3).join(" | ").replace(/\n/g, " ")}`);
    }],
    ["h3. link que no es de YouTube → 'Ese link no es de YouTube'", async (page) => {
      await page.getByRole("button", { name: "Todos", exact: true }).first().click();
      await page.locator("ul li button").first().click();
      await page.getByPlaceholder("https://youtu.be/…").fill("https://vimeo.com/123");
      await page.getByRole("button", { name: "Guardar video", exact: true }).click();
      await page.getByRole("alert").getByText("Ese link no es de YouTube").waitFor();
    }],
  ]);

  // i. Notificaciones y ajuste de WhatsApp (v8: el aviso por WhatsApp ya no es PRO)
  await caseSteps(browser, IPHONE, "i", [
    ["i0. congelar 07:30 para ver las preguntas de asistencia", async (page) => {
      await openPanel(page);
      await freezeAt(page, "07:30");
    }],
    ["i1. campana → lista con '¿… asistió?'", async (page) => {
      await goto(page, "/t/");
      await page.getByRole("link", { name: /^Notificaciones/ }).click();
      await page.waitForURL(/\/t\/notificaciones\/$/);
      await page.getByText(/asistió\?/).first().waitFor();
    }],
    ["i2. pago recibido y deuda de Esteban con 'Mensaje enviado por WhatsApp'", async (page) => {
      await goto(page, "/t/notificaciones/");
      await page.getByText(/ pagó ₡/).first().waitFor();
      await page.getByRole("heading", { name: /Esteban Rojas debe ₡/ }).waitFor();
      await page.getByText("Mensaje enviado por WhatsApp").first().waitFor();
    }],
    ["i3. apagar 'Aviso por WhatsApp si no paga' → el mensaje ya no se muestra", async (page) => {
      await goto(page, "/t/ajustes/");
      const sw = page.getByRole("switch", { name: "Aviso por WhatsApp si no paga" });
      assert((await sw.getAttribute("aria-checked")) === "true", "el aviso ya estaba apagado al empezar");
      await sw.click();
      assert((await sw.getAttribute("aria-checked")) === "false", "el switch no cambió");
      await goto(page, "/t/notificaciones/");
      await page.getByText("Aviso por WhatsApp apagado").first().waitFor();
      assert((await page.getByText("Mensaje enviado por WhatsApp").count()) === 0, "todavía se muestra 'Mensaje enviado por WhatsApp'");
    }],
  ]);

  // j. Ajustes del coach (v8: sin "Ver Flexivo PRO"; los toggles persisten)
  await caseSteps(browser, IPHONE, "j", [
    ["j1. Ajustes: 'Administrar membresía' está y no hay botón 'Ver Flexivo PRO'", async (page) => {
      await goto(page, "/t/ajustes/");
      await page.getByRole("link", { name: /Administrar membresía/ }).waitFor();
      assert((await page.getByRole("button", { name: "Ver Flexivo PRO", exact: true }).count()) === 0, "sigue el botón 'Ver Flexivo PRO'");
    }],
    ["j2. toggles persisten tras recargar", async (page) => {
      await goto(page, "/t/ajustes/");
      const sw = page.getByRole("switch", { name: "Descontar sesión si no asiste" });
      const before = await sw.getAttribute("aria-checked");
      await sw.click();
      const flipped = before === "true" ? "false" : "true";
      await page.reload({ waitUntil: "load" });
      await page.getByRole("switch", { name: "Descontar sesión si no asiste" }).waitFor();
      assert((await page.getByRole("switch", { name: "Descontar sesión si no asiste" }).getAttribute("aria-checked")) === flipped, "el toggle no persistió tras recargar");
    }],
  ]);

  // k. Cliente Inicio
  await caseRun(browser, "k. cliente Inicio: saludo, paquete, meta, racha, mensaje con corazón, sesiones", IPHONE, "k", async (page) => {
    await goto(page, "/c/");
    await page.getByText("Hola, Valeria").first().waitFor();
    for (const t of ["Pagado", "₡45.000", "Tu meta", "5 de 8 sesiones", "Racha de 5", "Tus sesiones", "Te falta agendar"]) {
      await page.getByText(t, { exact: false }).first().waitFor();
    }
    const heart = page.getByRole("button", { name: /corazón$/ }).first();
    const a = await heart.getAttribute("aria-label");
    await heart.click();
    const b = await page.getByRole("button", { name: /corazón$/ }).first().getAttribute("aria-label");
    assert(a !== b, `el corazón no alterna: ${a} → ${b}`);
  });

  // l. Agendar
  await caseSteps(browser, IPHONE, "l", [
    ["l1. agendar: elegir día y hora, 'Confirmar sesión' → vuelve a Inicio con la sesión", async (page) => {
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      const sessionsBefore = await page.locator("ol > li:not([data-fixed])").count();
      await page.getByRole("link", { name: /Agendar/ }).first().click();
      await page.waitForURL(/\/c\/agendar\/$/);
      await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirmar sesión" }).click();
      await page.waitForURL(/\/c\/$/);
      await page.getByText("Hola, Valeria").first().waitFor();
      const sessionsAfter = await page.locator("ol > li:not([data-fixed])").count();
      assert(sessionsAfter === sessionsBefore + 1, `sesiones: antes ${sessionsBefore}, después ${sessionsAfter}`);
    }],
    ["l2. ya no dice 'Te falta agendar'", async (page) => {
      const n = await page.getByText("Te falta agendar").count();
      const txt = n ? await page.getByText("Te falta agendar").first().innerText() : "";
      notes.push(`l2 texto restante: ${txt || "(ninguno)"}`);
      assert(n === 0, `todavía dice: "${txt}"`);
    }],
  ]);

  // m. Botón "+"
  await caseSteps(browser, IPHONE, "m", [
    ["m1. '+' abre 'Agendar sesión' y 'Pagar o renovar'; 'Pagar o renovar' lleva a /c/paquete/", async (page) => {
      await goto(page, "/c/");
      await page.getByRole("button", { name: "Agendar o pagar" }).click();
      await page.getByRole("link", { name: "Agendar sesión" }).waitFor();
      await page.getByRole("link", { name: "Pagar o renovar" }).waitFor();
      await page.getByRole("link", { name: "Pagar o renovar" }).click();
      await page.waitForURL(/\/c\/paquete\/$/);
      await page.getByRole("heading", { name: "Tu paquete" }).waitFor();
    }],
  ]);

  // n. Paquete
  await caseSteps(browser, IPHONE, "n-card", [
    ["n1. elegir 12 sesiones, 'Pagar ₡60.000' → pago aprobado y paquete nuevo", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("radio", { name: /^12 sesiones/ }).click();
      await page.getByRole("button", { name: /^Pagar ₡60\.000$/ }).click();
      await page.getByText("Pago aprobado. Tu paquete nuevo ya está activo.").waitFor();
      const pkgTxt = await page.getByText(/0 de \d+ sesiones/).first().innerText();
      notes.push(`n1 paquete nuevo tras pagar 12 sesiones: "${pkgTxt}"`);
      assert(/0 de (12|15) sesiones/.test(pkgTxt), `paquete nuevo: "${pkgTxt}"`);
    }],
  ]);
  await caseSteps(browser, IPHONE, "n-sinpe", [
    ["n2 (v9). SINPE con comprobante y referencia → 'esperando que Andrés lo confirme' y no deja pagar de nuevo", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
      await page.locator('input[type="file"][aria-label="Foto del comprobante"]').setInputFiles(SAMPLE_RECEIPT);
      await page.getByAltText("Vista previa del comprobante").waitFor();
      await page.getByPlaceholder("Ej. 123456").fill("REF123456");
      await page.getByRole("button", { name: "Enviar comprobante", exact: true }).click();
      await page.getByText("esperando que Andrés lo confirme").waitFor();
      assert((await page.getByRole("button", { name: "Enviar comprobante", exact: true }).count()) === 0, "se puede volver a enviar el SINPE");
      assert((await page.getByRole("button", { name: /^Pagar ₡/ }).count()) === 0, "se ofrece pagar de nuevo");
      await page.reload({ waitUntil: "load" });
      await page.getByText("esperando que Andrés lo confirme").waitFor();
      assert((await page.getByRole("button", { name: /^Pagar ₡/ }).count()) === 0, "tras recargar se puede pagar de nuevo");
    }],
  ]);
  await caseSteps(browser, IPHONE, "n-extra", [
    ["n3 (v9). 'Sumar 1' → elegir 'Tarjeta' → 'Sí, sumar' suma una sesión al paquete", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Sumar 1", exact: true }).click();
      await page.getByRole("button", { name: "Tarjeta", exact: true }).click();
      await page.getByRole("button", { name: "Sí, sumar", exact: true }).click();
      await page.getByText("Listo. Sumaste 1 sesión extra a tu paquete.").waitFor();
      await page.getByText("de 9 sesiones").first().waitFor();
    }],
  ]);

  // o. Rutinas del cliente: video solo al tocar (spec v5: el iframe se crea al tocar "Ver video")
  const openTrenInferior = async (page) => {
    const sec = page.locator("section", { has: page.getByRole("button", { name: /Tren inferior/ }) }).first();
    await sec.getByRole("button", { name: /Tren inferior/ }).click();
    await page.locator('[aria-expanded="true"]', { hasText: "Tren inferior" }).waitFor();
    return sec;
  };
  await caseSteps(browser, IPHONE, "o", [
    ["o1. 'Cómo hacerlo' muestra pasos; antes de tocar no hay iframes ni requests a YouTube", async (page) => {
      await goto(page, "/c/rutinas/");
      const sec = await openTrenInferior(page);
      await sec.getByRole("button", { name: /Cómo hacerlo/ }).first().click();
      await sec.locator("ol").first().waitFor();
      assert((await page.locator("iframe").count()) === 0, "hay iframes antes de tocar 'Ver video'");
      assert(ytCount("o") === 0, `hubo ${ytCount("o")} requests a YouTube antes de tocar`);
    }],
    ["o2. un toque en 'Ver video' crea el iframe youtube-nocookie (spec v5)", async (page) => {
      const sec = page.locator("section", { has: page.getByRole("button", { name: /Tren inferior/ }) }).first();
      await sec.getByRole("button", { name: /^Ver video/ }).first().click();
      await page.waitForTimeout(400);
      const n = await sec.locator("iframe").count();
      assert(n > 0, `tras tocar 'Ver video' no hay iframe; aparece otro botón 'Ver video de …' (iframes: ${n})`);
    }],
    ["o3. el iframe tiene src youtube-nocookie, title, allow, loading y allowFullScreen", async (page) => {
      const sec = page.locator("section", { has: page.getByRole("button", { name: /Tren inferior/ }) }).first();
      const frame = sec.locator("iframe").first();
      await frame.waitFor({ state: "attached" });
      const src = (await frame.getAttribute("src")) ?? "";
      assert(src.startsWith("https://www.youtube-nocookie.com/embed/"), `src del iframe = ${src}`);
      assert(/picture-in-picture/.test((await frame.getAttribute("allow")) ?? ""), "falta allow picture-in-picture");
      assert((await frame.getAttribute("loading")) === "lazy", "el iframe no es loading=lazy");
      assert((await frame.getAttribute("allowfullscreen")) !== null, "falta allowFullScreen");
      assert(((await frame.getAttribute("title")) ?? "").startsWith("Video: "), "el title no tiene el nombre del ejercicio");
    }],
  ]);
  await caseRun(browser, "o4. sin conexión: 'El video necesita internet' y ningún iframe", IPHONE, "o4", async (page, ctx) => {
    await goto(page, "/c/rutinas/");
    const sec = await openTrenInferior(page);
    await ctx.setOffline(true);
    await sec.getByRole("button", { name: /^Ver video/ }).first().click();
    await page.getByText("El video necesita internet", { exact: true }).waitFor();
    assert((await page.locator("iframe").count()) === 0, "se creó un iframe estando offline");
    assert(ytCount("o4") === 0, "hubo requests a YouTube estando offline");
  });

  // p. Medidas (v7): un gráfico con selector Peso / % de grasa / Masa muscular, primer y último valor
  await caseRun(browser, "p. Medidas: un gráfico con selector Peso / % de grasa / Masa muscular, primer y último valor", IPHONE, "p", async (page) => {
    await goto(page, "/c/medidas/");
    await page.getByRole("tab").first().waitFor();
    const tabs = await page.getByRole("tab").allInnerTexts();
    assert(JSON.stringify(tabs) === JSON.stringify(["Peso", "% de grasa", "Masa muscular"]), `selector = ${JSON.stringify(tabs)}`);
    const charts = await page.locator('svg[role="img"]').count();
    assert(charts === 1, `hay ${charts} gráficos, se esperaba 1`);
    const big = page.locator('p[class*="text-[48px]"]').first();
    const cases = [
      ["Peso", "72,4", "78,9"],
      ["% de grasa", "27,2", "31,5"],
      ["Masa muscular", "29,4", "28,1"],
    ];
    for (const [tab, lastVal, firstVal] of cases) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      const v = await big.innerText();
      assert(v.includes(lastVal), `${tab}: valor grande "${v}", se esperaba ${lastVal}`);
      const al = (await page.locator('svg[role="img"]').first().getAttribute("aria-label")) ?? "";
      assert(al.includes(firstVal) && al.includes(lastVal), `${tab}: aria-label del gráfico = "${al}"`);
    }
  });

  // q. Ajustes del cliente
  await caseSteps(browser, IPHONE, "q", [
    ["q1. toggle 'Recordatorios de pago' persiste tras recargar", async (page) => {
      await goto(page, "/c/ajustes/");
      const sw = page.getByRole("switch", { name: "Recordatorios de pago" });
      const before = await sw.getAttribute("aria-checked");
      await sw.click();
      await page.reload({ waitUntil: "load" });
      const after = await page.getByRole("switch", { name: "Recordatorios de pago" }).getAttribute("aria-checked");
      assert(after !== before, `no persistió: antes ${before}, después ${after}`);
    }],
    ["q2. 'Mi paquete' lleva a /c/paquete/", async (page) => {
      await goto(page, "/c/ajustes/");
      await page.getByText("Mi paquete", { exact: true }).click();
      await page.waitForURL(/\/c\/paquete\/$/);
    }],
  ]);

  // r. Modo Demo
  {
    let dateBefore = "";
    let confirmBefore = -1;
    await caseSteps(browser, IPHONE, "r", [
      ["r1. Demo '+7 días' cambia la fecha del panel", async (page) => {
        await openPanel(page);
        dateBefore = await page.locator("header p").first().innerText();
        await openDemoSheet(page);
        await demoDialog(page).getByRole("button", { name: "+7 días", exact: true }).click();
        await page.getByText(/^Hoy es /).first().waitFor();
        await closeDemo(page);
        const after = await page.locator("header p").first().innerText();
        assert(after !== dateBefore, `la fecha no cambió: ${dateBefore}`);
      }],
      ["r2. 'Simular SINPE recibido' agrega un SINPE por confirmar", async (page) => {
        await openPanel(page);
        confirmBefore = await page.getByRole("button", { name: "Confirmar", exact: true }).count();
        await openDemoSheet(page);
        await demoDialog(page).getByRole("button", { name: "Simular SINPE recibido", exact: true }).click();
        await page.getByText(/reportó un SINPE de/).first().waitFor();
        await closeDemo(page);
        await openPanel(page);
        const n = await page.getByRole("button", { name: "Confirmar", exact: true }).count();
        assert(n === confirmBefore + 1, `Confirmar: antes ${confirmBefore}, después ${n}`);
      }],
      ["r3. 'Simular cobro con tarjeta' muestra un toast", async (page) => {
        await openDemoSheet(page);
        await demoDialog(page).getByRole("button", { name: "Simular cobro con tarjeta", exact: true }).click();
        await page.getByText(/Cobro de ₡|No hay clientes por cobrar con tarjeta/).first().waitFor();
        await closeDemo(page);
      }],
      ["r4. 'Restablecer datos de ejemplo' vuelve al estado inicial", async (page) => {
        await openDemoSheet(page);
        await demoDialog(page).getByRole("button", { name: "Restablecer datos de ejemplo", exact: true }).click();
        await demoDialog(page).getByRole("button", { name: "Sí, restablecer", exact: true }).click();
        await page.waitForURL(/\/PayCoach\/?$/, { timeout: 5000 });
        await openPanel(page);
        const after = await page.locator("header p").first().innerText();
        assert(after === dateBefore, `fecha tras restablecer: "${after}", inicial: "${dateBefore}"`);
        const n = await page.getByRole("button", { name: "Confirmar", exact: true }).count();
        assert(n === confirmBefore, `Confirmar tras restablecer: ${n}, inicial: ${confirmBefore}`);
      }],
      ["r5. 'Ver como' → Daniel abre el portal del cliente", async (page) => {
        await openPanel(page);
        await openDemoSheet(page);
        await demoDialog(page).getByRole("button", { name: "Cliente: Daniel Quesada", exact: true }).click();
        await page.waitForURL(/\/c\/$/);
        await page.getByText("Hola, Daniel").first().waitFor();
      }],
    ]);
  }

  // s. Token inválido
  await caseRun(browser, "s. link del cliente con ?token= inválido → 'Este enlace no es válido'", IPHONE, "s", async (page) => {
    await goto(page, "/c/?token=token-inventado-123");
    await page.getByText("Este enlace no es válido").waitFor();
  });

  // s2. Los datos de ejemplo se guardan al cargar: el link del cliente y el editor sobreviven a recargar.
  await caseRun(browser, "s2. sin tocar nada: el link del cliente del detalle y 'Editar' rutina funcionan tras recargar", IPHONE, "s2", async (page) => {
    await goto(page, "/t/clientes/");
    await page.getByText("Valeria Mora").first().click();
    await page.waitForURL(/\/t\/cliente\//);
    const link = (await page.getByText(/\/c\/\?token=/).first().textContent()).trim();
    const editHref = await page.getByRole("link", { name: /Editar/ }).first().getAttribute("href");
    await page.reload({ waitUntil: "load" });
    await page.goto(link, { waitUntil: "load" });
    await page.getByText("Hola, Valeria").first().waitFor();
    await page.goto(absUrl(editHref).href, { waitUntil: "load" });
    await page.getByText("No encontramos esa rutina").waitFor({ state: "detached", timeout: 1500 }).catch(() => {});
    const missing = await page.getByText("No encontramos esa rutina").count();
    assert(missing === 0, "el editor no encontró la rutina después de recargar");
    await page.locator('input[value="Tren superior A"], input[value="Tren inferior"]').first().waitFor();
  });

  // t. PWA
  await caseSteps(browser, IPHONE, "t", [
    ["t1. manifest: name 'Flexivo', íconos 192/512 responden 200; theme_color claro (#FFFFFF, tema claro de v8)", async (page) => {
      await goto(page, "/");
      const link = await page.locator('link[rel="manifest"]').count();
      assert(link === 1, `link rel=manifest: ${link}`);
      const res = await page.request.get(`${BASE}/manifest.webmanifest`);
      assert(res.status() === 200, `manifest HTTP ${res.status()}`);
      const m = await res.json();
      assert(m.name === "Flexivo", `name = ${m.name}`);
      notes.push(`t1 manifest theme_color=${m.theme_color} background_color=${m.background_color} (spec v6 decía #07151C; v8 no lo menciona)`);
      assert(String(m.theme_color).toLowerCase() === "#ffffff", `theme_color = ${m.theme_color}`);
      for (const size of ["192x192", "512x512"]) {
        const icon = m.icons.find((i) => i.sizes === size);
        assert(icon, `falta ícono ${size}`);
        const r = await page.request.get(absUrl(icon.src).href);
        assert(r.status() === 200, `ícono ${size} HTTP ${r.status()}`);
      }
    }],
    ["t2. sw.js con CACHE_VERSION v11 y service worker registrado", async (page) => {
      const sw = await page.request.get(`${BASE}/sw.js`);
      const body = await sw.text();
      assert(/CACHE_VERSION\s*=\s*"v11"/.test(body), "sw.js no tiene CACHE_VERSION v11");
      await goto(page, "/t/");
      await page.getByText("Cobrado en").first().waitFor();
      const ok = await page.evaluate(async () => {
        for (let i = 0; i < 30; i++) {
          const r = await navigator.serviceWorker.getRegistration();
          if (r) return true;
          await new Promise((res) => setTimeout(res, 200));
        }
        return false;
      });
      assert(ok, "no hay service worker registrado tras 6 s");
    }],
    ["t3. título del documento contiene 'Flexivo' (portada, panel, portal)", async (page) => {
      for (const path of ["/", "/t/", "/c/"]) {
        await goto(page, path);
        await page.waitForLoadState("load");
        const t = await page.title();
        assert(t.includes("Flexivo"), `${path}: título "${t}"`);
      }
    }],
  ]);

  // u. Zonas táctiles ≥ 44 px (390 px)
  for (const path of ["/t/", "/t/clientes/", "/c/", "/c/agendar/", "/c/paquete/", "/t/agenda/", "/t/rutinas/", "/t/ajustes/personalizacion/", "/t/ajustes/paquetes/", "/c/medidas/", "/c/rutinas/", "/t/cobros/", "/t/ajustes/membresia/", `/t/progreso/?cliente=${VALERIA}`]) {
    await caseRun(browser, `u. zonas táctiles ≥ 44 px en ${path}`, IPHONE, `u${path}`, async (page) => {
      await goto(page, path);
      await page.waitForLoadState("load");
      await page.waitForTimeout(400);
      const small = await page.evaluate(measureTargets);
      notes.push(`u ${path}: ${small.length} elementos < 44 px${small.length ? " → " + small.map((s) => `"${s.text}" (${s.tag} ${s.h}px)`).join("; ") : ""}`);
      assert(small.length === 0, `${small.length} elementos < 44 px: ${small.slice(0, 6).map((s) => `"${s.text}" (${s.tag} ${s.h}px)`).join("; ")}`);
    });
  }

  // v. Sin desborde horizontal a 390 y 360 px en todas las pantallas
  for (const [label, dev, w] of [["v390", W390, 390], ["v360", W360, 360]]) {
    await caseRun(browser, `v. sin desborde horizontal a ${w} px en todas las pantallas`, dev, label, async (page) => {
      await goto(page, "/t/clientes/");
      await page.getByText("Clientes", { exact: true }).first().waitFor();
      const href = await clientLinks(page).first().getAttribute("href");
      const vid = new URL(absUrl(href)).searchParams.get("id");
      const routes = ALL_ROUTES.map((r) => r.replace(VALERIA, vid).replace(/client_valeria/g, vid));
      const bad = [];
      for (const r of routes) {
        await goto(page, r);
        await page.waitForLoadState("load");
        await page.waitForTimeout(350);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over > 0) bad.push(`${r} (+${over}px)`);
      }
      assert(bad.length === 0, `desborde en: ${bad.join(", ")}`);
    });
  }

  // =============================================================================================
  // v7 — cambios pedidos por Bryan (sigue vigente salvo lo que v8 cambia: sin Free/Pro, ver abajo)
  // =============================================================================================

  // v7-D. Barra del coach: v8 = Panel · Agenda · Clientes · Rutinas · Ajustes
  await caseSteps(browser, IPHONE, "v7d", [
    ["v7-d1. barra del coach: Panel · Agenda · Clientes · Rutinas · Ajustes; 'Rutinas' lleva a /t/rutinas/ y queda activa", async (page) => {
      await openPanel(page);
      const nav = page.getByRole("navigation", { name: "Navegación principal" });
      const labels = (await nav.locator("li").allInnerTexts()).map((s) => s.trim());
      assert(JSON.stringify(labels) === JSON.stringify(["Panel", "Agenda", "Clientes", "Rutinas", "Ajustes"]), `pestañas: ${JSON.stringify(labels)}`);
      await nav.getByRole("link", { name: "Rutinas", exact: true }).click();
      await page.waitForURL(/\/t\/rutinas\/$/);
      assert((await nav.getByRole("link", { name: "Rutinas", exact: true }).getAttribute("aria-current")) === "page", "'Rutinas' no queda activa");
    }],
    ["v8-d2. la pestaña 'Agenda' lleva a /t/agenda/ y queda activa", async (page) => {
      const nav = page.getByRole("navigation", { name: "Navegación principal" });
      await nav.getByRole("link", { name: "Agenda", exact: true }).click();
      await page.waitForURL(/\/t\/agenda\/$/);
      assert((await nav.getByRole("link", { name: "Agenda", exact: true }).getAttribute("aria-current")) === "page", "'Agenda' no queda activa");
    }],
  ]);

  // v7-E. Agenda completa del coach (hora congelada a 05:00 para que las 6:00 todavía se puedan cancelar)
  const firstDayLabel = (page) => page.locator('button[aria-label$="sesión"], button[aria-label$="sesiones"]').first().getAttribute("aria-label");
  await caseSteps(browser, IPHONE, "v7e", [
    ["v7-e1. Panel → 'Ver agenda completa' abre /t/agenda/", async (page) => {
      await openPanel(page);
      await freezeAt(page, "05:00");
      await goto(page, "/t/");
      await page.getByRole("link", { name: "Ver agenda completa" }).click();
      await page.waitForURL(/\/t\/agenda\/$/);
      await page.getByRole("heading", { name: "Agenda", exact: true }).waitFor();
    }],
    ["v7-e2. mover la sesión de Esteban (5:30 p. m.) a las 4:00 p. m. → se ve en la nueva hora", async (page) => {
      await page.getByRole("button", { name: "Mover la sesión de Esteban Rojas" }).click();
      const dlg = page.getByRole("dialog", { name: "Mover sesión de Esteban Rojas" });
      await dlg.getByLabel("Hora").selectOption("16:00");
      await dlg.getByRole("button", { name: "Mover sesión", exact: true }).click();
      await page.getByText("Sesión movida").first().waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("ol > li:not([data-fixed])")].some((li) => li.innerText.includes("Esteban") && /4:00\s+p\. m\./.test(li.innerText)));
    }],
    ["v7-e3. mover a una hora ocupada (Mariana → 7:30, de Daniel) → error en el toast", async (page) => {
      await page.getByRole("button", { name: "Mover la sesión de Mariana Solís" }).click();
      const dlg = page.getByRole("dialog", { name: "Mover sesión de Mariana Solís" });
      await dlg.getByLabel("Hora").selectOption("07:30");
      await dlg.getByRole("button", { name: "Mover sesión", exact: true }).click();
      await page.getByText(/Ese horario se cruza con la sesión de Daniel/).first().waitFor();
      await dlg.getByRole("button", { name: "Cerrar", exact: true }).click();
    }],
    ["v7-e4. cancelar la sesión de Valeria (6:00) → 'Sesión cancelada' y sale de la agenda", async (page) => {
      await page.getByRole("button", { name: "Cancelar la sesión de Valeria Mora" }).click();
      await page.getByRole("button", { name: "Sí, cancelar", exact: true }).click();
      await page.getByText("Sesión cancelada").first().waitFor();
      assert((await page.locator("ol > li:not([data-fixed])", { hasText: "Valeria" }).count()) === 0, "Valeria sigue en la agenda de hoy");
    }],
    ["v7-e5. tras cancelar, Valeria tiene 'Te falta agendar 2 sesiones' y sigue en 5 de 8 (no se descuenta)", async (page) => {
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      await page.getByText(/Te falta agendar 2 sesiones/).first().waitFor();
      await page.getByText("5 de 8 sesiones").first().waitFor();
    }],
    ["v7-e6. 'Semana siguiente' cambia los días y 'Semana anterior' vuelve", async (page) => {
      await goto(page, "/t/agenda/");
      const antes = await firstDayLabel(page);
      await page.getByRole("button", { name: "Semana siguiente" }).click();
      const despues = await firstDayLabel(page);
      assert(antes !== despues, `los días no cambiaron: "${antes}"`);
      await page.getByRole("button", { name: "Semana anterior" }).click();
      assert((await firstDayLabel(page)) === antes, "'Semana anterior' no volvió a la semana de antes");
    }],
    ["v7-e7. 'Agregar sesión' para Valeria a las 10:00 → 'Sesión agendada' y aparece a las 10:00", async (page) => {
      await goto(page, "/t/agenda/");
      await page.getByRole("button", { name: "Agregar sesión", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Agregar sesión" });
      const val = await dlg.locator("option", { hasText: "Valeria Mora" }).first().getAttribute("value");
      await dlg.getByLabel("Cliente").selectOption(val);
      await dlg.getByLabel("Hora").selectOption("10:00");
      await dlg.getByRole("button", { name: "Agendar sesión", exact: true }).click();
      await page.getByText("Sesión agendada").first().waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll("ol > li:not([data-fixed])")].some((li) => li.innerText.includes("Valeria") && /10:00\s+a\. m\./.test(li.innerText)));
    }],
    ["v7-e8. Valeria vuelve a 'Te falta agendar 1 sesión' tras agendar", async (page) => {
      await goto(page, "/c/");
      await page.getByText(/Te falta agendar 1 sesión/).first().waitFor();
    }],
  ]);

  // v7-F. Mensajes en primera persona (sugerencias del panel)
  await caseSteps(browser, IPHONE, "v7f", [
    ["v7-f1. sugerencias de la hoja 'Otro mensaje' sin tuteo ni usted", async (page) => {
      await openPanel(page);
      const seen = new Set();
      for (let i = 0; i < 3; i++) {
        await page.getByRole("button", { name: "Otro mensaje" }).nth(i % 2).click();
        const sheet = page.getByRole("dialog");
        await sheet.waitFor();
        for (const t of await sheet.locator("ul li button").allInnerTexts()) seen.add(t.replace(/\s+/g, " ").trim());
        await sheet.getByRole("button", { name: "Cerrar", exact: true }).click();
        await sheet.waitFor({ state: "detached" });
      }
      const list = [...seen];
      notes.push(`v7-f1 opciones distintas leídas: ${list.length}`);
      assert(list.length > 0, "no se leyó ninguna opción");
      const bad = list.filter((t) => [...t.matchAll(VOSEO_RE)].length > 0);
      assert(bad.length === 0, `opciones con tuteo/usted: ${bad.join(" || ")}`);
    }],
    ["v7-f2. el mensaje para Mariana dice 'Te extrañé'", async (page) => {
      await goto(page, "/t/clientes/");
      const href = await page.locator('a[href*="/t/cliente/?id="]', { hasText: "Mariana" }).first().getAttribute("href");
      const found = [];
      for (const target of ["/t/", "/t/notificaciones/"]) {
        await goto(page, target);
        if ((await page.locator("body").innerText()).includes("Te extrañé")) found.push(target);
      }
      await page.goto(absUrl(href).href, { waitUntil: "load" });
      if ((await page.locator("body").innerText()).includes("Te extrañé")) found.push("detalle de Mariana");
      notes.push(`v7-f2 "Te extrañé" encontrado en: ${found.join(", ") || "(ninguna)"}`);
      assert(found.length > 0, "'Te extrañé' no aparece en Panel, Notificaciones ni detalle de Mariana");
    }],
  ]);

  // v7-G. Voseo: texto visible de todas las rutas (la regex es Unicode-safe, ver VOSEO_RE)
  await caseRun(browser, "v7-g. voseo: ninguna pantalla visible tiene tú/tienes/puedes/quieres/usted/… ni 'agenda tu'/'paga tu'", IPHONE, "v7g", async (page) => {
    await goto(page, "/t/clientes/");
    await page.getByText("Clientes", { exact: true }).first().waitFor();
    const ids = [...new Set(await clientLinks(page).evaluateAll((as) => as.map((a) => new URL(a.href).searchParams.get("id"))))];
    const routes = [
      ...ALL_ROUTES.map((r) => r.replace(/client_valeria/g, ids[0])),
      "/t/rutina/", "/t/ajustes/mensajes/", "/c/?token=token-inventado-123", "/t/cobros/?mes=2026-12", "/t/notificaciones/",
    ];
    const bad = [];
    let hits = 0;
    for (const r of routes) {
      await goto(page, r);
      await page.waitForLoadState("load");
      await page.waitForTimeout(250);
      const text = await page.locator("body").innerText();
      for (const m of text.matchAll(VOSEO_RE)) {
        hits++;
        bad.push(`${r}: "…${text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\n/g, " | ")}…"`);
      }
    }
    notes.push(`v7-g hallazgos de voseo: ${hits} en ${routes.length} rutas`);
    assert(bad.length === 0, `voseo/tuteo/usted (${bad.length}): ${bad.slice(0, 8).join(" ;; ")}`);
  });

  // v7-H. Cliente: Inicio, botón +, temporizador
  await caseSteps(browser, IPHONE, "v7h", [
    ["v7-h1. Inicio: 'Próximo pago:' con fecha, mascota con aria-label y mensaje de ánimo", async (page) => {
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      const t = await page.locator("body").innerText();
      assert(/Próximo pago: \d{1,2} de [a-záéíóúñ]+/i.test(t), "no hay 'Próximo pago:' con fecha");
      const mascot = page.locator('[role="img"][aria-label^="Tu mascota está"]');
      assert((await mascot.count()) === 1, `mascota con aria-label: ${await mascot.count()}`);
      const msg = (await page.locator("p.rounded-2xl.rounded-tr-md").first().innerText()).trim();
      notes.push(`v7-h1 mensaje de ánimo: "${msg}"`);
      assert(msg.length > 0, "el mensaje de ánimo está vacío");
    }],
    ["v7-h2 (v9). botón '+' con el color del coach por defecto: turquesa, sin ámbar", async (page) => {
      const bg = await page.getByRole("button", { name: "Agendar o pagar", exact: true }).evaluate((el) => {
        const cs = getComputedStyle(el);
        return { image: cs.backgroundImage, color: cs.backgroundColor };
      });
      notes.push(`v7-h2 botón +: ${JSON.stringify(bg)}`);
      assert(/rgb\(28, 201, 198\)/.test(bg.image), `fondo del '+' sin turquesa rgb(28, 201, 198): ${JSON.stringify(bg)}`);
      assert(!/246, 199, 102|255, 179, 122/.test(bg.image + bg.color), `fondo del '+' con ámbar: ${JSON.stringify(bg)}`);
    }],
    ["v7-h3. Rutinas: 'Descanso 90 s' baja, 'Pausa' la detiene y 'Reiniciar' vuelve a 90", async (page) => {
      await goto(page, "/c/rutinas/");
      await page.getByRole("button", { name: "Descanso 90 s", exact: true }).first().click();
      const a = await timerSeconds(page);
      await page.waitForTimeout(2000);
      const b = await timerSeconds(page);
      notes.push(`v7-h3 temporizador: ${a} → ${b} tras 2 s`);
      assert(b < a, `no baja: ${a} → ${b}`);
      await page.getByRole("button", { name: "Pausa", exact: true }).click();
      const p1 = await timerSeconds(page);
      await page.waitForTimeout(2000);
      const p2 = await timerSeconds(page);
      assert(p1 === p2, `en pausa cambió: ${p1} → ${p2}`);
      await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
      const r = await timerSeconds(page);
      assert(r >= 89, `'Reiniciar' dejó ${r}, se esperaba 90`);
    }],
  ]);

  // v7-I. Desborde y zonas táctiles con el temporizador abierto (360 y 390 px)
  for (const [label, dev, w] of [["t390", IPHONE, 390], ["t360", W360, 360]]) {
    await caseRun(browser, `v7-i. /c/rutinas/ con temporizador abierto: sin desborde y ≥ 44 px a ${w} px`, dev, label, async (page) => {
      await goto(page, "/c/rutinas/");
      await page.getByRole("button", { name: "Descanso 90 s", exact: true }).first().click();
      await page.getByRole("timer").waitFor();
      await page.waitForTimeout(300);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const small = await page.evaluate(measureTargets);
      notes.push(`v7-i ${w}px: desborde ${over}px, ${small.length} elementos < 44 px${small.length ? " → " + small.map((s) => `"${s.text}" (${s.h}px)`).join("; ") : ""}`);
      assert(over <= 0, `desborde horizontal +${over}px`);
      assert(small.length === 0, `${small.length} elementos < 44 px: ${small.slice(0, 6).map((s) => `"${s.text}" (${s.h}px)`).join("; ")}`);
    });
  }

  // =============================================================================================
  // v8 — reunión de Diego con Bryan (docs/DEMO_SPEC.md, sección "v8 — reunión de Diego con Bryan")
  // =============================================================================================

  // v8-A. Sin Free/Pro: no hay límites ni etiquetas de PRO/Free en ninguna pantalla
  await caseRun(browser, "v8-a1. ninguna pantalla muestra 'Disponible en Pro', 'PRO', 'Pro', 'Free' ni 'Probalo gratis'", IPHONE, "v8a1", async (page) => {
    const ids = [VALERIA];
    const routes = ALL_ROUTES.map((r) => r.replace(/client_valeria/g, ids[0])).concat(["/t/rutina/", "/t/ajustes/mensajes/", "/t/cobros/?mes=2026-12"]);
    const hits = [];
    for (const r of routes) {
      await goto(page, r);
      await page.waitForLoadState("load");
      await page.waitForTimeout(250);
      const text = await page.locator("body").innerText();
      const m = text.match(TIER_RE);
      if (m) hits.push(`${r}: "${m[0]}"`);
    }
    assert(hits.length === 0, `textos de Free/PRO: ${hits.join(" | ")}`);
  });
  await caseSteps(browser, IPHONE, "v8a2", [
    ["v8-a2. Demo: no hay interruptor Free/Pro", async (page) => {
      await openPanel(page);
      await openDemoSheet(page);
      assert((await demoDialog(page).getByRole("button", { name: /^(Free|Pro|PRO)$/ }).count()) === 0, "el modo Demo tiene un interruptor Free/Pro");
      await closeDemo(page);
    }],
    ["v8-a3. Personalización editable sin PRO: nombre, color Violeta y frase; 'Personalización guardada'", async (page) => {
      await goto(page, "/t/ajustes/personalizacion/");
      await page.getByLabel("Nombre de tu negocio").fill("Andrés Fit");
      await page.locator('[aria-label="Violeta"]').first().click();
      await page.getByLabel("Frase de bienvenida").fill("Vamos con todo, Valeria");
      await page.getByRole("button", { name: "Guardar", exact: true }).click();
      await page.getByText("Personalización guardada").first().waitFor();
    }],
    ["v8-a4. /c/ usa nombre, frase y acento violeta (--accent = #B79CFF)", async (page) => {
      await goto(page, "/c/");
      await page.getByText("Vamos con todo, Valeria").first().waitFor();
      assert((await page.getByText("Andrés Fit", { exact: false }).count()) > 0, "no aparece 'Andrés Fit' en /c/");
      const acc = await page.evaluate(() => {
        const host = document.querySelector('[data-theme="cliente"]') ?? document.body;
        const probe = document.createElement("span");
        probe.style.color = "var(--accent)";
        host.appendChild(probe);
        const rgb = getComputedStyle(probe).color;
        probe.remove();
        return rgb;
      });
      assert(acc === "rgb(183, 156, 255)", `--accent = ${acc}, se esperaba rgb(183, 156, 255)`);
    }],
  ]);

  // v8-B. Sin límites: planes, ejercicios y clientes sin tope
  await caseSteps(browser, IPHONE, "v8b", [
    ["v8-b1. se pueden crear 6 planes (antes el límite era 5) sin mensaje de límite", async (page) => {
      for (let i = 1; i <= 6; i++) {
        await goto(page, "/t/rutinas/");
        await page.getByRole("link", { name: "Crear plan nuevo", exact: true }).click();
        await page.waitForURL(/\/t\/rutina\//);
        await page.getByLabel("Nombre del plan").fill(`Plan v8 ${i}`);
        await page.getByRole("button", { name: "Agregar", exact: true }).click();
        const dlg = page.getByRole("dialog", { name: "Biblioteca de ejercicios" });
        await dlg.locator("li button[aria-pressed]").nth(0).click();
        await dlg.getByRole("button", { name: /^Agregar a la rutina/ }).click();
        await page.getByRole("dialog", { name: "Biblioteca de ejercicios" }).waitFor({ state: "detached" });
        await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
        await page.waitForURL(/\/t\/rutinas\/$/, { timeout: 5000 });
        await page.getByText(`Plan v8 ${i}`).first().waitFor();
      }
      await goto(page, "/t/rutinas/");
      const t = await page.locator("body").innerText();
      assert(!/de 5 en Free|hasta 5 planes/.test(t), "sigue el límite de 5 planes");
      assert(await page.getByRole("link", { name: "Crear plan nuevo", exact: true }).isEnabled(), "'Crear plan nuevo' no está habilitado");
    }],
    ["v8-b2. 'Crear ejercicio nuevo' habilitado y se guarda un ejercicio propio", async (page) => {
      await goto(page, "/t/biblioteca/");
      const b = page.getByRole("button", { name: "Crear ejercicio nuevo", exact: true });
      assert(!(await b.isDisabled()), "'Crear ejercicio nuevo' está deshabilitado");
      await b.click();
      await page.getByLabel("Nombre del ejercicio").fill("Remo en polea prueba v8");
      await page.getByLabel("Pasos (uno por línea)").fill("Sentate derecho\nTirá el agarre hacia el abdomen");
      await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
      await page.getByText("Remo en polea prueba v8").first().waitFor();
    }],
  ]);

  // v8-C. Paquetes en hoja: lista, Editar paquete (Por semana / A tu ritmo), precio y Agregar paquete
  await caseSteps(browser, IPHONE, "v8c", [
    ["v8-c1. Paquetes: lista con '8 sesiones' y ₡45.000; al tocar, hoja 'Editar paquete' con Por semana / A tu ritmo, Guardar y Quitar", async (page) => {
      await goto(page, "/t/ajustes/paquetes/");
      await page.locator("ul li button", { hasText: "8 sesiones" }).first().waitFor();
      const list = await page.locator("ul li button").allInnerTexts();
      notes.push(`v8-c1 lista de paquetes: ${list.map((s) => s.replace(/\n/g, " | ")).join(" ;; ")}`);
      assert(list.some((t) => t.includes("₡45.000")), "la lista no muestra ₡45.000");
      await page.locator("ul li button", { hasText: "8 sesiones" }).first().click();
      const dlg = page.getByRole("dialog", { name: "Editar paquete" });
      await dlg.waitFor();
      const group = dlg.getByRole("group", { name: "Frecuencia" });
      await group.getByRole("button", { name: "Por semana", exact: true }).waitFor();
      await group.getByRole("button", { name: "A tu ritmo", exact: true }).waitFor();
      await dlg.getByRole("button", { name: "Guardar", exact: true }).waitFor();
      await dlg.getByRole("button", { name: "Quitar", exact: true }).waitFor();
      await dlg.getByRole("button", { name: "Cerrar", exact: true }).click();
    }],
    ["v8-c2. editar precio del paquete de 8 sesiones a ₡46.000 → se ve en la lista y en /c/paquete/", async (page) => {
      await goto(page, "/t/ajustes/paquetes/");
      await page.locator("ul li button", { hasText: "8 sesiones" }).first().click();
      const dlg = page.getByRole("dialog", { name: "Editar paquete" });
      await dlg.getByLabel("Precio (₡)").fill("46000");
      await dlg.getByRole("button", { name: "Guardar", exact: true }).click();
      await page.getByText("Paquete actualizado").first().waitFor();
      await page.locator("ul li button", { hasText: "₡46.000" }).first().waitFor();
      await goto(page, "/c/paquete/");
      await page.getByText("₡46.000").first().waitFor();
    }],
    ["v8-c3. 'Agregar paquete' abre la hoja vacía", async (page) => {
      await goto(page, "/t/ajustes/paquetes/");
      await page.getByRole("button", { name: "Agregar paquete", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Agregar paquete" });
      await dlg.waitFor();
      assert((await dlg.getByLabel("Sesiones", { exact: true }).inputValue()) === "", "'Sesiones' no está vacío");
      assert((await dlg.getByLabel("Precio (₡)").inputValue()) === "", "'Precio' no está vacío");
      await dlg.getByRole("button", { name: "Cerrar", exact: true }).click();
    }],
  ]);

  // v8-D. Cobros: tarjeta del Panel → /t/cobros/, mes de diciembre y CSV
  let csvText = "";
  await caseSteps(browser, IPHONE, "v8d", [
    ["v8-d1. tocar la tarjeta de cobrado del Panel → /t/cobros/ con estadísticas, tendencia y meses", async (page) => {
      await openPanel(page);
      await page.locator('a[href$="/t/cobros/"]').first().click();
      await page.waitForURL(/\/t\/cobros\/$/);
      for (const t of ["Este mes", "Mes anterior", "Promedio 6 meses", "Pagos del mes", "Tendencia de 12 meses", "Por método", "Por mes"]) {
        await page.getByText(t, { exact: true }).first().waitFor();
      }
    }],
    ["v8-d2. abrir diciembre → pagos y 'Descargar CSV'", async (page) => {
      await page.locator('a[href*="/t/cobros/?mes="]', { hasText: "Diciembre" }).first().click();
      await page.waitForURL(/\/t\/cobros\/\?mes=/);
      await page.getByRole("button", { name: "Descargar CSV", exact: true }).waitFor();
    }],
    ["v8-d3. 'Descargar CSV' dispara una descarga con encabezado y al menos una fila", async (page) => {
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar CSV", exact: true }).click()]);
      const path = await dl.path();
      csvText = readFileSync(path, "utf8").replace(/^\uFEFF/, "");
      const lines = csvText.split(/\r?\n/).filter(Boolean);
      notes.push(`v8-d3 archivo ${dl.suggestedFilename()}: ${lines.length} líneas; encabezado: ${lines[0]}`);
      assert(lines.length >= 2, `el CSV tiene ${lines.length} líneas`);
      assert(/cliente|fecha|monto|mes/i.test(lines[0]), `encabezado raro: ${lines[0]}`);
    }],
  ]);

  // v8-E. Agenda: pestaña Agenda y sesión pasada marcada que se compacta
  await caseSteps(browser, IPHONE, "v8e", [
    ["v8-e1. congelar 07:30; pestaña 'Agenda' lleva a /t/agenda/", async (page) => {
      await openPanel(page);
      await freezeAt(page, "07:30");
      await goto(page, "/t/");
      await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Agenda", exact: true }).click();
      await page.waitForURL(/\/t\/agenda\/$/);
    }],
    ["v8-e2. marcar 'Asistió' a una sesión pasada → queda en una línea", async (page) => {
      const row = page.locator("ol > li:not([data-fixed])", { hasText: "Valeria" }).first();
      await row.getByRole("button", { name: /^Asistió$/ }).click();
      await row.getByRole("button", { name: /Asistió\. Tocá para ver más/ }).waitFor();
      const h = (await row.boundingBox())?.height ?? 999;
      notes.push(`v8-e2 alto de la fila compactada: ${h} px`);
      assert(h <= 56, `la fila no se compactó (alto ${h} px)`);
    }],
    ["v8-e3. tocar la fila compactada la expande", async (page) => {
      const row = page.locator("ol > li:not([data-fixed])", { hasText: "Valeria" }).first();
      await row.getByRole("button", { name: /Tocá para ver más/ }).click();
      await row.getByRole("button", { name: "Compactar" }).waitFor();
      const h = (await row.boundingBox())?.height ?? 0;
      assert(h > 90, `la fila no se expandió (alto ${h} px)`);
    }],
  ]);

  // v8-F. Mensajes: en el Panel, la hoja deja ocultar y reponer; la última visible no se puede ocultar (ver c4)
  // (cubierto por c1, c3 y c4)

  // v8-G. Tipo de ejecución: editor → cliente (chip "Dropset") y "Superserie A" en la semilla
  {
    let dropName = "";
    await caseSteps(browser, IPHONE, "v8g", [
      ["v8-g1. editor de 'Tren superior A' de Valeria: primer ejercicio a Dropset y guardar", async (page) => {
        await goto(page, `/t/cliente/?id=${VALERIA}`);
        await page.getByRole("link", { name: "Editar", exact: true }).first().click();
        await page.waitForURL(/\/t\/rutina\//);
        const grp = page.getByRole("group", { name: /^Tipo de ejecución de / }).first();
        await grp.waitFor();
        dropName = ((await grp.getAttribute("aria-label")) ?? "").replace("Tipo de ejecución de ", "");
        await grp.getByRole("button", { name: "Dropset", exact: true }).click();
        await page.getByRole("button", { name: "Guardar rutina", exact: true }).click();
        await page.waitForURL(/\/t\/cliente\/\?id=/);
        notes.push(`v8-g1 ejercicio cambiado a Dropset: "${dropName}"`);
      }],
      ["v8-g2. el cliente ve el chip 'Dropset' en ese ejercicio", async (page) => {
        await goto(page, "/c/rutinas/");
        const card = page.locator("li", { hasText: dropName }).first();
        await card.waitFor();
        const t = await card.innerText();
        assert(t.includes("Dropset"), `"${dropName}" sin chip Dropset: ${t.replace(/\n/g, " | ")}`);
      }],
      ["v8-g3. la semilla muestra 'Superserie A' en 'Tren superior A' del cliente", async (page) => {
        await goto(page, "/c/rutinas/");
        await page.getByText(/^Superserie A/).first().waitFor();
      }],
    ]);
  }

  // v8-H. Progreso del cliente: gráficos por ejercicio y mejor marca
  await caseRun(browser, "v8-h1. detalle de Valeria → 'Progreso' → /t/progreso/: press de banca, jalón y sentadilla con mejor marca", IPHONE, "v8h", async (page) => {
    await goto(page, `/t/cliente/?id=${VALERIA}`);
    await page.getByRole("link", { name: /^Progreso/ }).first().click();
    await page.waitForURL(/\/t\/progreso\/\?cliente=/);
    for (const t of ["Press de banca con barra", "Jalón al pecho", "Sentadilla con barra"]) {
      await page.getByText(t, { exact: true }).first().waitFor();
    }
    const best = await page.getByText("Mejor marca").count();
    assert(best >= 3, `'Mejor marca' aparece ${best} veces, se esperaban 3`);
    const charts = await page.locator('svg[role="img"]').count();
    assert(charts >= 3, `gráficos por ejercicio: ${charts}, se esperaban ≥ 3`);
  });

  // v8-I. Peso con series (cliente): 30 kg, 3 series, 8 reps → "30 kg · 3 × 8"
  await caseRun(browser, "v8-i1. Peso con series: 30 kg × 3 series × 8 reps → historial '30 kg · 3 × 8'", IPHONE, "v8i", async (page) => {
    await goto(page, "/c/rutinas/");
    await page.getByRole("button", { name: "Registrar peso" }).first().click();
    await page.getByLabel("Peso (kg)").first().fill("30");
    await page.getByLabel("Series", { exact: true }).first().fill("3");
    await page.getByLabel("Reps", { exact: true }).first().fill("8");
    await page.getByRole("button", { name: "Guardar", exact: true }).first().click();
    await page.getByText("30 kg · 3 × 8").first().waitFor();
  });

  // v8-J. Logo del coach: subir, ver en cobros, progreso y medidas sin tapar datos
  const LOGO_PATH = `${WORK}/logo-prueba.png`;
  await caseSteps(browser, IPHONE, "v8j", [
    ["v8-j1. Personalización: subir PNG 300×300 → vista previa y 'Logo guardado'", async (page) => {
      await goto(page, "/t/ajustes/personalizacion/");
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
      writeFileSync(LOGO_PATH, Buffer.from(b64, "base64"));
      await page.locator('input[type="file"]').first().setInputFiles(LOGO_PATH);
      await page.getByText("Logo guardado").first().waitFor();
      const prev = page.locator('img[alt^="Logo de"]').first();
      await prev.waitFor();
      assert(await prev.isVisible(), "la vista previa del logo no se ve");
    }],
    ["v8-j2. logo pequeño (≤ 32 px) en la tarjeta de cobrado del Panel", async (page) => {
      await openPanel(page);
      const img = page.locator('a[href$="/t/cobros/"] img[alt^="Logo de"]').first();
      await img.waitFor();
      const box = await img.boundingBox();
      notes.push(`v8-j2 logo en Panel: ${JSON.stringify(box)}`);
      assert(box && box.width <= 32 && box.height <= 32, `logo de ${box?.width}×${box?.height}`);
    }],
    ["v8-j3. logo en /t/progreso/: ≤ 32 px y sin tapar puntos ni etiquetas del SVG", async (page) => {
      await goto(page, `/t/progreso/?cliente=${VALERIA}`);
      await page.locator('img[alt^="Logo de"]').first().waitFor();
      const verdict = await page.evaluate(() => {
        const img = document.querySelector('img[alt^="Logo de"]');
        const r = img.getBoundingClientRect();
        const hits = [];
        for (const el of document.querySelectorAll('svg[role="img"] circle, svg[role="img"] text')) {
          const q = el.getBoundingClientRect();
          if (q.width === 0) continue;
          if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) hits.push(el.tagName);
        }
        return { w: r.width, h: r.height, hits: hits.length };
      });
      notes.push(`v8-j3 logo en progreso: ${JSON.stringify(verdict)}`);
      assert(verdict.w <= 32 && verdict.h <= 32, `logo de ${verdict.w}×${verdict.h}`);
      assert(verdict.hits === 0, `el logo tapa ${verdict.hits} puntos/etiquetas del gráfico`);
    }],
    ["v8-j4. logo en /c/medidas/: ≤ 32 px y sin tapar puntos ni etiquetas del SVG", async (page) => {
      await goto(page, "/c/medidas/");
      await page.locator('img[alt^="Logo de"]').first().waitFor();
      const verdict = await page.evaluate(() => {
        const img = document.querySelector('img[alt^="Logo de"]');
        const r = img.getBoundingClientRect();
        const hits = [];
        for (const el of document.querySelectorAll('svg[role="img"] circle, svg[role="img"] text')) {
          const q = el.getBoundingClientRect();
          if (q.width === 0) continue;
          if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) hits.push(el.tagName);
        }
        return { w: r.width, h: r.height, hits: hits.length };
      });
      notes.push(`v8-j4 logo en medidas: ${JSON.stringify(verdict)}`);
      assert(verdict.w <= 32 && verdict.h <= 32, `logo de ${verdict.w}×${verdict.h}`);
      assert(verdict.hits === 0, `el logo tapa ${verdict.hits} puntos/etiquetas del gráfico`);
    }],
  ]);

  // v8-K. Membresía: prueba, Demo, tarjeta, pagar, no renovar y volver a renovar
  {
    let initialDays = null;
    await caseSteps(browser, IPHONE, "v8k", [
      ["v8-k1. Panel: 'Prueba gratis · quedan N días' con N entre 85 y 90", async (page) => {
        initialDays = await trialDays(page);
        notes.push(`v8-k1 días de prueba al inicio: ${initialDays}`);
        assert(initialDays !== null && initialDays >= 85 && initialDays <= 90, `N = ${initialDays}`);
      }],
      ["v8-k2. Demo '+7 días' baja los días de prueba", async (page) => {
        await advanceDays(page, "+7 días");
        const after = await trialDays(page);
        notes.push(`v8-k2 días tras +7: ${after}`);
        assert(after !== null && after <= initialDays - 6, `antes ${initialDays}, después ${after}`);
      }],
      ["v8-k3. Ajustes → 'Administrar membresía' → guardar tarjeta 4242 → '•• 4242'", async (page) => {
        await goto(page, "/t/ajustes/");
        await page.getByRole("link", { name: /Administrar membresía/ }).click();
        await page.waitForURL(/\/t\/ajustes\/membresia\/$/);
        await page.getByLabel("Últimos 4 dígitos").fill("4242");
        await page.getByRole("button", { name: "Guardar tarjeta", exact: true }).click();
        await page.getByText("•• 4242").first().waitFor();
      }],
      ["v8-k4. 'Pagar ahora' → activa, historial con $19,99", async (page) => {
        await page.getByRole("button", { name: "Pagar ahora", exact: true }).click();
        await page.getByText("Activa", { exact: true }).first().waitFor();
        await page.locator("li", { hasText: "$19,99" }).first().waitFor();
      }],
      ["v8-k5. 'No renovar' → 'No se va a renovar' y 'Volver a renovar' lo revierte", async (page) => {
        await page.getByRole("button", { name: "No renovar", exact: true }).click();
        await page.getByText("No se va a renovar.").first().waitFor();
        await page.getByRole("button", { name: "Volver a renovar", exact: true }).click();
        await page.getByRole("button", { name: "No renovar", exact: true }).waitFor();
        assert((await page.getByText("No se va a renovar.").count()) === 0, "sigue 'No se va a renovar'");
      }],
    ]);
  }
  await caseSteps(browser, IPHONE, "v8k-venc", [
    ["v8-k6. Demo '+30 días' x4 → la prueba termina: Panel 'Tu membresía venció' y membresía 'Vencida'", async (page) => {
      await openPanel(page);
      for (let i = 0; i < 4; i++) await advanceDays(page, "+30 días");
      await goto(page, "/t/");
      await page.getByText("Tu membresía venció").first().waitFor();
      await goto(page, "/t/ajustes/membresia/");
      await page.getByText("Vencida", { exact: true }).first().waitFor();
    }],
  ]);

  // v8-L. Reagendar (cliente) con límite mensual, y cambio del límite en Ajustes del coach
  await caseSteps(browser, IPHONE, "v8l", [
    ["v8-l1. en /c/ Valeria ve 'Reagendar' en una sesión futura; en el formulario 'Te quedan 2 cambios este mes'", async (page) => {
      await setCutoff(page, "Sin límite"); // v11: que no dependa de la hora de la corrida
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      await page.getByRole("link", { name: "Reagendar", exact: true }).first().click();
      await page.waitForURL(/\/c\/agendar\/\?reagendar=/);
      await page.getByText(/Te quedan 2 cambios este mes/).first().waitFor();
    }],
    ["v8-l2. reagendar a otro espacio → 'Sesión reagendada.' y vuelve a Inicio", async (page) => {
      await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirmar cambio", exact: true }).click();
      await page.waitForURL(/\/c\/$/);
      await page.getByText("Sesión reagendada.").first().waitFor();
    }],
    ["v8-l3. segundo reagendado OK → 'Te queda 1 cambio este mes'", async (page) => {
      await page.getByRole("link", { name: "Reagendar", exact: true }).first().click();
      await page.waitForURL(/\/c\/agendar\/\?reagendar=/);
      await page.getByText(/Te queda 1 cambio este mes/).first().waitFor();
      await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").nth(1).click();
      await page.getByRole("button", { name: "Confirmar cambio", exact: true }).click();
      await page.waitForURL(/\/c\/$/);
      await page.getByText("Sesión reagendada.").first().waitFor();
    }],
    ["v8-l4. tercer reagendado → mensaje de límite con 'Se renueva el 1 de'", async (page) => {
      await page.getByRole("button", { name: "Reagendar", exact: true }).first().click();
      await page.getByText(/Ya reagendaste 2 sesiones este mes/).first().waitFor();
      await page.getByText(/Se renueva el 1 de/).first().waitFor();
    }],
    ["v8-l5. Ajustes del coach: reagendados en 0 → el cliente ve que su coach no permite reagendar", async (page) => {
      await goto(page, "/t/ajustes/");
      await page.locator("#reschedules").selectOption("0");
      await page.getByText("Límite actualizado").first().waitFor();
      await goto(page, "/c/");
      await page.getByRole("button", { name: "Reagendar", exact: true }).first().click();
      await page.getByText(/no permite reagendar desde la app/).first().waitFor();
    }],
    ["v8-l6. con 0 reagendados Valeria sigue con 'Te falta agendar 1 sesión' y 'Agendar' funciona", async (page) => {
      await goto(page, "/c/");
      await page.getByText(/Te falta agendar 1 sesión/).first().waitFor();
      await page.getByRole("link", { name: /Agendar/ }).first().click();
      await page.waitForURL(/\/c\/agendar\/$/);
      await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirmar sesión" }).click();
      await page.waitForURL(/\/c\/$/);
    }],
  ]);

  // v8-M. Paquete del cliente con precio nuevo (ver v8-c2) y tarjeta de cobro del cliente: se cubre en n-card/v8-c2

  // v8-N. Contraste AA (texto < 24 px) en las pantallas principales
  const CONTRAST_ROUTES = ["/", "/t/", "/t/agenda/", "/t/cobros/", "/t/ajustes/", "/c/", "/c/rutinas/", "/c/medidas/", "/c/paquete/"];
  await caseRun(browser, "v8-n1. contraste ≥ 4,5:1 en texto < 24 px de /, /t/, /t/agenda/, /t/cobros/, /t/ajustes/, /c/, /c/rutinas/, /c/medidas/, /c/paquete/", IPHONE, "v8n", async (page) => {
    const all = [];
    for (const r of CONTRAST_ROUTES) {
      await goto(page, r);
      await page.waitForLoadState("load");
      await page.waitForTimeout(500);
      const bad = await page.evaluate(contrastAudit);
      for (const b of bad) all.push({ route: r, ...b });
    }
    notes.push(`v8-n1 textos bajo 4,5:1: ${all.length}`);
    for (const b of all.slice(0, 40)) notes.push(`v8-n1 ${b.route} <${b.tag}> "${b.text}" ${b.px}px fg ${b.fg} bg ${b.bg} → ${b.ratio}:1`);
    assert(all.length === 0, `${all.length} textos bajo 4,5:1 (ver NOTE)`);
  });

  // v8-O. Voseo y tuteo: incluido en v7-g (routes ampliadas) y v8-a1 (textos de PRO/Free)

  // v8-Q. Desborde horizontal y zonas táctiles ≥ 44 px en la barra de 5 pestañas y pantallas nuevas (360 px)
  for (const path of ["/t/", "/t/agenda/", "/t/cobros/", "/t/ajustes/membresia/", `/t/progreso/?cliente=${VALERIA}`, "/t/ajustes/paquetes/", "/t/ajustes/personalizacion/", "/c/medidas/", "/c/paquete/", "/c/rutinas/", "/"]) {
    await caseRun(browser, `v8-q. ≥ 44 px y sin desborde a 360 px en ${path}`, W360, `q360${path}`, async (page) => {
      await goto(page, path);
      await page.waitForLoadState("load");
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const small = await page.evaluate(measureTargets);
      notes.push(`v8-q ${path} 360px: desborde ${over}px, ${small.length} < 44 px${small.length ? " → " + small.slice(0, 5).map((s) => `"${s.text}" (${s.h}px)`).join("; ") : ""}`);
      assert(over <= 0, `desborde +${over}px`);
      assert(small.length === 0, `${small.length} elementos < 44 px: ${small.slice(0, 5).map((s) => `"${s.text}" (${s.h}px)`).join("; ")}`);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // v9. Ronda corta de Diego (docs/DEMO_SPEC.md, sección "v9 — ronda corta de Diego")
  // ---------------------------------------------------------------------------------------------
  const CR_TODAY = crToday();
  const VAL_DAY = nextValeriaDay(CR_TODAY); // primer lunes/jueves con sesión de Valeria (igual que la semilla)
  const VAL_DAY2 = addISO(VAL_DAY, 1);
  const SINPE_CLIP = { permissions: ["clipboard-read", "clipboard-write"] };
  const sinpeEmptyDays = (page) =>
    page
      .getByRole("radiogroup", { name: "Día" })
      .getByRole("radio")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? "").filter((l) => /sin espacios|no atiende/.test(l)));
  const fabStyle = (page) =>
    page.getByRole("button", { name: "Agendar o pagar", exact: true }).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { image: cs.backgroundImage, color: cs.backgroundColor, shadow: cs.boxShadow };
    });
  const bodyText = (page) => page.locator("body").innerText();

  /** Coach: bloquea un rango desde la hoja "Bloquear días" de la agenda. */
  async function blockDaysFromAgenda(page, from, to, reason) {
    await goto(page, "/t/agenda/");
    await page.getByRole("button", { name: "Bloquear días", exact: true }).click();
    const dlg = page.getByRole("dialog", { name: "Bloquear días" });
    await dlg.getByLabel("Desde").fill(from);
    await dlg.getByLabel("Hasta").fill(to);
    if (reason) await dlg.getByLabel("Motivo (opcional)").fill(reason);
    await dlg.getByRole("button", { name: "Bloquear días", exact: true }).click();
    await dlg.waitFor({ state: "hidden" });
  }

  /** Cliente: sube el comprobante de prueba y lo envía (la hoja de SINPE ya tiene que estar abierta). */
  async function sendReceiptAsValeria(page) {
    await page.locator('input[type="file"][aria-label="Foto del comprobante"]').setInputFiles(SAMPLE_RECEIPT);
    const prev = page.getByAltText("Vista previa del comprobante");
    await prev.waitFor();
    assert(await prev.evaluate((i) => i.naturalWidth > 0), "la vista previa del comprobante no carga");
    await page.getByRole("button", { name: "Enviar comprobante", exact: true }).click();
    await page.getByText("esperando que Andrés lo confirme").waitFor();
  }

  // v9-1. Bloquear días
  const st = {};
  await caseSteps(browser, IPHONE, "v9-bloq", [
    ["v9-b0. Agendar del cliente: días sin espacios antes de bloquear", async (page) => {
      await goto(page, "/c/agendar/");
      await page.getByRole("radiogroup", { name: "Día" }).waitFor();
      st.antes = await sinpeEmptyDays(page);
      notes.push(`v9-b0 días sin espacios antes de bloquear: ${st.antes.length} (${VAL_DAY} y ${VAL_DAY2} son lunes y martes con sesión de Valeria)`);
    }],
    ["v9-b1. Bloquear días: rango de 2 días con motivo 'Vacaciones' y aviso de sesiones; la hoja se cierra", async (page) => {
      await goto(page, "/t/agenda/");
      await page.getByRole("button", { name: "Bloquear días", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Bloquear días" });
      await dlg.getByLabel("Desde").fill(VAL_DAY);
      await dlg.getByLabel("Hasta").fill(VAL_DAY2);
      await dlg.getByLabel("Motivo (opcional)").fill("Vacaciones");
      // v10: las de horario fijo se avisan aparte (se quitan solas).
      await dlg.getByRole("status").filter({ hasText: /Tenés (1 sesión|\d+ sesiones) esos días|horario fijo/ }).first().waitFor();
      await dlg.getByRole("button", { name: "Bloquear días", exact: true }).click();
      await dlg.waitFor({ state: "hidden" });
    }],
    ["v9-b2. la tira de la semana marca los 2 días como 'Bloqueado: Vacaciones' (con candado)", async (page) => {
      await goto(page, "/t/agenda/");
      let n = 0;
      for (let i = 0; i < 4; i++) {
        n = await page.locator('button[aria-label*="Bloqueado: Vacaciones"]').count();
        if (n >= 2) break;
        await page.getByRole("button", { name: "Semana siguiente" }).click();
      }
      assert(n === 2, `días 'Bloqueado: Vacaciones' en la tira: ${n} (se esperaban 2)`);
    }],
    ["v9-b3. Ajustes > Días bloqueados lista el 1 de enero como 'Feriado' y los días de Vacaciones", async (page) => {
      await goto(page, "/t/ajustes/bloqueos/");
      await page.getByText("Viernes 1 de enero", { exact: true }).waitFor();
      const t = await bodyText(page);
      assert(/Viernes 1 de enero\s+Feriado/.test(t), "no aparece 'Viernes 1 de enero' con 'Feriado'");
      assert(/Vacaciones/.test(t), "no aparece el bloqueo 'Vacaciones' en la lista");
    }],
    ["v9-b4. Mover una sesión del coach a un día bloqueado → toast 'Ese día está bloqueado.'", async (page) => {
      await goto(page, "/t/agenda/");
      await page.getByRole("button", { name: "Mover la sesión de Esteban Rojas" }).click();
      const dlg = page.getByRole("dialog", { name: "Mover sesión de Esteban Rojas" });
      await dlg.getByLabel("Fecha").fill(VAL_DAY);
      await dlg.getByRole("button", { name: "Mover sesión", exact: true }).click();
      await page.getByText("Ese día está bloqueado.", { exact: true }).waitFor();
    }],
    ["v9-b5. Agregar sesión del coach en un día bloqueado → toast 'Ese día está bloqueado.'", async (page) => {
      await goto(page, "/t/agenda/");
      await page.getByRole("button", { name: "Agregar sesión", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Agregar sesión" });
      await dlg.getByLabel("Cliente").selectOption(VALERIA);
      await dlg.getByLabel("Fecha").fill(VAL_DAY);
      await dlg.getByRole("button", { name: "Agendar sesión", exact: true }).click();
      await page.getByText("Ese día está bloqueado.", { exact: true }).waitFor();
    }],
    ["v9-b6. Agendar del cliente: el día bloqueado aparece como nuevo 'sin espacios' y no ofrece horas", async (page) => {
      await goto(page, "/c/agendar/");
      await page.getByRole("radiogroup", { name: "Día" }).waitFor();
      const despues = await sinpeEmptyDays(page);
      st.nuevos = despues.filter((l) => !st.antes.includes(l));
      assert(st.nuevos.length >= 1, `ningún día nuevo sin espacios tras bloquear (antes ${st.antes.length}, después ${despues.length})`);
      notes.push(`v9-b6 días bloqueados vistos por el cliente: ${st.nuevos.join(" | ")}`);
      await page.getByRole("radio", { name: st.nuevos[0], exact: true }).click();
      await page.getByText("Andrés no atiende ese día (Vacaciones).", { exact: true }).waitFor();
      assert((await page.getByRole("radiogroup", { name: "Espacios libres" }).count()) === 0, "el día bloqueado ofrece horas");
    }],
    ["v9-b7. Agendar del cliente en el día bloqueado dice 'Andrés no atiende ese día' con el motivo", async (page) => {
      const t = await bodyText(page);
      assert(/Andrés no atiende ese día \(Vacaciones\)/.test(t), "no aparece 'Andrés no atiende ese día (Vacaciones)'");
    }],
    ["v9-b8. Reagendar a un día bloqueado: no se puede elegir y 'Confirmar cambio' queda deshabilitado", async (page) => {
      await setCutoff(page, "Sin límite"); // v11: que no dependa de la hora de la corrida
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      // v10: la sesión automática del día bloqueado se quitó; si no queda ninguna para mover, se agenda una.
      if ((await page.locator('a[href*="reagendar="]').count()) === 0) {
        await goto(page, "/c/agendar/");
        await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first().click();
        await page.getByRole("button", { name: "Confirmar sesión" }).click();
        await page.waitForURL(/\/c\/$/);
      }
      const href = await page.locator('a[href*="reagendar="]').first().getAttribute("href");
      assert(href, "no hay enlace 'Reagendar' en Inicio");
      await page.goto(absUrl(href).href, { waitUntil: "load" });
      await page.getByRole("radiogroup", { name: "Día" }).waitFor();
      assert(st.nuevos?.length, "no hay día bloqueado de referencia (falló b6)");
      await page.getByRole("radio", { name: st.nuevos[0], exact: true }).click();
      await page.getByText("Andrés no atiende ese día (Vacaciones).", { exact: true }).waitFor();
      assert(await page.getByRole("button", { name: "Confirmar cambio", exact: true }).isDisabled(), "se puede confirmar el cambio a un día bloqueado");
    }],
    ["v9-b9. Desbloquear desde Ajustes devuelve los espacios al cliente", async (page) => {
      await goto(page, "/t/ajustes/bloqueos/");
      await page.getByRole("button", { name: /^Desbloquear / }).first().waitFor();
      for (let i = 0; i < 2; i++) await page.getByRole("button", { name: /^Desbloquear / }).first().click();
      await page.getByText("Viernes 1 de enero", { exact: true }).waitFor();
      const t = await bodyText(page);
      assert(!/Vacaciones/.test(t), "siguen los bloqueos de Vacaciones");
      assert(/Feriado/.test(t), "se quitó también el feriado del 1 de enero");
      // v10: al desbloquear vuelve la sesión automática y puede no quedar nada por agendar: se miran los días al reagendar.
      await goto(page, "/c/");
      const href = await page.locator('a[href*="reagendar="]').first().getAttribute("href");
      await page.goto(absUrl(href).href, { waitUntil: "load" });
      await page.getByRole("radiogroup", { name: "Día" }).waitFor();
      const despues = await sinpeEmptyDays(page);
      assert(st.nuevos?.length && st.nuevos.every((l) => !despues.includes(l)), "tras desbloquear siguen sin espacios los días");
    }],
  ]);

  // v9-2. Rutinas del coach con el estilo del cliente
  await caseSteps(browser, IPHONE, "v9-rut", [
    ["v9-r1. /t/rutinas/: tarjetas con 'Editar', 'Asignar', 'Borrar' como texto y chip 'Superserie'", async (page) => {
      await goto(page, "/t/rutinas/");
      await page.getByText("Crear plan nuevo").first().waitFor();
      for (const t of ["Tren superior A", "Superserie", "Editar", "Asignar", "Borrar"]) {
        assert((await page.getByText(t, { exact: true }).count()) > 0, `falta '${t}' en Rutinas del coach`);
      }
    }],
    ["v9-r2. detalle de Valeria: 'Tren superior A' con chip 'Superserie'; al abrirla aparece 'Superserie A'", async (page) => {
      await goto(page, `/t/cliente/?id=${VALERIA}`);
      await page.getByRole("button", { name: /Tren superior A/ }).first().click();
      await page.getByText("Superserie A", { exact: false }).first().waitFor();
    }],
    ["v9-r3. editor: 'Bajar' el primer ejercicio, 'Guardar rutina' → /c/rutinas/ conserva el orden", async (page) => {
      await goto(page, `/t/cliente/?id=${VALERIA}`);
      await page.getByRole("link", { name: "Editar", exact: true }).first().click();
      await page.waitForURL(/\/t\/rutina\//);
      const bajar = page.getByRole("button", { name: /^Bajar / }).first();
      const label = await bajar.getAttribute("aria-label");
      const primero = label.replace(/^Bajar /, "");
      await bajar.click();
      await page.getByRole("button", { name: "Guardar rutina", exact: true }).click();
      await page.waitForTimeout(800);
      await goto(page, "/c/rutinas/");
      const t = await bodyText(page);
      const iPrimero = t.indexOf(primero);
      const iJalon = t.indexOf("Jalón al pecho");
      assert(iPrimero >= 0 && iJalon >= 0 && iJalon < iPrimero, `orden tras guardar: "${primero}" debería ir después de "Jalón al pecho"`);
    }],
  ]);

  // v9-3. SINPE de solo lectura, copiar y comprobante
  await caseSteps(browser, IPHONE, "v9-sinpe", [
    ["v9-s1. /c/ajustes/ no tiene ningún campo de número SINPE", async (page) => {
      await goto(page, "/c/ajustes/");
      await page.getByText("Mi paquete").first().waitFor();
      assert((await page.locator("input, select, textarea").count()) === 0, "hay campos editables en Ajustes del cliente");
    }],
    ["v9-s2. Pagar por SINPE: número del coach, 'Copiar número' y 'Copiar monto' escriben en el portapapeles", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
      await page.getByRole("button", { name: "Copiar número", exact: true }).waitFor();
      const t = await bodyText(page);
      assert(t.includes("8888-0000"), "no se ve el número SINPE del coach");
      assert(/SINPE Móvil de Andrés/.test(t), "no se ve 'SINPE Móvil de <coach>'");
      await page.getByRole("button", { name: "Copiar número", exact: true }).click();
      await page.getByText("Número copiado", { exact: true }).waitFor();
      const numero = await page.evaluate(() => navigator.clipboard.readText());
      assert(numero.replace(/\D/g, "") === "88880000", `portapapeles = "${numero}", se esperaba el número del coach`);
      await page.getByRole("button", { name: "Copiar monto", exact: true }).click();
      await page.getByText("Monto copiado", { exact: true }).waitFor();
      const monto = await page.evaluate(() => navigator.clipboard.readText());
      assert(monto === "45000", `portapapeles del monto = "${monto}", se esperaba 45000`);
    }],
    ["v9-s3. comprobante PNG → vista previa → 'Enviar comprobante' → 'esperando que Andrés lo confirme' con miniatura", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
      await sendReceiptAsValeria(page);
      const thumb = page.getByAltText("Comprobante que enviaste");
      await thumb.waitFor();
      assert(await thumb.evaluate((i) => i.naturalWidth > 0), "la miniatura del comprobante enviado no carga");
      assert(!/Ref\./.test(await bodyText(page)), "se muestra 'Ref.' vacía sin referencia");
    }],
    ["v9-s4. Coach: la miniatura abre el visor 'Comprobante de SINPE de Valeria Mora' y Confirmar lo acredita", async (page) => {
      await goto(page, "/t/");
      await page.getByRole("button", { name: "Ver comprobante de Valeria Mora" }).click();
      const dlg = page.getByRole("dialog", { name: "Comprobante de Valeria Mora" });
      await dlg.waitFor();
      const img = dlg.getByAltText("Comprobante de SINPE de Valeria Mora");
      await img.waitFor();
      assert(await img.evaluate((i) => i.naturalWidth > 0), "el visor no carga el comprobante");
      await dlg.getByRole("button", { name: "Confirmar", exact: true }).click();
      await page.getByText("SINPE de Valeria Mora confirmado", { exact: true }).waitFor();
      assert((await page.getByRole("button", { name: "Ver comprobante de Valeria Mora" }).count()) === 0, "Valeria sigue en 'SINPE por confirmar'");
    }],
    ["v9-s5. comprobante de la semilla (José Pablo) carga como imagen (naturalWidth > 0)", async (page) => {
      await goto(page, "/t/");
      const img = page.getByRole("button", { name: "Ver comprobante de José Pablo Vargas" }).locator("img");
      await img.waitFor();
      assert(await img.evaluate((i) => i.complete && i.naturalWidth > 0), "el comprobante de José Pablo no carga");
    }],
  ], SINPE_CLIP);

  await caseSteps(browser, IPHONE, "v9-nollego", [
    ["v9-n1. 'No llegó' del coach quita la miniatura y el SINPE de la lista", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
      await sendReceiptAsValeria(page);
      await goto(page, "/t/");
      // "No llegó" está fuera de la fila de Confirmar: se busca el contenedor que tiene el nombre y ambos botones.
      const tarjeta = page
        .locator("div")
        .filter({ has: page.getByText("Valeria Mora", { exact: true }) })
        .filter({ has: page.getByRole("button", { name: "No llegó", exact: true }) })
        .last();
      await tarjeta.getByRole("button", { name: "No llegó", exact: true }).click();
      await page.getByText("Marcaste que el SINPE no llegó", { exact: true }).waitFor();
      assert((await page.getByRole("button", { name: "Ver comprobante de Valeria Mora" }).count()) === 0, "queda la miniatura de Valeria");
    }],
  ]);

  await caseSteps(browser, IPHONE, "v9-extra", [
    ["v9-x1. Sesión extra por SINPE: 'Sumar 1' → 'SINPE' → comprobante → 'Enviar comprobante' → aviso", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Sumar 1", exact: true }).click();
      await page.getByRole("button", { name: "SINPE", exact: true }).click();
      await page.locator('input[type="file"][aria-label="Foto del comprobante"]').setInputFiles(SAMPLE_RECEIPT);
      await page.getByAltText("Vista previa del comprobante").waitFor();
      await page.getByRole("button", { name: "Enviar comprobante", exact: true }).click();
      await page.getByText("Listo. Andrés va a confirmar tu SINPE.", { exact: true }).waitFor();
    }],
    ["v9-x2. el coach confirma → la sesión se suma (contador del cliente pasa de 8 a 9)", async (page) => {
      await goto(page, "/t/");
      await page.getByRole("button", { name: "Ver comprobante de Valeria Mora" }).click();
      await page.getByRole("dialog", { name: "Comprobante de Valeria Mora" }).getByRole("button", { name: "Confirmar", exact: true }).click();
      await page.getByText("SINPE de Valeria Mora confirmado", { exact: true }).waitFor();
      await goto(page, "/c/paquete/");
      await page.getByText(/de 9 sesiones/).first().waitFor();
    }],
  ]);

  // v9-4. Mediciones que registra el coach
  await caseSteps(browser, IPHONE, "v9-med", [
    ["v9-m1. Registrar medición con peso 71,8 (coma) → 'Medición guardada' → el valor grande muestra 71,8 kg", async (page) => {
      await goto(page, `/t/cliente/?id=${VALERIA}`);
      await page.getByRole("button", { name: "Registrar medición", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Registrar medición" });
      await dlg.getByLabel("Peso (kg)").fill("71,8");
      await dlg.getByRole("button", { name: "Guardar", exact: true }).click();
      await page.getByText("Medición guardada", { exact: true }).waitFor();
      assert(/71,8\s*kg/.test(await bodyText(page)), "el valor grande del coach no muestra 71,8 kg");
    }],
    ["v9-m2. /c/medidas/ del cliente muestra 71,8", async (page) => {
      await goto(page, "/c/medidas/");
      assert((await bodyText(page)).includes("71,8"), "/c/medidas/ no muestra 71,8");
    }],
    ["v9-m3. borrar la medición de hoy → la última vuelve a 72,4 kg (spec v9 punto 5)", async (page) => {
      await goto(page, `/t/cliente/?id=${VALERIA}`);
      await page.getByRole("button", { name: /^Borrar medición del/ }).first().click();
      await page.locator("li", { hasText: "¿Borrar esta medición?" }).getByRole("button", { name: "Sí, borrar", exact: true }).click();
      await page.getByText("Medición borrada", { exact: true }).waitFor();
      const t = await bodyText(page);
      const m = t.match(/Última medición · [^\n]+\n[^\n]*?([\d.,]+)\s*kg/);
      notes.push(`v9-m3 última medición tras borrar: ${m ? m[1] + " kg" : "no encontrada"}`);
      assert(/72,4\s*kg/.test(t), `tras borrar, la última medición no vuelve a 72,4 kg (ver NOTE)`);
    }],
  ]);

  // v9-5. Botón "+" con el color del coach
  await caseSteps(browser, IPHONE, "v9-plus", [
    ["v9-p1. '+' por defecto: fondo turquesa rgb(28, 201, 198), sin ámbar, con sombra", async (page) => {
      await goto(page, "/c/");
      const s = await fabStyle(page);
      notes.push(`v9-p1 '+' por defecto: ${JSON.stringify(s)}`);
      assert(/rgb\(28, 201, 198\)/.test(s.image + " " + s.color), `el '+' no lleva turquesa rgb(28, 201, 198): ${JSON.stringify(s)}`);
      assert(!/246, 199, 102|255, 179, 122/.test(s.image + " " + s.color), "el '+' lleva ámbar");
      assert(s.shadow && s.shadow !== "none", "el '+' no tiene box-shadow");
    }],
    ["v9-p2. coach eligió Violeta → '+' con rgb(183, 156, 255) y sin turquesa", async (page) => {
      await goto(page, "/t/ajustes/personalizacion/");
      await page.locator('[aria-label="Violeta"]').first().click();
      await page.getByRole("button", { name: "Guardar", exact: true }).click();
      await page.getByText("Personalización guardada").first().waitFor();
      await goto(page, "/c/");
      const s = await fabStyle(page);
      notes.push(`v9-p2 '+' con Violeta: ${JSON.stringify(s)}`);
      assert(/rgb\(183, 156, 255\)/.test(s.image + " " + s.color), `el '+' no usa Violeta: ${JSON.stringify(s)}`);
      assert(!/rgb\(28, 201, 198\)/.test(s.image + " " + s.color), "el '+' sigue turquesa con Violeta");
      assert(s.shadow && s.shadow !== "none", "el '+' no tiene box-shadow");
    }],
  ]);

  // v9-6. Voseo en textos nuevos (toasts y copy de las pantallas nuevas)
  {
    const nuevos = [
      "Ese día está bloqueado.", "Días bloqueados", "Día bloqueado", "Día desbloqueado", "Medición guardada", "Medición borrada",
      "Número copiado", "Monto copiado", "Listo. Andrés va a confirmar tu SINPE.", "Marcaste que el SINPE no llegó",
      "SINPE de Valeria Mora confirmado", "Tenés 1 sesión esos días; movela o cancelala.", "Tenés 2 sesiones esos días; movelas o cancelalas.",
      "Sin espacios este día. Probá con otro.", "Esos días tus clientes no ven espacios para agendar ni reagendar.",
    ];
    results.push({ name: "v9-v. voseo en textos nuevos (toasts y copy)", ok: nuevos.every((t) => !VOSEO_RE.test(t)) });
    const hits = nuevos.filter((t) => { VOSEO_RE.lastIndex = 0; return VOSEO_RE.test(t); });
    VOSEO_RE.lastIndex = 0;
    console.log(`${hits.length === 0 ? "PASS" : "FAIL"} v9-v. voseo en textos nuevos (toasts y copy)${hits.length ? `: ${hits.join(" | ")}` : ""}`);
  }

  // v9-7. Contraste AA en pantallas nuevas (misma auditoría que v8-n1)
  await caseRun(browser, "v9-c. contraste ≥ 4,5:1 en SINPE, agenda con día bloqueado, bloqueos, rutinas del coach y detalle con medidas", IPHONE, "v9c", async (page) => {
    const all = [];
    const audit = async (label) => {
      await page.waitForTimeout(500);
      for (const b of await page.evaluate(contrastAudit)) all.push({ route: label, ...b });
    };
    await goto(page, "/c/paquete/");
    await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
    await audit("/c/paquete/ SINPE");
    await blockDaysFromAgenda(page, VAL_DAY, VAL_DAY2, "Vacaciones");
    await goto(page, "/t/agenda/");
    await audit("/t/agenda/ día bloqueado");
    await goto(page, "/t/ajustes/bloqueos/");
    await audit("/t/ajustes/bloqueos/");
    await goto(page, "/t/rutinas/");
    await audit("/t/rutinas/");
    await goto(page, `/t/cliente/?id=${VALERIA}`);
    await audit("/t/cliente/ con medidas");
    notes.push(`v9-c textos bajo 4,5:1: ${all.length}`);
    for (const b of all.slice(0, 30)) notes.push(`v9-c ${b.route} <${b.tag}> "${b.text}" ${b.px}px fg ${b.fg} bg ${b.bg} → ${b.ratio}:1`);
    assert(all.length === 0, `${all.length} textos bajo 4,5:1 (ver NOTE)`);
  });

  // v9-8. Desborde horizontal y zonas táctiles ≥ 44 px en pantallas nuevas (360 y 390 px)
  const V9_SCREENS = [
    ["/t/ajustes/bloqueos/", "/t/ajustes/bloqueos/", null],
    ["/t/rutinas/", "/t/rutinas/", null],
    ["/t/cliente/ con medidas", `/t/cliente/?id=${VALERIA}`, null],
    ["/t/favoritas/ de Valeria", `/t/favoritas/?cliente=${VALERIA}`, null],
    ["/c/paquete/ SINPE", "/c/paquete/", async (page) => page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click()],
    ["/t/agenda/ con hoja Bloquear días", "/t/agenda/", async (page) => page.getByRole("button", { name: "Bloquear días", exact: true }).click()],
  ];
  for (const [w, dev] of [["360", W360], ["390", IPHONE]]) {
    for (const [name, path, pre] of V9_SCREENS) {
      await caseRun(browser, `v9-d. sin desborde y ≥ 44 px a ${w} px en ${name}`, dev, `v9d${w}${path}`, async (page) => {
        await goto(page, path);
        if (pre) await pre(page);
        await page.waitForTimeout(400);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const small = await page.evaluate(measureTargets);
        notes.push(`v9-d ${name} ${w}px: desborde ${over}px, ${small.length} < 44 px${small.length ? " → " + small.slice(0, 5).map((s) => `"${s.text}" (${s.h}px)`).join("; ") : ""}`);
        assert(over <= 0, `desborde +${over}px`);
        assert(small.length === 0, `${small.length} elementos < 44 px: ${small.slice(0, 5).map((s) => `"${s.text}" (${s.h}px)`).join("; ")}`);
      });
    }
  }

  // v9-9. Título de la sesión de Hoy en el Inicio de Valeria (investigación, no es un check de la spec)
  await caseRun(browser, "v9-hoy. título de la sesión de Hoy en /c/ (nota)", IPHONE, "v9hoy", async (page) => {
    await goto(page, "/c/");
    const sinRutina = (await page.getByText("Sesión", { exact: true }).count()) > 0;
    notes.push(`v9-hoy día CR ${CR_TODAY}: título genérico 'Sesión' en Hoy = ${sinRutina}. Causa: la semilla asigna rutina por día de la semana (Valeria: lunes y jueves) y la sesión de hoy (viernes) no tiene rutina.`);
  });

  // ---------------------------------------------------------------------------------------------
  // v10. Portada con logo grande, horarios fijos (agendan solos), ícono blanco
  // ---------------------------------------------------------------------------------------------
  for (const [w, dev] of [["360", W360], ["390", IPHONE]]) {
    await caseRun(browser, `v10-p. portada a ${w} px: logo grande y centrado, arriba del slogan`, dev, `v10p${w}`, async (page) => {
      await goto(page, "/");
      const logo = await page.getByRole("img", { name: "Flexivo" }).first().boundingBox();
      const title = await page.getByRole("heading", { name: /Entrená/ }).boundingBox();
      const width = page.viewportSize().width;
      const off = logo.x + logo.width / 2 - width / 2;
      notes.push(`v10-p ${w}px: logo ${Math.round(logo.width)}×${Math.round(logo.height)} en y=${Math.round(logo.y)}, desvío ${off.toFixed(1)} px`);
      assert(Math.abs(off) <= 20, `logo descentrado ${off} px`);
      assert(logo.width >= 200, `logo de ${logo.width} px de ancho`);
      assert(logo.y + logo.height <= title.y, "el logo no queda arriba del slogan");
      assert((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, "desborde horizontal");
    });
  }

  /** Primer día laborable después de hoy (no domingo ni 1 de enero) y su nombre en la app. */
  let fixDay = addISO(CR_TODAY, 1);
  while (new Date(`${fixDay}T12:00:00Z`).getUTCDay() === 0 || fixDay.endsWith("-01-01")) fixDay = addISO(fixDay, 1);
  const fixWd = new Date(`${fixDay}T12:00:00Z`).getUTCDay();
  const fixShort = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][fixWd];
  const fixLong = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][fixWd];
  const fixLabel = `${fixLong} · 5:30 p. m.`;
  const offers530 = async (page) => {
    await goto(page, "/c/agendar/");
    await page.getByRole("radiogroup", { name: "Día" }).getByRole("radio", { name: new RegExp(`^${fixShort} ${Number(fixDay.slice(8))} de `) }).click();
    return page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio", { name: /5:30 p\. m\./ }).count();
  };
  const reserve = async (page, clientId, day, time) => {
    await goto(page, `/t/cliente/?id=${clientId}`);
    await page.getByRole("button", { name: "Reservar horario", exact: true }).click();
    const dlg = page.getByRole("dialog", { name: "Reservar horario" });
    await dlg.getByText("Se agenda solo cada semana mientras tenga paquete.", { exact: false }).waitFor();
    await dlg.getByRole("button", { name: day, exact: true }).click();
    await dlg.getByRole("button", { name: time, exact: true }).click();
    await dlg.getByRole("button", { name: "Guardar", exact: true }).click();
  };

  await caseSteps(browser, IPHONE, "v10-fijo", [
    ["v10-f1. otra clienta (Valeria) ve las 5:30 p. m. libres antes de reservar", async (page) => {
      assert((await offers530(page)) === 1, `no ofrece 5:30 p. m. el ${fixDay}`);
    }],
    ["v10-f2. el coach reserva un horario fijo para Lucía y aparece en la lista", async (page) => {
      await reserve(page, "client_lucia", fixShort, "5:30 p. m.");
      await page.getByText("Horario fijo reservado", { exact: true }).waitFor();
      await page.getByRole("button", { name: `Quitar ${fixLabel}`, exact: true }).waitFor();
    }],
    ["v10-f3. ese horario desaparece de /c/agendar/ de Valeria", async (page) => {
      assert((await offers530(page)) === 0, "Valeria todavía ve las 5:30 p. m.");
    }],
    ["v10-f4. agenda: 'Fijo · Lucía' (sin paquete vigente no se agenda); Ajustes → Horarios fijos la lista", async (page) => {
      await goto(page, `/t/agenda/?dia=${fixDay}`);
      const row = page.locator("li[data-fixed]", { hasText: "Fijo · Lucía" });
      await row.waitFor();
      assert((await row.getByRole("button").count()) === 0, "la fila fija tiene acciones");
      await goto(page, "/t/ajustes/");
      await page.getByRole("link", { name: /Horarios fijos/ }).click();
      await page.waitForURL(/\/t\/ajustes\/horarios-fijos\/$/);
      for (const t of ["Lucía Campos", "Valeria Mora", "Daniel Quesada", fixLong]) await page.getByText(t, { exact: true }).first().waitFor();
    }],
    ["v10-f5. quitar (con confirmación) devuelve el horario a Valeria", async (page) => {
      await goto(page, "/t/cliente/?id=client_lucia");
      await page.getByRole("button", { name: `Quitar ${fixLabel}`, exact: true }).click();
      await page.getByRole("dialog", { name: "Quitar horario fijo" }).getByRole("button", { name: "Sí, quitar", exact: true }).click();
      await page.getByText("Horario fijo quitado", { exact: true }).waitFor();
      assert((await offers530(page)) === 1, "las 5:30 p. m. no volvieron");
    }],
    ["v10-f6. máximo y choque: toasts 'ya es fijo de' y 'hasta 2 horarios fijos'", async (page) => {
      await reserve(page, "client_lucia", "Mar", "7:30 a. m.");
      await page.getByText("Ese horario ya es fijo de Daniel.", { exact: true }).waitFor();
      await reserve(page, VALERIA, "Sáb", "4:00 p. m.");
      await page.getByText(/Valeria puede tener hasta 2 horarios fijos/).waitFor();
    }],
  ]);

  await caseSteps(browser, IPHONE, "v10-cli", [
    ["v10-c1. Inicio de Valeria: 'Tu horario fijo: Lun y Jue · 6:00 a. m. (se agenda solo)' y sesión con etiqueta 'Fijo'", async (page) => {
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      const t = await bodyText(page);
      assert(/Tu horario fijo:\s*Lun y Jue · 6:00 a\. m\.\s*\(se agenda solo\)/.test(t), "falta la línea del horario fijo");
      assert((await page.locator("ol > li", { hasText: "Fijo" }).count()) > 0, "ninguna sesión con etiqueta 'Fijo'");
    }],
    ["v10-c2. Agendar: su espacio va primero con 'Tu horario fijo'", async (page) => {
      await goto(page, "/c/agendar/");
      const first = page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first();
      assert(/Tu horario fijo\s*6:00 a\. m\./.test(await first.innerText()), `primer espacio: ${await first.innerText()}`);
    }],
    ["v10-c3. reserva para Andrea: se agenda sola y la agenda muestra la etiqueta 'Fijo'", async (page) => {
      await reserve(page, "client_andrea", fixShort, "5:30 p. m.");
      await page.getByText("Horario fijo reservado", { exact: true }).waitFor();
      await goto(page, `/t/agenda/?dia=${fixDay}`);
      const row = page.locator("ol > li:not([data-fixed])", { hasText: "Andrea" }).filter({ hasText: /5:30/ });
      await row.first().waitFor();
      await row.first().getByText("Fijo", { exact: true }).waitFor();
      assert((await page.locator("li[data-fixed]", { hasText: "Andrea" }).count()) === 0, "queda la fila tenue además de la sesión");
    }],
  ]);

  await caseSteps(browser, IPHONE, "v10-faltas", [
    ["v10-s1. Panel y Notificaciones: 'Mariana faltó 2 veces seguidas a su horario fijo' con 'Quitar horario fijo' y 'Mantener'", async (page) => {
      for (const path of ["/t/notificaciones/", "/t/"]) {
        await goto(page, path);
        await page.getByText(/Mariana faltó 2 veces seguidas a su horario fijo \(.{3} 9:00 a\. m\.\)/).first().waitFor();
        await page.getByRole("button", { name: "Mantener", exact: true }).waitFor();
      }
    }],
    ["v10-s2. 'Quitar horario fijo' (con confirmación) → toast, desaparece la tarjeta y queda sin horario fijo", async (page) => {
      await page.getByRole("button", { name: "Quitar horario fijo", exact: true }).click();
      await page.getByRole("dialog", { name: "Quitar horario fijo" }).getByRole("button", { name: "Sí, quitar", exact: true }).click();
      await page.getByText("Listo. Mariana ahora agenda por su cuenta.", { exact: true }).waitFor();
      assert((await page.getByText(/faltó 2 veces seguidas/).count()) === 0, "la tarjeta sigue en el Panel");
      await goto(page, "/t/cliente/?id=client_mariana");
      await page.getByText("No tiene un horario fijo", { exact: false }).waitFor();
    }],
  ]);

  await caseRun(browser, "v10-d. sin desborde y ≥ 44 px a 360 px con la sugerencia en Panel y detalle", W360, "v10sug", async (page) => {
    for (const path of ["/t/", "/t/cliente/?id=client_mariana", "/t/notificaciones/"]) {
      await goto(page, path);
      await page.getByRole("button", { name: "Mantener", exact: true }).waitFor();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const small = await page.evaluate(measureTargets);
      assert(over <= 0, `${path}: desborde +${over}px`);
      assert(small.length === 0, `${path}: ${small.slice(0, 5).map((s) => `"${s.text}" (${s.h}px)`).join("; ")}`);
    }
  });

  await caseRun(browser, "v10-m. manifest: íconos con fondo blanco (píxel (2,2) del PNG de 192)", IPHONE, "v10m", async (page) => {
    await goto(page, "/");
    const m = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
    const icon = m.icons.find((i) => i.sizes === "192x192");
    const px = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      return [...g.getImageData(2, 2, 1, 1).data];
    }, absUrl(icon.src).href);
    assert(px.join() === "255,255,255,255", `píxel (2,2) = ${px}`);
  });

  for (const [w, dev] of [["360", W360], ["390", IPHONE]]) {
    for (const [name, path, pre] of [
      ["/t/ajustes/horarios-fijos/", "/t/ajustes/horarios-fijos/", null],
      ["detalle con hoja Reservar horario", `/t/cliente/?id=${VALERIA}`, (page) => page.getByRole("button", { name: "Reservar horario", exact: true }).click()],
      ["/c/agendar/ con horario fijo", "/c/agendar/", null],
    ]) {
      await caseRun(browser, `v10-d. sin desborde y ≥ 44 px a ${w} px en ${name}`, dev, `v10d${w}${path}`, async (page) => {
        await goto(page, path);
        if (pre) await pre(page);
        await page.waitForTimeout(400);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const small = await page.evaluate(measureTargets);
        assert(over <= 0, `desborde +${over}px`);
        assert(small.length === 0, `${small.length} elementos < 44 px: ${small.slice(0, 5).map((s) => `"${s.text}" (${s.h}px)`).join("; ")}`);
      });
    }
  }

  // ---------------------------------------------------------------------------------------------
  // v11. Tiempo límite para reagendar. La hora se congela a las 05:00: la sesión de hoy de Valeria
  // (6:00) queda a 1 h y la siguiente (otro día) a 25 h o más, sin importar la hora real.
  // ---------------------------------------------------------------------------------------------
  const row = (page, text) => page.locator("li").filter({ hasText: text });
  const noOverflow = async (page) => {
    assert((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, "desborde horizontal");
    const small = await page.evaluate(measureTargets);
    assert(small.length === 0, `elementos < 44 px: ${small.slice(0, 5).map((x) => `"${x.text}" (${x.h}px)`).join("; ")}`);
  };
  const checkWhatsapp = async (scope) => {
    const link = scope.getByRole("link", { name: "Escribirle a Andrés", exact: true });
    await link.waitFor();
    const url = new URL(await link.getAttribute("href"));
    assert(url.origin + url.pathname === "https://wa.me/50688880000", `enlace ${url.href}`);
    const text = url.searchParams.get("text");
    assert(/^Hola Andrés, tengo un imprevisto con mi sesión del \S+ \d+ a las 6:00 a\. m\.$/.test(text), `mensaje: ${text}`);
    assert((await link.getAttribute("target")) === "_blank", "falta target _blank");
    assert((await link.getAttribute("rel")) === "noopener", "falta rel noopener");
  };
  const REASON = "Ya no podés reagendar esta sesión: Andrés pide hacerlo con al menos 12 horas de anticipación.";

  await caseSteps(browser, IPHONE, "v11", [
    ["v11-1. Ajustes: 'Límite para reagendar' en 12 horas por defecto, con ayuda; se cambia y queda guardado", async (page) => {
      await goto(page, "/t/ajustes/");
      const item = page.getByRole("button", { name: /Límite para reagendar/ });
      await item.getByText("12 horas", { exact: true }).waitFor();
      await item.getByText("Pasado este tiempo, tus clientes no pueden mover la sesión desde la app.").waitFor();
      await item.click();
      const group = page.getByRole("group", { name: "Límite para reagendar" });
      assert((await group.getByRole("button").allInnerTexts()).join("|") === "Sin límite|2 horas|4 horas|6 horas|12 horas|24 horas|48 horas", "opciones distintas");
      await noOverflow(page);
      await setCutoff(page, "24 horas");
      await page.reload({ waitUntil: "load" });
      await item.getByText("24 horas", { exact: true }).waitFor();
      await setCutoff(page, "12 horas");
      await item.getByText("12 horas", { exact: true }).waitFor();
    }],
    ["v11-2. a las 05:00 la sesión de hoy muestra el motivo y 'Escribirle a Andrés' (wa.me); la lejana dice 'Podés moverla hasta el…'", async (page) => {
      await openPanel(page);
      await freezeAt(page, "05:00");
      await goto(page, "/c/");
      const today = row(page, "Hoy");
      assert((await today.getByRole("link", { name: "Reagendar", exact: true }).count()) === 0, "la sesión de hoy todavía se puede mover");
      await today.getByRole("button", { name: "Reagendar", exact: true }).click();
      await today.getByText(REASON, { exact: false }).waitFor();
      await checkWhatsapp(today);
      const far = page.locator("li").filter({ has: page.getByRole("link", { name: "Reagendar", exact: true }) }).first();
      await far.getByText(/Podés moverla hasta el (lun|mar|mié|jue|vie|sáb|dom) \d+, 6:00 p\. m\./).waitFor();
      await noOverflow(page);
    }],
    ["v11-3. /c/agendar/?reagendar= de la sesión de hoy: motivo y WhatsApp, sin horarios para elegir", async (page) => {
      const id = await page.evaluate((date) => {
        const { state } = JSON.parse(localStorage.getItem("flexivo-demo-v11"));
        return state.sessions.find((x) => x.clientId === "client_valeria" && x.date === date && x.attendance === "sin_marcar").id;
      }, CR_TODAY);
      await goto(page, `/c/agendar/?reagendar=${id}`);
      await page.getByText(REASON, { exact: false }).waitFor();
      await checkWhatsapp(page);
      assert((await page.getByRole("radiogroup").count()) === 0, "ofrece horarios");
      await noOverflow(page);
    }],
    ["v11-4. 'Sin límite': la sesión de hoy (a 1 h) se puede reagendar", async (page) => {
      await setCutoff(page, "Sin límite");
      await goto(page, "/c/");
      const today = row(page, "Hoy");
      await today.getByText(/Podés moverla hasta el .*, 6:00 a\. m\./).waitFor();
      await today.getByRole("link", { name: "Reagendar", exact: true }).click();
      await page.waitForURL(/\/c\/agendar\/\?reagendar=/);
      await page.getByText(/Te quedan 2 cambios este mes/).first().waitFor();
      await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirmar cambio", exact: true }).click();
      await page.waitForURL(/\/c\/$/);
      await page.getByText("Sesión reagendada.").first().waitFor();
    }],
  ]);

  // w. Consola, página y HTTP ≥ 400
  // Ruido conocido: el prefetch de Next sin red y el favicon no cuentan (el sitio no define favicon.ico).
  const real = allErrors.filter((e) => !/favicon/i.test(e));
  const favicon = allErrors.length - real.length;
  if (favicon) notes.push(`w: ${favicon} 404 de favicon ignorados`);
  results.push({ name: "w. sin pageerror, console.error ni HTTP ≥ 400", ok: real.length === 0 });
  console.log(`${real.length === 0 ? "PASS" : "FAIL"} w. sin pageerror, console.error ni HTTP ≥ 400${real.length ? ` (${real.length})` : ""}`);
  for (const e of real) console.log(`   - ${e}`);

  // YouTube: ninguna request fuera del caso o (que solo toca 'Ver video')
  const stray = ytRequests.filter((r) => r.label !== "o");
  results.push({ name: "x. ninguna request a YouTube fuera de 'Ver video'", ok: stray.length === 0 });
  console.log(`${stray.length === 0 ? "PASS" : "FAIL"} x. ninguna request a YouTube fuera de 'Ver video'${stray.length ? ` (${stray.length})` : ""}`);
  for (const n of notes) console.log(`NOTE ${n}`);
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\nRESUMEN: ${passed} PASS, ${failed} FAIL`);
process.exit(failed > 0 ? 1 : 0);
