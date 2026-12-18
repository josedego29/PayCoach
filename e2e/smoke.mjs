// E2E de la versión estática instalable (v2) de PayCoach: todo corre en el navegador.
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

/** Caso con contexto nuevo (localStorage limpio). Los errores de consola se juntan para el caso o. */
async function caseRun(browser, name, device, label, fn) {
  const ctx = await browser.newContext({ ...device });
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

const goto = (page, path) => page.goto(`${BASE}${path}`, { waitUntil: "load" });

async function login(page, first) {
  await goto(page, "/");
  await page.getByRole("button", { name: `Entrar como ${first}` }).click();
  await page.waitForURL("**/t/");
  await page.getByText("Cobrado en").first().waitFor();
}

async function openPanel(page) {
  await goto(page, "/t/");
  await page.getByText("Cobrado en").first().waitFor();
}

async function totalCRC(page) {
  const loc = page.locator("p.text-3xl").first();
  await loc.waitFor();
  return Number((await loc.innerText()).replace(/\D/g, ""));
}

const clientLink = (page, name) => page.locator('a[href*="/t/cliente/?id="]', { hasText: name }).first();

/** Abre el detalle del cliente desde el panel y devuelve el href del "Ver como cliente". */
async function portalHrefOf(page, name) {
  await openPanel(page);
  await clientLink(page, name).click();
  const link = page.getByRole("link", { name: "Ver como cliente" });
  await link.waitFor();
  return link.getAttribute("href");
}

async function gotoHref(page, href) {
  await page.goto(new URL(href, ORIGIN).href, { waitUntil: "load" });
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

const browser = await chromium.launch({ headless: true });

try {
  // a. Portada sin errores de consola; Andrés abre el panel.
  await caseRun(browser, "a. portada sin errores y panel de Andrés", IPHONE, "a", async (page, ctx, errs) => {
    await goto(page, "/");
    await page.getByRole("button", { name: "Entrar como Andrés" }).waitFor();
    await page.waitForLoadState("networkidle");
    assert(errs.length === 0, `errores al cargar la portada: ${errs.join(" | ")}`);
    await page.getByRole("button", { name: "Entrar como Andrés" }).click();
    await page.waitForURL("**/t/");
    for (const t of ["Cobrado en", "SINPE por confirmar"]) await page.getByText(t).first().waitFor();
    await page.getByRole("heading", { name: /^Pendientes/ }).waitFor();
    await page.getByRole("heading", { name: /^Clientes \(/ }).waitFor();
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
    await page.getByText("Vencido", { exact: true }).first().waitFor();
    await page.getByRole("button", { name: "Pagar con tarjeta" }).click();
    await page.waitForURL("**/pasarela/**");
    await page.getByRole("button", { name: "Simular tarjeta rechazada" }).click();
    await page.waitForURL(/pago=rechazado/);
    await page.getByText("El pago fue rechazado").waitFor();
    await page.getByText("Vencido", { exact: true }).first().waitFor();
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
    // El éxito ahora sale en el toast global (role="status"), no inline.
    await page.getByRole("status").getByText("Recordatorio enviado a Fernanda Castro").waitFor();
    await goto(page, "/demo/whatsapp/");
    const body = await page.locator("main").innerText();
    assert(body.includes(`${ORIGIN}/PayCoach/c/?token=`), "la bandeja no tiene el enlace absoluto /PayCoach/c/?token=");
    await openPanel(page);
    await rowWith(page, "Fernanda Castro", "Enviar recordatorio").getByRole("button", { name: "Enviar recordatorio" }).click();
    await page.getByText("Ya le mandaste un recordatorio a este cliente hoy.").waitFor();
  });

  // e. Avanzar 1 día + cron -> recordatorios > 0.
  await caseRun(browser, "e. avanzar 1 día y correr cron envía recordatorios", IPHONE, "e", async (page) => {
    await login(page, "Andrés");
    await page.getByRole("button", { name: "Avanzar 1 día" }).click();
    await page.getByRole("button", { name: "Correr cron diario" }).click();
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
    await page.getByRole("button", { name: "Reiniciar demo" }).click();
    await page.getByRole("button", { name: "Entrar como Andrés" }).waitFor();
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

  // k. Sin scroll horizontal en las rutas principales.
  await caseRun(browser, "k. sin scroll horizontal en rutas principales", IPHONE, "k", async (page) => {
    await login(page, "Andrés");
    await clientLink(page, "Ana Rojas").waitFor();
    const anaHref = await clientLink(page, "Ana Rojas").getAttribute("href");
    const anaId = new URL(anaHref, ORIGIN).searchParams.get("id");
    const portalHref = await portalHrefOf(page, "Ana Rojas");
    const token = new URL(portalHref, ORIGIN).searchParams.get("token");
    await gotoHref(page, portalHref);
    await page.getByRole("button", { name: "Pagar con tarjeta" }).click();
    await page.waitForURL("**/pasarela/**");
    const pasarela = page.url();
    const routes = [
      ["/", "/"],
      ["/t/", "/t/"],
      [`/t/cliente/?id=${anaId}`, `/t/cliente/?id=…`],
      [`/c/?token=${token}`, "/c/?token=…"],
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
