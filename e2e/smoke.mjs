// E2E de PayCoach (v3): todo corre en el navegador, contra el sitio estático.
// Uso: BASE_URL=http://localhost:3400/PayCoach node e2e/smoke.mjs
// Cada caso usa un contexto nuevo (localStorage limpio) y imprime PASS/FAIL. Exit 1 si algo falla.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("/opt/node-tools/node_modules/playwright");

const BASE = (process.env.BASE_URL ?? "http://localhost:3400/PayCoach").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const IPHONE = devices["iPhone 13"];
const PIXEL = devices["Pixel 7"];

const results = [];
const allErrors = []; // {label, text}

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

/** Caso con contexto nuevo (localStorage limpio). Los errores de consola se juntan para el caso o. */
async function caseRun(browser, name, device, label, fn) {
  const ctx = await browser.newContext({ ...device });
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
async function caseSteps(browser, device, label, steps) {
  const ctx = await browser.newContext({ ...device });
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

/** Portada → chooser de coach → "Entrar como X" → panel. */
async function login(page, first) {
  await goto(page, "/coach/");
  await page.getByRole("button", { name: `Entrar como ${first}` }).click();
  await page.waitForURL("**/t/");
  await page.getByText("Cobrado en").first().waitFor();
}

async function openPanel(page) {
  await goto(page, "/t/");
  await page.getByText("Cobrado en").first().waitFor();
}

/** Abre la hoja "Demo" (solo existe en el panel, el portal, la portada y la bandeja). */
async function openDemo(page) {
  await page.getByRole("button", { name: "Demo", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Avanzar 1 día" }).waitFor();
}

const demoDialog = (page) => page.getByRole("dialog");

async function closeDemo(page) {
  await demoDialog(page).getByRole("button", { name: "Cerrar" }).click();
  await demoDialog(page).waitFor({ state: "hidden" });
}

async function totalCRC(page) {
  const loc = page.locator('section[aria-label="Resumen del mes"] p.text-5xl').first();
  await loc.waitFor();
  return Number((await loc.innerText()).replace(/\D/g, ""));
}

const clientLink = (page, name) => page.locator('a[href*="/t/cliente/?id="]', { hasText: name }).first();

/**
 * Abre el detalle del cliente y devuelve el href del "Ver como cliente". Ana Rojas no está en la
 * lista del panel (vive en /t/clientes/), así que se entra directo por id.
 */
async function portalHrefOf(page, name, id) {
  if (id) {
    await goto(page, `/t/cliente/?id=${id}`);
  } else {
    await openPanel(page);
    await clientLink(page, name).click();
  }
  const link = page.getByRole("link", { name: "Ver como cliente" });
  await link.waitFor();
  return link.getAttribute("href");
}

async function gotoHref(page, href) {
  await page.goto(new URL(href, ORIGIN).href, { waitUntil: "load" });
}

/**
 * En el portal, "Pagar con tarjeta" está visible si el cliente debe; si está al día, los métodos
 * quedan detrás de "Adelantar pago". Abre lo que haga falta.
 */
async function openPayOptions(page) {
  const card = page.getByRole("button", { name: "Pagar con tarjeta" });
  if (!(await card.isVisible())) await page.getByText("Adelantar pago", { exact: true }).click();
  await card.waitFor();
}

/** El SINPE manual vive en un <details> dentro de "Adelantar pago" (si está al día). Lo abre. */
async function openManualSinpe(page) {
  const outer = page.locator("details", { hasText: "Adelantar pago" }).first();
  if ((await outer.count()) > 0 && !(await outer.evaluate((d) => d.open))) {
    await outer.locator("> summary").click();
  }
  const inner = page.locator("details", { hasText: "Ya pagué por SINPE al número de mi entrenador" }).first();
  await inner.waitFor({ state: "attached" });
  if (!(await inner.evaluate((d) => d.open))) await inner.locator("> summary").click();
}

/** Fila (li) de pendientes o SINPE que contiene el nombre y tiene el botón indicado. */
function rowWith(page, name, buttonName) {
  return page
    .locator("li")
    .filter({ hasText: name })
    .filter({ has: page.getByRole("button", { name: buttonName }) })
    .first();
}

function pngSize(buf) {
  const isPng = buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  return isPng ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null;
}

async function noHScroll(page, route) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert(r.sw <= r.iw, `${route}: scrollWidth ${r.sw} > innerWidth ${r.iw}`);
}

/** Luminancia relativa (WCAG) de un color "rgb(...)" / "rgba(...)". */
function luminance(css) {
  const m = css.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (!m) return null;
  const [r, g, b] = m.slice(1, 4).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const browser = await chromium.launch({ headless: true });

try {
  // a. Portada sin errores de consola; "Soy coach" → Andrés abre el panel.
  await caseRun(browser, "a. portada sin errores; Soy coach → Andrés abre el panel", IPHONE, "a", async (page, ctx, errs) => {
    await goto(page, "/");
    await page.getByText("Soy coach", { exact: true }).waitFor();
    await page.getByText("Soy cliente", { exact: true }).waitFor();
    await page.waitForLoadState("networkidle");
    assert(errs.length === 0, `errores al cargar la portada: ${errs.join(" | ")}`);
    await page.getByText("Soy coach", { exact: true }).click();
    await page.waitForURL("**/coach/");
    await page.getByRole("button", { name: "Entrar como Andrés" }).click();
    await page.waitForURL("**/t/");
    for (const t of ["Cobrado en", "SINPE por confirmar"]) await page.getByText(t).first().waitFor();
    await page.getByRole("heading", { name: /^Pendientes/ }).waitFor();
    await page.getByText("Clientes al día", { exact: true }).waitFor();
    await page.getByRole("link", { name: "Fernanda Castro" }).first().waitFor();
  });

  // b. Confirmar SINPE pendiente: sale de la lista y el total sube.
  await caseRun(browser, "b. confirmar SINPE pendiente sube el total", IPHONE, "b", async (page) => {
    await login(page, "Andrés");
    const before = await totalCRC(page);
    const row = page
      .locator("li")
      .filter({ hasText: "Gabriel Chaves" })
      .filter({ has: page.getByRole("button", { name: "Confirmar" }) });
    await row.getByRole("button", { name: "Confirmar" }).click();
    await row.waitFor({ state: "detached" });
    const after = await totalCRC(page);
    assert(after > before, `total ${before} -> ${after}, no subió`);
  });

  // c. Cliente vencido con tarjeta: rechazo y luego pago OK -> Al día.
  await caseRun(browser, "c. pago con tarjeta: rechazo y luego al día", IPHONE, "c", async (page) => {
    await login(page, "Andrés");
    await clientLink(page, "Fernanda Castro").click();
    await page.getByRole("link", { name: "Ver como cliente" }).click();
    await page.getByText(/^Vencido/).first().waitFor();
    await page.getByRole("button", { name: "Pagar con tarjeta" }).click();
    await page.waitForURL("**/pasarela/**");
    await page.getByRole("button", { name: "Simular tarjeta rechazada" }).click();
    await page.waitForURL(/pago=rechazado/);
    await page.getByText("El pago fue rechazado").waitFor();
    await page.getByText(/^Vencido/).first().waitFor();
    await page.getByRole("button", { name: "Pagar con tarjeta" }).click();
    await page.waitForURL("**/pasarela/**");
    await page.getByRole("button", { name: /^Pagar ₡/ }).click();
    await page.waitForURL(/pago=ok/);
    await page.getByText("¡Pago recibido!").waitFor();
    await page.getByText("Al día", { exact: true }).first().waitFor();
  });

  // d. Recordatorio -> bandeja con enlace absoluto /PayCoach/c/?token=; segundo envío -> error.
  await caseRun(browser, "d. recordatorio llega a WhatsApp y se repite con error", IPHONE, "d", async (page) => {
    await login(page, "Andrés");
    await rowWith(page, "Fernanda Castro", "Enviar recordatorio").getByRole("button", { name: "Enviar recordatorio" }).click();
    // El éxito sale en el toast global (role="status"), no inline.
    await page.getByRole("status").getByText("Recordatorio enviado a Fernanda Castro").waitFor();
    await goto(page, "/demo/whatsapp/");
    const body = await page.locator("main").innerText();
    assert(body.includes(`${ORIGIN}/PayCoach/c/?token=`), "la bandeja no tiene el enlace absoluto /PayCoach/c/?token=");
    await openPanel(page);
    await rowWith(page, "Fernanda Castro", "Enviar recordatorio").getByRole("button", { name: "Enviar recordatorio" }).click();
    await page.getByText("Ya le mandaste un recordatorio a este cliente hoy.").waitFor();
  });

  // e. Avanzar 1 día + cron (desde la hoja Demo) -> recordatorios > 0.
  await caseRun(browser, "e. avanzar 1 día y correr cron envía recordatorios", IPHONE, "e", async (page) => {
    await login(page, "Andrés");
    await openDemo(page);
    await demoDialog(page).getByRole("button", { name: "Avanzar 1 día" }).click();
    await demoDialog(page).getByRole("button", { name: "Correr cron diario" }).click();
    const msg = page.getByText(/Cron del .*recordatorio/);
    await msg.waitFor();
    const n = Number((await msg.innerText()).match(/:\s*(\d+) recordatorio/)?.[1] ?? -1);
    assert(n > 0, `recordatorios enviados = ${n}`);
  });

  // f. Sofía: límite de 3 clientes en plan gratis; enlace de cliente solo SINPE manual; referencia visible.
  await caseRun(browser, "f. plan gratis: límite, SINPE manual y referencia en el panel", IPHONE, "f", async (page) => {
    await login(page, "Sofía");
    await page.getByText("3 de 3 clientes").waitFor();
    await goto(page, "/t/clientes/nuevo/");
    await page.locator('input[name="name"]').fill("Cuarta Prueba");
    await page.locator('input[name="whatsapp"]').fill("8888-9999");
    await page.getByRole("button", { name: "Crear cliente" }).click();
    await page.getByText("El plan gratis permite hasta 3 clientes").waitFor();
    await openPanel(page);
    await page.locator('a[href*="/t/cliente/?id="]').first().click();
    const link = page.getByRole("link", { name: "Ver como cliente" });
    await link.waitFor();
    await gotoHref(page, await link.getAttribute("href"));
    await openManualSinpe(page);
    await page.getByText("SINPE Móvil a tu entrenador").waitFor();
    assert((await page.getByRole("button", { name: "Pagar con tarjeta" }).count()) === 0, "plan gratis muestra pago con tarjeta");
    assert((await page.getByRole("button", { name: "Pagar con SINPE Móvil" }).count()) === 0, "plan gratis muestra SINPE automático");
    await page.locator('input[name="reference"]').fill("SJ2026121801");
    await page.getByRole("button", { name: "Ya pagué, enviar referencia" }).click();
    // La UI reemplaza el formulario por el aviso "Ya reportaste...": ese aviso es la confirmación.
    await page.getByText("Ya reportaste un SINPE de").waitFor();
    await openPanel(page);
    await page.getByText("Referencia: SJ2026121801").waitFor();
  });

  // g. Descontar sesión reduce el contador.
  await caseRun(browser, "g. descontar sesión baja el contador", IPHONE, "g", async (page) => {
    await login(page, "Andrés");
    await clientLink(page, "Hugo Jiménez").click();
    await page.getByText("1 sesiones restantes").waitFor();
    await page.getByRole("button", { name: "Descontar sesión" }).click();
    await page.getByText("0 sesiones restantes").waitFor();
  });

  // h. Sin pago doble: pendiente -> sin botones de pago; "No me llegó" los devuelve.
  await caseRun(browser, "h. SINPE pendiente bloquea pagos; 'No me llegó' los devuelve", IPHONE, "h", async (page) => {
    await login(page, "Andrés");
    const href = await portalHrefOf(page, "Gabriel Chaves");
    await gotoHref(page, href);
    await page.getByText("Ya reportaste un SINPE de").waitFor();
    for (const b of ["Pagar con tarjeta", "Pagar con SINPE Móvil", "Ya pagué, enviar referencia"]) {
      assert((await page.getByRole("button", { name: b }).count()) === 0, `aparece "${b}" con pago pendiente`);
    }
    await openPanel(page);
    await rowWith(page, "Gabriel Chaves", "No me llegó").getByRole("button", { name: "No me llegó" }).click();
    // El mensaje de éxito vive en la fila, que desaparece al rechazar: se verifica por estado más abajo.
    await page.waitForLoadState("load");
    await gotoHref(page, href);
    await openManualSinpe(page);
    await page.getByRole("button", { name: "Ya pagué, enviar referencia" }).waitFor();
    assert((await page.getByText("Ya reportaste un SINPE de").count()) === 0, "sigue el aviso de SINPE pendiente");
  });

  // i. Persistencia: recargar conserva el cambio; "Reiniciar demo" lo revierte.
  await caseRun(browser, "i. persistencia tras recargar y reinicio de demo", IPHONE, "i", async (page) => {
    await login(page, "Andrés");
    const t0 = await totalCRC(page);
    const row = rowWith(page, "Gabriel Chaves", "Confirmar");
    await row.getByRole("button", { name: "Confirmar" }).click();
    // El mensaje "Pago confirmado." vive en la fila, que desaparece: se verifica por estado.
    await row.waitFor({ state: "detached" });
    const t1 = await totalCRC(page);
    assert(t1 > t0, `total ${t0} -> ${t1}`);
    await page.reload({ waitUntil: "load" });
    await page.getByText("Cobrado en").first().waitFor();
    assert((await totalCRC(page)) === t1, "el total cambió al recargar");
    assert((await rowWith(page, "Gabriel Chaves", "Confirmar").count()) === 0, "Gabriel sigue por confirmar tras recargar");
    await openDemo(page);
    await demoDialog(page).getByRole("button", { name: "Reiniciar demo" }).click();
    await page.getByText("Soy coach", { exact: true }).waitFor();
    await goto(page, "/coach/");
    await page.getByRole("button", { name: "Entrar como Andrés" }).click();
    await page.waitForURL("**/t/");
    await page.getByText("Cobrado en").first().waitFor();
    assert((await totalCRC(page)) === t0, "Reiniciar demo no devolvió el total inicial");
    await rowWith(page, "Gabriel Chaves", "Confirmar").waitFor();
  });

  // j. Reporte: descarga paycoach-YYYY-MM.csv con BOM y encabezado.
  await caseRun(browser, "j. CSV mensual descarga con BOM y encabezado", IPHONE, "j", async (page) => {
    await login(page, "Andrés");
    await goto(page, "/t/reporte/");
    const btn = page.getByRole("button", { name: /Descargar CSV/ });
    await btn.waitFor();
    const [dl] = await Promise.all([page.waitForEvent("download"), btn.click()]);
    assert(/^paycoach-\d{4}-\d{2}\.csv$/.test(dl.suggestedFilename()), `nombre: ${dl.suggestedFilename()}`);
    const buf = readFileSync(await dl.path());
    assert(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, "el CSV no empieza con BOM");
    const header = buf.subarray(3).toString("utf8").split(/\r?\n/)[0];
    assert(header.includes(","), `encabezado sospechoso: ${header}`);
  });

  // k. Sin scroll horizontal en las rutas principales (incluye v3 y cada pestaña del portal).
  await caseRun(browser, "k. sin scroll horizontal en rutas principales", IPHONE, "k", async (page) => {
    await login(page, "Andrés");
    const anaId = "client_ana";
    const portalHref = await portalHrefOf(page, "Ana Rojas", anaId);
    const token = new URL(portalHref, ORIGIN).searchParams.get("token");
    await gotoHref(page, portalHref);
    await openPayOptions(page);
    await page.getByRole("button", { name: "Pagar con tarjeta" }).click();
    await page.waitForURL("**/pasarela/**");
    const pasarela = page.url();
    const portal = `/c/?token=${encodeURIComponent(token)}`;
    const routes = [
      ["/", "/"],
      ["/coach/", "/coach/"],
      ["/cliente/", "/cliente/"],
      ["/t/", "/t/"],
      ["/t/clientes/", "/t/clientes/"],
      [`/t/cliente/?id=${anaId}`, `/t/cliente/?id=…`],
      [portal, "/c/?token=… (inicio)"],
      [`${portal}&tab=rutinas`, "/c/ rutinas"],
      [`${portal}&tab=medidas`, "/c/ medidas"],
      [`${portal}&tab=ajustes`, "/c/ ajustes"],
      [pasarela.slice(BASE.length), "/pasarela/?session=…"],
      ["/demo/whatsapp/", "/demo/whatsapp/"],
    ];
    const bad = [];
    for (const [path, label] of routes) {
      await goto(page, path);
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      if (r.sw > r.iw) bad.push(`${label} (${r.sw}>${r.iw})`);
    }
    assert(bad.length === 0, `scroll horizontal en: ${bad.join(", ")}`);
    await noHScroll(page, "última ruta");
  });

  // l. PWA: manifest, íconos, meta, service worker activo con scope /PayCoach/.
  await caseRun(browser, "l. manifest, íconos y service worker", IPHONE, "l", async (page, ctx) => {
    const html = await (await ctx.request.get(`${BASE}/`)).text();
    assert(/<link[^>]+rel="manifest"/.test(html), 'falta <link rel="manifest">');
    assert(/rel="apple-touch-icon"/.test(html), "falta apple-touch-icon");
    assert(/name="theme-color"/.test(html), "falta meta theme-color");
    const mr = await ctx.request.get(`${BASE}/manifest.webmanifest`);
    assert(mr.status() === 200, `manifest HTTP ${mr.status()}`);
    const m = JSON.parse(await mr.text());
    assert(m.display === "standalone", `display=${m.display}`);
    assert(m.start_url === "/PayCoach/", `start_url=${m.start_url}`);
    assert(m.icons?.length === 3, `íconos declarados: ${m.icons?.length}`);
    for (const icon of m.icons) {
      const ir = await ctx.request.get(new URL(icon.src, ORIGIN).href);
      assert(ir.status() === 200, `${icon.src} HTTP ${ir.status()}`);
      const [w, h] = icon.sizes.split("x").map(Number);
      const s = pngSize(await ir.body());
      assert(s && s.w === w && s.h === h, `${icon.src}: PNG ${s?.w}x${s?.h}, declarado ${icon.sizes}`);
    }
    const ar = await ctx.request.get(`${BASE}/apple-touch-icon.png`);
    assert(ar.status() === 200, `apple-touch-icon HTTP ${ar.status()}`);
    const as = pngSize(await ar.body());
    assert(as && as.w === 180 && as.h === 180, `apple-touch-icon ${as?.w}x${as?.h}`);
    await goto(page, "/");
    const sw = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      for (let i = 0; i < 50 && reg.active?.state !== "activated"; i++) await new Promise((r) => setTimeout(r, 100));
      return { scope: reg.scope, state: reg.active?.state };
    });
    assert(sw.scope.endsWith("/PayCoach/"), `scope=${sw.scope}`);
    assert(sw.state === "activated", `estado del SW: ${sw.state}`);
  });

  // m. Offline: tras cargar una vez, / y /t/ cargan sin red.
  await caseRun(browser, "m. offline: / y /t/ cargan desde caché", IPHONE, "m", async (page, ctx) => {
    await login(page, "Andrés");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: "load" });
    await page.getByText("Cobrado en").first().waitFor();
    await goto(page, "/");
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
    await goto(page, "/t/");
    await page.getByText("Cobrado en").first().waitFor();
    await ctx.setOffline(true);
    await goto(page, "/");
    await page.getByRole("heading", { name: "PayCoach" }).waitFor();
    await goto(page, "/t/");
    await page.getByText("Cobrado en").first().waitFor();
    await ctx.setOffline(false);
  });

  // n. Instalación: Android muestra el componente o no rompe; iPhone muestra la instrucción.
  await caseRun(browser, "n1. Pixel 7: portada carga (componente de instalar opcional)", PIXEL, "n-android", async (page) => {
    await goto(page, "/");
    await page.getByRole("heading", { name: "PayCoach" }).waitFor();
    const install = await page.getByRole("button", { name: "Instalar app" }).count();
    if (install === 0) {
      console.log("NOTE n1: 'Instalar app' no visible: beforeinstallprompt no se disparó en headless (no verificable en headless, no es falla).");
    }
  });

  await caseRun(browser, "n2. iPhone: instrucción 'Agregar a inicio'", IPHONE, "n-ios", async (page) => {
    await goto(page, "/");
    await page.getByText("Agregar a inicio", { exact: false }).first().waitFor();
    await page.getByText("Compartir", { exact: false }).first().waitFor();
  });

  // p. (v3) Portada → Soy cliente → cliente → portal con pestañas; los ajustes persisten al recargar.
  await caseRun(browser, "p. cliente: portada → Soy cliente → portal y pestañas", IPHONE, "p", async (page) => {
    await goto(page, "/");
    await page.getByText("Soy cliente", { exact: true }).click();
    await page.waitForURL("**/cliente/");
    await page.getByRole("heading", { name: "Elegí un cliente de ejemplo" }).waitFor();
    await page.locator("button", { hasText: "Ana Rojas" }).first().click();
    await page.waitForURL("**/c/?token=**");
    await page.getByText("Próximo pago", { exact: true }).waitFor();
    await page.getByText(/^(Al día|Vence|Vencido|Pago en revisión|Sin sesiones)/).first().waitFor();
    const nav = page.getByRole("navigation", { name: "Secciones" });

    // Rutinas: al menos una, con ejercicios.
    await nav.getByRole("link", { name: "Rutinas" }).click();
    await page.waitForURL(/tab=rutinas/);
    const routines = page.locator("section[aria-labelledby='sec-rut'] article");
    await routines.first().waitFor();
    assert((await routines.count()) >= 1, "no hay rutinas");
    const exercises = await page.locator("section[aria-labelledby='sec-rut'] article li").count();
    assert(exercises >= 1, "las rutinas no tienen ejercicios");

    // Medidas: peso actual y lista de medidas.
    await nav.getByRole("link", { name: "Medidas" }).click();
    await page.waitForURL(/tab=medidas/);
    await page.getByText("Peso actual", { exact: true }).waitFor();
    assert((await page.locator("section[aria-labelledby='sec-med'] li").count()) >= 1, "Medidas sin lista");

    // Ajustes: cambiar un interruptor, recargar y que siga cambiado; &tab= sobrevive a la recarga.
    await nav.getByRole("link", { name: "Ajustes" }).click();
    await page.waitForURL(/tab=ajustes/);
    const sw = page.getByRole("switch", { name: /Recordatorios de pago/ });
    await sw.waitFor();
    const before = await sw.getAttribute("aria-checked");
    await sw.click();
    const expected = before === "true" ? "false" : "true";
    assert((await sw.getAttribute("aria-checked")) === expected, "el interruptor no cambió al tocarlo");
    await page.reload({ waitUntil: "load" });
    assert(/tab=ajustes/.test(page.url()), `la recarga perdió &tab=: ${page.url()}`);
    const sw2 = page.getByRole("switch", { name: /Recordatorios de pago/ });
    await sw2.waitFor();
    assert((await sw2.getAttribute("aria-checked")) === expected, "el interruptor volvió al valor anterior tras recargar");

    // Salir vuelve a la portada.
    await page.getByRole("button", { name: "Salir" }).click();
    await page.waitForURL((u) => u.pathname === "/PayCoach/");
    await page.getByText("Soy cliente", { exact: true }).waitFor();
  });

  // q. (v3) Panel de Andrés: agenda, héroe con % de cambio, gráfico de 6 meses con "Mes en curso".
  await caseRun(browser, "q. panel: agenda ≥3, héroe con %, 'Mes en curso'", IPHONE, "q", async (page) => {
    await login(page, "Andrés");
    const agendaItems = () => page.locator('section[aria-labelledby="sec-agenda"] ol > li').count();
    await page.getByRole("heading", { name: "Agenda de hoy" }).waitFor();
    const n0 = await agendaItems();
    assert(n0 >= 3, `agenda de hoy con ${n0} sesiones (se piden ≥3)`);
    await openDemo(page);
    await demoDialog(page).getByRole("button", { name: "Avanzar 1 día" }).click();
    await closeDemo(page);
    await page.waitForFunction(
      () => document.querySelectorAll('section[aria-labelledby="sec-agenda"] ol > li').length >= 3,
      null,
      { timeout: 5000 },
    ).catch(() => {});
    const n1 = await agendaItems();
    console.log(`NOTE q: agenda hoy=${n0} sesiones; tras avanzar 1 día=${n1}`);
    assert(n1 >= 3, `tras avanzar 1 día la agenda tiene ${n1} sesiones (se piden ≥3)`);

    const hero = page.locator('section[aria-label="Resumen del mes"]');
    await hero.getByText(/Cobrado en/).waitFor();
    const heroText = await hero.textContent();
    assert(/[+−]\s?\d[\d.,]*\s?%/.test(heroText ?? ""), `el héroe no muestra un % de cambio: "${heroText}"`);

    await page.getByText("Últimos 6 meses", { exact: false }).first().waitFor();
    await page.getByText("Mes en curso", { exact: true }).first().waitFor();
  });

  // r. (v3) Gráficos: cada svg[role=img] con aria-label; último punto de peso alineado con la línea.
  await caseRun(browser, "r. gráficos con aria-label y último punto sobre la línea", IPHONE, "r", async (page) => {
    await login(page, "Andrés");
    const emptyLabels = () =>
      page.evaluate(() => document.querySelectorAll('svg[role="img"]').length - [...document.querySelectorAll('svg[role="img"]')].filter((e) => (e.getAttribute("aria-label") ?? "").trim() !== "").length);
    const bad = [];
    const svgCount = await page.locator('svg[role="img"]').count();
    assert(svgCount >= 1, "el panel no tiene gráficos role=img");
    const empty0 = await emptyLabels();
    if (empty0) bad.push(`/t/: ${empty0} svg sin aria-label`);

    const portalHref = await portalHrefOf(page, "Ana Rojas", "client_ana");
    const token = new URL(portalHref, ORIGIN).searchParams.get("token");
    await gotoHref(page, `/PayCoach/c/?token=${encodeURIComponent(token)}&tab=medidas`);
    await page.getByText("Peso actual", { exact: true }).waitFor();
    await page.locator('svg[role="img"][aria-label^="Peso en kilos"]').waitFor();
    const empty1 = await emptyLabels();
    if (empty1) bad.push(`medidas: ${empty1} svg sin aria-label`);
    const gap = await page.evaluate(() => {
      const svg = document.querySelector('svg[role="img"][aria-label^="Peso en kilos"]');
      const path = svg?.querySelector("g.chart-fade > path");
      const circles = svg ? svg.querySelectorAll("g.chart-fade > circle") : [];
      if (!path || circles.length === 0) return { err: "sin path ni círculos en el gráfico de peso" };
      const end = path.getPointAtLength(path.getTotalLength());
      const endScreen = new DOMPoint(end.x, end.y).matrixTransform(path.getScreenCTM());
      const c = circles[circles.length - 1].getBoundingClientRect();
      return { gap: Math.hypot(c.left + c.width / 2 - endScreen.x, c.top + c.height / 2 - endScreen.y) };
    });
    assert(!gap.err, gap.err ?? "");
    console.log(`NOTE r: distancia del último punto de peso al final de la línea = ${gap.gap.toFixed(2)} px`);
    assert(gap.gap < 4, `último punto del peso a ${gap.gap.toFixed(1)} px del final de la línea (máx. 4)`);
    assert(bad.length === 0, bad.join("; "));
  });

  // s. (v3) Tema oscuro: body oscuro y theme-color #0B1520.
  await caseRun(browser, "s. tema oscuro: body y theme-color", IPHONE, "s", async (page) => {
    for (const path of ["/", "/t/"]) {
      await goto(page, path);
      await page.waitForLoadState("load");
      const { bg, metas } = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        metas: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content") ?? ""),
      }));
      const lum = luminance(bg);
      console.log(`NOTE s: ${path} body=${bg} luminancia=${lum?.toFixed(4)} theme-color=${metas.join(",")}`);
      assert(lum !== null && lum < 0.1, `${path}: body background-color "${bg}" no es oscuro`);
      assert(metas.length > 0, `${path}: falta meta theme-color`);
      for (const m of metas) assert(m.toUpperCase() === "#0B1520", `${path}: theme-color "${m}" (se pide #0B1520)`);
    }
  });

  // t. (v3) Portal: vencido muestra "Pagar con tarjeta" sin tocar; al día lo oculta hasta "Adelantar pago".
  await caseRun(browser, "t. portal: vencido muestra pago; al día, detrás de 'Adelantar pago'", IPHONE, "t", async (page) => {
    await goto(page, "/cliente/");
    await page.locator("button", { hasText: "Entrenador: Andrés" }).filter({ hasText: /Vencido/ }).first().click();
    await page.waitForURL("**/c/?token=**");
    const card = page.getByRole("button", { name: "Pagar con tarjeta" });
    await card.waitFor();
    assert(await card.isVisible(), "cliente vencido: 'Pagar con tarjeta' no visible sin tocar nada");

    await goto(page, "/cliente/");
    await page.locator("button", { hasText: "Entrenador: Andrés" }).filter({ hasText: /Al día/ }).first().click();
    await page.waitForURL("**/c/?token=**");
    await page.getByText("Próximo pago", { exact: true }).waitFor();
    assert(!(await card.isVisible()), "cliente al día muestra 'Pagar con tarjeta' sin tocar 'Adelantar pago'");
    await page.getByText("Adelantar pago", { exact: true }).click();
    await card.waitFor();
    assert(await card.isVisible(), "al tocar 'Adelantar pago' no aparece 'Pagar con tarjeta'");
  });

  // ---------- v4: biblioteca de ejercicios y rutinas asignadas por el coach ----------
  const RUT = "Piernas QA v4";
  const ANA_DETAIL = "/t/cliente/?id=client_ana";
  const EXERCISES = JSON.parse(readFileSync(new URL("../src/lib/exercises/exercises.json", import.meta.url), "utf8"));
  const sheetOf = (page) => page.getByRole("dialog", { name: "Biblioteca de ejercicios" });
  const exerciseItems = (page) => page.locator('section[aria-labelledby="sec-ejercicios"] li');
  const routineArticles = (page) => page.locator("section[aria-labelledby='sec-rut'] article");
  const closeSheet = async (page) => {
    const sheet = sheetOf(page);
    await sheet.getByRole("button", { name: /^(Listo|Cerrar)$/ }).click();
    await sheet.waitFor({ state: "hidden" });
  };

  const openEditorFromDetail = async (page) => {
    await goto(page, ANA_DETAIL);
    await page.getByRole("link", { name: "Asignar rutina" }).click();
    await page.waitForURL(/\/t\/rutina\//);
    await page.getByLabel("Nombre de la rutina").waitFor();
  };

  /** Abre la biblioteca, busca, toca la primera tarjeta que cumple nameRe y la agrega. */
  const addFromLibrary = async (page, query, nameRe) => {
    await page.getByRole("button", { name: "Agregar ejercicio" }).click();
    const sheet = sheetOf(page);
    await sheet.waitFor();
    await sheet.getByPlaceholder("Buscar ejercicio").fill(query);
    await sheet.getByRole("button", { name: nameRe }).first().click();
    await sheet.getByRole("button", { name: "Agregar", exact: true }).click();
    if (await sheet.isVisible()) await closeSheet(page);
  };

  /** Crea y asigna a Ana: 2 días, "Sentadilla" (4 series) y "Remo", con nota opcional. */
  const createRoutine = async (page, name, note) => {
    await openEditorFromDetail(page);
    await page.getByLabel("Nombre de la rutina").fill(name);
    await page.getByRole("button", { name: "Lunes", exact: true }).click();
    await page.getByRole("button", { name: "Jueves", exact: true }).click();
    await addFromLibrary(page, "sentadilla", /sentadilla/i);
    await addFromLibrary(page, "remo", /remo/i);
    const first = exerciseItems(page).nth(0);
    let n = Number(await first.locator("output").innerText());
    while (n < 4) {
      await first.getByRole("button", { name: /^Más series de/ }).click();
      n++;
    }
    if (note) await first.getByLabel(/^Nota para/).fill(note);
    await page.getByRole("button", { name: "Guardar y asignar" }).click();
    await page.getByRole("status").getByText("Rutina asignada a Ana Rojas").waitFor();
    await page.waitForURL(/\/t\/cliente\//);
  };

  /** Portal de Ana, pestaña Rutinas. Devuelve el locator de las rutinas. */
  const anaPortalRoutines = async (page) => {
    const href = await portalHrefOf(page, "Ana Rojas", "client_ana");
    const url = new URL(href, ORIGIN);
    url.searchParams.set("tab", "rutinas");
    await page.goto(url.href, { waitUntil: "load" });
    await routineArticles(page).first().waitFor();
    return routineArticles(page);
  };

  // u. Asignar: 2 días, 2 ejercicios, series 1→4, nota; el portal la muestra primera con instrucciones.
  await caseRun(browser, "u. asignar rutina y verla primera en el portal", IPHONE, "u", async (page) => {
    await login(page, "Andrés");
    await createRoutine(page, RUT, "Bajá despacio");
    await page.getByText(RUT).first().waitFor();
    const arts = await anaPortalRoutines(page);
    const txt = await arts.first().innerText();
    assert(txt.includes(RUT), `la primera rutina del portal no es la nueva: "${txt.split("\n")[0]}"`);
    assert(txt.includes("4 ×"), `no aparece "4 ×" en la rutina: "${txt.slice(0, 200)}"`);
    assert(txt.includes("Nota del coach: Bajá despacio"), "falta 'Nota del coach: Bajá despacio'");
    assert(/remo/i.test(txt), "la rutina no lista el ejercicio Remo");
    await arts.first().getByText("Cómo hacerlo").first().click();
    const sentadillas = EXERCISES.filter((e) => e.nameEs.toLowerCase().includes("sentadilla"));
    const after = await arts.first().innerText();
    assert(
      sentadillas.some((e) => after.includes(e.instructions[0].slice(0, 30))),
      "'Cómo hacerlo' no despliega las instrucciones en español de la sentadilla",
    );
  });

  // v. Validación: sin ejercicios o sin nombre, error visible y sin navegar.
  await caseRun(browser, "v. validación: sin nombre o sin ejercicios muestra error y no navega", IPHONE, "v", async (page) => {
    await login(page, "Andrés");
    await openEditorFromDetail(page);
    const save = page.getByRole("button", { name: "Guardar y asignar" });
    await save.click();
    await page.locator('p[role="alert"]').first().waitFor();
    assert(page.url().includes("/t/rutina/"), "sin nombre ni ejercicios salió del editor");
    await page.getByLabel("Nombre de la rutina").fill("Sin ejercicios");
    await save.click();
    await page.locator('p[role="alert"]').first().waitFor();
    assert(page.url().includes("/t/rutina/"), "sin ejercicios salió del editor");
    await page.getByLabel("Nombre de la rutina").fill("");
    await addFromLibrary(page, "remo", /remo/i);
    await save.click();
    await page.locator('p[role="alert"]').first().waitFor();
    assert(page.url().includes("/t/rutina/"), "sin nombre salió del editor");
  });

  // w. Editar (renombrar → toast → portal) y eliminar (detalle y portal).
  await caseRun(browser, "w. editar nombre y eliminar rutina", IPHONE, "w", async (page) => {
    await login(page, "Andrés");
    await createRoutine(page, RUT, "");
    const NEW = `${RUT} editada`;
    await goto(page, ANA_DETAIL);
    await page.getByRole("link", { name: `Editar ${RUT}` }).click();
    await page.getByRole("heading", { name: "Editar rutina" }).waitFor();
    await page.getByLabel("Nombre de la rutina").fill(NEW);
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await page.getByRole("status").getByText("Rutina actualizada").waitFor();
    const names = await (await anaPortalRoutines(page)).allInnerTexts();
    assert(names.some((t) => t.includes(NEW)), "el portal no muestra el nombre nuevo");
    assert(!names.some((t) => t.includes(RUT) && !t.includes(NEW)), "el portal sigue mostrando el nombre anterior");

    await goto(page, ANA_DETAIL);
    await page.getByRole("button", { name: `Eliminar ${NEW}` }).click();
    await page.getByRole("button", { name: "Sí, eliminar" }).click();
    await page.getByRole("status").getByText("Rutina eliminada").waitFor();
    assert((await page.getByText(NEW).count()) === 0, "el detalle sigue listando la rutina eliminada");
    const after = await (await anaPortalRoutines(page)).allInnerTexts();
    assert(!after.some((t) => t.includes(NEW)), "el portal sigue mostrando la rutina eliminada");
  });

  // x. Persistencia: tras recargar el detalle y el portal, la rutina sigue.
  await caseRun(browser, "x. rutina persiste tras recargar", IPHONE, "x", async (page) => {
    await login(page, "Andrés");
    await createRoutine(page, RUT, "Persistente");
    await page.reload({ waitUntil: "load" });
    await page.getByText(RUT).first().waitFor();
    const arts = await anaPortalRoutines(page);
    await page.reload({ waitUntil: "load" });
    await routineArticles(page).first().waitFor();
    assert((await arts.first().innerText()).includes(RUT), "tras recargar el portal, la rutina no es la primera o no está");
  });

  // y. Biblioteca: búsqueda sin acento, filtro Pecho, sin red a raw.githubusercontent ni .jpg/.gif.
  await caseRun(browser, "y. biblioteca: sin acento, filtro Pecho, sin imágenes de red", IPHONE, "y", async (page, ctx) => {
    const requests = [];
    ctx.on("request", (r) => requests.push(r.url()));
    await login(page, "Andrés");
    await openEditorFromDetail(page);
    await page.getByRole("button", { name: "Agregar ejercicio" }).click();
    const sheet = sheetOf(page);
    await sheet.waitFor();
    const cardTexts = async () =>
      (await sheet.locator("button:not([aria-pressed])").allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
    const matches = (texts) => EXERCISES.filter((e) => texts.some((t) => t.includes(e.nameEs)));

    await sheet.getByPlaceholder("Buscar ejercicio").fill("biceps");
    const expectedBiceps = EXERCISES.filter((e) =>
      `${e.nameEs} ${e.nameEn}`.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().includes("biceps"),
    );
    const bicepsFound = matches(await cardTexts());
    assert(bicepsFound.length > 0, `"biceps" no da resultados (esperados ${expectedBiceps.length} en el dataset)`);

    await sheet.getByPlaceholder("Buscar ejercicio").fill("");
    await sheet.getByRole("button", { name: "Pecho", exact: true }).click();
    assert((await sheet.getByRole("button", { name: "Pecho", exact: true }).getAttribute("aria-pressed")) === "true", "el chip Pecho no quedó activo");
    const pecho = matches(await cardTexts());
    assert(pecho.length > 0, "el filtro Pecho no muestra tarjetas");
    const notPecho = pecho.filter((e) => e.muscle !== "Pecho").map((e) => e.nameEs);
    assert(notPecho.length === 0, `el filtro Pecho muestra: ${notPecho.join(", ")}`);
    assert((await sheet.getByText("Ejercicios basados en free-exercise-db (dominio público)").count()) > 0, "falta el pie de licencia");
    assert((await sheet.getByLabel("Equipo").count()) > 0, "falta el select Equipo");
    await closeSheet(page);

    const bad = requests.filter((u) => /raw\.githubusercontent\.com/i.test(u) || /\.(jpe?g|gif)(\?|#|$)/i.test(u));
    assert(bad.length === 0, `requests de imágenes externas: ${bad.slice(0, 3).join(" | ")}`);
  });

  // hs. /t/rutina/ sin scroll horizontal con la hoja abierta y cerrada.
  await caseRun(browser, "hs. /t/rutina/ sin scroll horizontal con la hoja abierta y cerrada", IPHONE, "hs", async (page) => {
    await login(page, "Andrés");
    await openEditorFromDetail(page);
    await noHScroll(page, "/t/rutina/ cerrada");
    await page.getByRole("button", { name: "Agregar ejercicio" }).click();
    await sheetOf(page).waitFor();
    await page.waitForTimeout(300);
    await noHScroll(page, "/t/rutina/ con hoja abierta");
    await closeSheet(page);
    await noHScroll(page, "/t/rutina/ con hoja cerrada");
  });

  // z. Aislamiento: Sofía no puede asignar a Ana; Ana no recibe nada.
  await caseRun(browser, "z. aislamiento: Sofía no asigna a Ana", IPHONE, "z", async (page) => {
    await login(page, "Andrés");
    const before = (await (await anaPortalRoutines(page)).allInnerTexts()).length;
    await login(page, "Sofía");
    await goto(page, "/t/rutina/?cliente=client_ana");
    await page.waitForLoadState("load");
    const redirected = !page.url().includes("/t/rutina/?cliente=client_ana");
    const notFound = await page.getByRole("heading", { name: "Cliente no encontrado" }).isVisible();
    const formVisible = (await page.getByLabel("Nombre de la rutina").count()) > 0;
    if (!formVisible) {
      assert(redirected || notFound, "Sofía ve el editor de Ana sin error ni redirección");
    } else {
      await page.getByLabel("Nombre de la rutina").fill("Intruso");
      await addFromLibrary(page, "remo", /remo/i);
      await page.getByRole("button", { name: "Guardar y asignar" }).click();
      await page.locator('p[role="alert"]').first().waitFor();
      assert((await page.getByRole("status").getByText("Rutina asignada").count()) === 0, "Sofía asignó una rutina a Ana");
      assert(page.url().includes("/t/rutina/"), "Sofía salió del editor sin error");
    }
    await login(page, "Andrés");
    const after = await (await anaPortalRoutines(page)).allInnerTexts();
    assert(after.length === before, `Ana tiene ${after.length} rutinas, antes ${before}`);
    assert(!after.some((t) => t.includes("Intruso")), "la rutina de Sofía aparece en el portal de Ana");
  });

  // ---------- v5: videos de YouTube por ejercicio ----------
  const COACH_ID = "dQw4w9WgXcQ";
  const COACH_LINK = `https://youtu.be/${COACH_ID}`;
  const PLANK_LINK = "https://www.youtube.com/watch?v=jNQXAC9IVRw";
  const libVideo = (id) => EXERCISES.find((e) => e.id === id)?.video ?? null;
  const libName = (id) => EXERCISES.find((e) => e.id === id)?.nameEs;
  const videoRow = (page, name) => page.locator("section[aria-labelledby='sec-rut'] article li").filter({ hasText: name }).first();
  const videoBtn = (row) => row.getByRole("button", { name: /^Ver video de / });
  const howTo = (row) => row.getByText("Cómo hacerlo", { exact: true }).click();
  const openRoutinesTab = async (page) => {
    const url = new URL(page.url());
    url.searchParams.set("tab", "rutinas");
    await page.goto(url.href, { waitUntil: "load" });
    await routineArticles(page).first().waitFor();
  };
  /** Biblioteca (dentro del editor): sale del detalle si hace falta, busca y abre la tarjeta. */
  const openCard = async (page, nameEs) => {
    const sheet = sheetOf(page);
    const back = sheet.getByRole("button", { name: "Volver a la biblioteca" });
    if ((await back.count()) > 0) await back.click();
    await sheet.getByPlaceholder("Buscar ejercicio").fill(nameEs);
    // La búsqueda es por subcadena ("Plancha" trae también "Limpiaparabrisas en plancha"): elige la tarjeta exacta.
    const cards = sheet.getByRole("button");
    let clicked = false;
    for (let i = 0, n = await cards.count(); i < n && !clicked; i++) {
      const first = (await cards.nth(i).innerText()).split("\n")[0].trim();
      if (first === nameEs) {
        await cards.nth(i).click();
        clicked = true;
      }
    }
    assert(clicked, `no hay tarjeta exacta para "${nameEs}" en la biblioteca`);
    await sheet.getByRole("heading", { name: nameEs, level: 3 }).waitFor();
  };
  const closeLib = async (page) => {
    const back = sheetOf(page).getByRole("button", { name: "Volver a la biblioteca" });
    if ((await back.count()) > 0) await back.click();
    await closeSheet(page);
  };
  const saveLink = async (page, link) => {
    const sheet = sheetOf(page);
    await sheet.getByLabel("Link de YouTube").fill(link);
    await sheet.getByRole("button", { name: "Guardar video", exact: true }).click();
  };
  /** Portal público de Ana (sin login): /cliente/ → Ana → pestaña Rutinas. */
  const openAnaPublicRoutines = async (page) => {
    await goto(page, "/cliente/");
    await page.locator("button", { hasText: "Ana Rojas" }).first().click();
    await page.waitForURL("**/c/?token=**");
    await page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Rutinas" }).click();
    await page.waitForURL(/tab=rutinas/);
    await routineArticles(page).first().waitFor();
  };

  // ab + ac comparten localStorage: el coach pega el video y luego lo ven sus clientes.
  await caseSteps(browser, IPHONE, "ab-ac", [
    ["ab. coach: link de YouTube en la biblioteca → 'Video guardado' y 'Canal: Agregado por el coach'", async (page) => {
      await login(page, "Andrés");
      await openEditorFromDetail(page);
      await page.getByRole("button", { name: "Agregar ejercicio" }).click();
      await sheetOf(page).waitFor();
      await openCard(page, libName("Pushups"));
      await saveLink(page, COACH_LINK);
      await page.getByText("Video guardado", { exact: true }).waitFor();
      await sheetOf(page).getByText("Canal: Agregado por el coach").waitFor();
    }],
    ["ab. link que no es de YouTube → 'Ese link no es de YouTube' y el video no cambia", async (page) => {
      await saveLink(page, "https://vimeo.com/123");
      await page.getByRole("alert").getByText("Ese link no es de YouTube").waitFor();
      await sheetOf(page).getByText("Canal: Agregado por el coach").waitFor();
    }],
    ["ab. Quitar → 'Video quitado' y vuelve el precargado; sin video → 'Este ejercicio todavía no tiene video.'", async (page) => {
      const sheet = sheetOf(page);
      await openCard(page, libName("Plank"));
      await saveLink(page, PLANK_LINK);
      await sheet.getByText("Canal: Agregado por el coach").waitFor();
      await sheet.getByRole("button", { name: "Quitar", exact: true }).click();
      await page.getByText("Video quitado", { exact: true }).waitFor();
      await sheet.getByText(`Canal: ${libVideo("Plank").channel}`).waitFor();
      await openCard(page, libName("Cable_Deadlifts"));
      await sheet.getByText("Este ejercicio todavía no tiene video.").waitFor();
      assert(await sheet.getByRole("button", { name: "Quitar", exact: true }).isDisabled(), "Quitar debería estar deshabilitado sin video del coach");
    }],
    ["ab. editor: 'Video de Flexiones de pecho' muestra el video del coach", async (page) => {
      await closeLib(page);
      await addFromLibrary(page, "flexiones", new RegExp(libName("Pushups"), "i"));
      const det = page.locator("details", { hasText: `Video de ${libName("Pushups")}` }).first();
      await det.locator("> summary").click();
      await det.getByText("Canal: Agregado por el coach").waitFor();
    }],
    ["ac. cliente de Ana ve el video del coach en 'Cómo hacerlo' (iframe con dQw4w9WgXcQ)", async (page) => {
      const href = await portalHrefOf(page, "Ana Rojas", "client_ana");
      await gotoHref(page, href);
      await openRoutinesTab(page);
      const row = videoRow(page, libName("Pushups"));
      assert((await row.count()) > 0, "Ana no tiene 'Flexiones de pecho' en sus rutinas");
      await howTo(row);
      const btn = videoBtn(row);
      await btn.waitFor();
      assert((await btn.innerText()).includes("Agregado por el coach"), `canal visible: ${(await btn.innerText()).replace(/\n/g, " | ")}`);
      await btn.click();
      const frame = row.locator("iframe");
      await frame.waitFor({ state: "attached" });
      const src = await frame.getAttribute("src");
      assert(src?.startsWith(`https://www.youtube-nocookie.com/embed/${COACH_ID}`), `src del iframe = ${src}`);
    }],
    ["ac. cliente de Sofía (Marta) NO ve el video de Andrés: ve el precargado de su canal", async (page) => {
      await login(page, "Sofía");
      const href = await portalHrefOf(page, "Marta Fallas", "client_marta");
      await gotoHref(page, href);
      await openRoutinesTab(page);
      const pv = libVideo("Pushups");
      const row = videoRow(page, libName("Pushups"));
      assert((await row.count()) > 0, "Marta no tiene 'Flexiones de pecho' en sus rutinas");
      await howTo(row);
      const btn = videoBtn(row);
      await btn.waitFor();
      const txt = await btn.innerText();
      assert(txt.includes(pv.channel) && !txt.includes("Agregado por el coach"), `canal visible: ${txt.replace(/\n/g, " | ")}`);
      await btn.click();
      const frame = row.locator("iframe");
      await frame.waitFor({ state: "attached" });
      const src = (await frame.getAttribute("src")) ?? "";
      assert(src.includes(`/embed/${pv.youtubeId}`) && !src.includes(COACH_ID), `src del iframe = ${src}`);
    }],
  ]);

  // aa. Portal: "Ver video" y canal; sin iframe ni request a YouTube hasta tocar.
  await caseRun(browser, "aa. portal: 'Cómo hacerlo' muestra 'Ver video' y canal; iframe solo al tocar (youtube-nocookie)", IPHONE, "aa", async (page) => {
    const v = libVideo("Dumbbell_Lunges");
    await openAnaPublicRoutines(page);
    const row = videoRow(page, libName("Dumbbell_Lunges"));
    assert((await row.count()) > 0, "Ana no tiene 'Zancadas con mancuernas' en sus rutinas");
    assert((await page.locator("iframe").count()) === 0, "hay iframes antes de tocar");
    assert(ytRequests.filter((r) => r.label === "aa").length === 0, "hay requests a YouTube antes de tocar");
    await howTo(row);
    const btn = videoBtn(row);
    await btn.waitFor();
    const txt = await btn.innerText();
    assert(txt.includes("Ver video") && txt.includes(v.channel), `botón: ${txt.replace(/\n/g, " | ")}`);
    assert((await row.locator("iframe").count()) === 0, "el iframe aparece sin tocar 'Ver video'");
    assert(ytRequests.filter((r) => r.label === "aa").length === 0, "request a YouTube sin tocar 'Ver video'");
    await btn.click();
    const frame = row.locator("iframe");
    await frame.waitFor({ state: "attached" });
    const src = (await frame.getAttribute("src")) ?? "";
    assert(src.startsWith(`https://www.youtube-nocookie.com/embed/${v.youtubeId}`), `src = ${src}`);
    assert((await frame.getAttribute("title")) === `Video: ${libName("Dumbbell_Lunges")}`, "title del iframe no es el nombre del ejercicio");
    assert(/picture-in-picture/.test((await frame.getAttribute("allow")) ?? ""), "falta allow picture-in-picture");
    assert((await frame.getAttribute("loading")) === "lazy", "el iframe no es loading=lazy");
    assert((await frame.getAttribute("allowfullscreen")) !== null, "falta allowFullScreen");
  });

  // ad. Offline: "El video necesita internet" y ningún iframe.
  await caseRun(browser, "ad. offline: 'Ver video' → 'El video necesita internet' y sin iframe", IPHONE, "ad", async (page, ctx) => {
    await openAnaPublicRoutines(page);
    const row = videoRow(page, libName("Dumbbell_Lunges"));
    await howTo(row);
    const btn = videoBtn(row);
    await btn.waitFor();
    await ctx.setOffline(true);
    await btn.click();
    await page.getByText("El video necesita internet", { exact: true }).waitFor();
    assert((await row.locator("iframe").count()) === 0, "se creó un iframe estando offline");
    assert(ytRequests.filter((r) => r.label === "ad").length === 0, "hubo request a YouTube estando offline");
  });

  // ae. Service worker: caché solo del mismo origen; sin requests a ytimg/googlevideo en toda la suite.
  await caseRun(browser, "ae. service worker no cachea nada fuera del origen; caches revisado", IPHONE, "ae", async (page) => {
    await openAnaPublicRoutines(page);
    const row = videoRow(page, libName("Dumbbell_Lunges"));
    await howTo(row);
    await videoBtn(row).click();
    await row.locator("iframe").waitFor({ state: "attached" });
    const cache = await page.evaluate(async () => {
      const sw = navigator.serviceWorker ? await navigator.serviceWorker.ready.then(() => true, () => false) : false;
      const keys = await caches.keys();
      const urls = [];
      for (const k of keys) for (const r of await (await caches.open(k)).keys()) urls.push(r.url);
      return { sw, keys, urls };
    });
    console.log(`NOTE ae: service worker=${cache.sw}; caches=${JSON.stringify(cache.keys)}; entradas=${cache.urls.length}`);
    const foreign = cache.urls.filter((u) => new URL(u).origin !== ORIGIN || YT_HOST.test(new URL(u).hostname));
    assert(foreign.length === 0, `caché fuera del origen o de YouTube: ${foreign.slice(0, 3).join(", ")}`);
  });

  await check("ae. toda la suite: ninguna request a ytimg/googlevideo; a YouTube solo en aa, ab-ac o ae", async () => {
    const bad = ytRequests.filter((r) => /ytimg|googlevideo|ggpht/.test(r.host) || !["aa", "ab-ac", "ae"].includes(r.label));
    assert(bad.length === 0, `requests no permitidas: ${bad.slice(0, 5).map((r) => `[${r.label}] ${r.host} (${r.type})`).join(", ")}`);
    console.log(`NOTE ae: requests a YouTube registradas=${ytRequests.length} (todas tras tocar 'Ver video')`);
  });

  // o. Errores de consola y excepciones de todos los casos.
  // Ruido offline conocido: el <Link> de Next precarga rutas no cacheadas y falla sin red (no afecta la UI).
  const offlinePrefetch = allErrors.filter((e) => /^\[m\] .*(ERR_INTERNET_DISCONNECTED|ERR_FAILED)/.test(e));
  if (offlinePrefetch.length) console.log(`NOTE o: ${offlinePrefetch.length} errores ERR_INTERNET_DISCONNECTED durante el caso m (prefetch de Next sin red), no se cuentan`);
  const real = allErrors.filter((e) => !/favicon/i.test(e) && !offlinePrefetch.includes(e));
  const favicon404 = allErrors.filter((e) => /favicon/i.test(e));
  if (favicon404.length) console.log(`NOTE o: ${favicon404.length} 404 de favicon (se ignoran: el sitio no define favicon.ico, el ícono va por <link rel="icon">)`);
  results.push({ name: "o. sin pageerror ni console.error", ok: real.length === 0 });
  console.log(`${real.length === 0 ? "PASS" : "FAIL"} o. sin pageerror ni console.error${real.length ? ` (${real.length})` : ""}`);
  for (const e of real) console.log(`   - ${e}`);
} finally {
  await browser.close();
}

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
console.log(`\nRESUMEN: ${passed} PASS, ${failed} FAIL`);
process.exit(failed > 0 ? 1 : 0);
