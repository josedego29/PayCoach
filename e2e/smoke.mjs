// E2E de Flexivo (v6): recorre los flujos de la sección "v6 — Flexivo" de docs/DEMO_SPEC.md contra el sitio estático.
// Uso: BASE_URL=http://localhost:3400/PayCoach node e2e/smoke.mjs
// Cada caso usa un contexto nuevo (localStorage limpio) y imprime PASS/FAIL. Exit 1 si algo falla.
// La hora del panel se congela con el modo Demo (píldora "Demo" → Hora → Congelar → 07:30) para que la
// prueba no dependa de la hora real. Los hosts de YouTube nunca salen a red: se responde vacío y se registran.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("/opt/node-tools/node_modules/playwright");

const BASE = (process.env.BASE_URL ?? "http://localhost:3400/PayCoach").replace(/\/$/, "");
const ORIGIN = new URL(BASE).origin;
const BASE_PATH_NAME = new URL(BASE).pathname.replace(/\/$/, "");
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
      await page.getByText("Hola, Valeria").waitFor();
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
        const sec = page.locator("section", { hasText: "Cobrado en" }).first();
        const txt = await sec.innerText();
        notes.push(`b1 cifra: ${txt.replace(/\n/g, " | ")}`);
        assert(/₡\d{1,3}(\.\d{3})+/.test(txt), `cifra sin formato ₡ y miles: ${txt.replace(/\n/g, " | ")}`);
      }],
      ["b2. agenda de hoy: 4 sesiones (Valeria, Daniel, Mariana, Esteban)", async (page) => {
        const rows = page.locator("ol > li");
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
      ["b4. 'Asistió' en Valeria → queda marcada (ícono de verificación)", async (page) => {
        await goto(page, "/t/");
        const row = page.locator("ol > li", { hasText: "Valeria" });
        await row.getByRole("button", { name: /^Asistió$/ }).click();
        await row.getByRole("button", { name: /Asistió\. Tocá para corregir/ }).waitFor();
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
      ["b6. tocar la marca la deshace (vuelve 'Asistió' y 5 de 8)", async (page) => {
        await goto(page, "/t/");
        const row = page.locator("ol > li", { hasText: "Valeria" });
        await row.getByRole("button", { name: /Tocá para corregir/ }).click();
        await row.getByRole("button", { name: "Deshacer marca" }).click();
        await row.getByRole("button", { name: /^Asistió$/ }).waitFor();
        await goto(page, "/t/clientes/");
        const t = await page.locator('a[href*="/t/cliente/?id="]', { hasText: "Valeria" }).first().innerText();
        assert(t.includes("5 de 8"), `tras deshacer: ${t.replace(/\n/g, " | ")}`);
      }],
    ]);
  }

  // c. Mensajes
  await caseSteps(browser, IPHONE, "c", [
    ["c1. 'Otro mensaje' cambia el texto de la sugerencia", async (page) => {
      await openPanel(page);
      const msg = page.locator("p.rounded-xl.bg-bg").first();
      const a = await msg.innerText();
      await page.getByRole("button", { name: "Otro mensaje" }).first().click();
      await page.waitForTimeout(200);
      const b = await page.locator("p.rounded-xl.bg-bg").first().innerText();
      assert(a !== b, `el texto no cambió: "${a}"`);
    }],
    ["c2. 'Enviar mensaje' → muestra 'Enviado'", async (page) => {
      await page.getByRole("button", { name: "Enviar mensaje" }).first().click();
      await page.getByRole("button", { name: /Enviado/ }).first().waitFor();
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

  // i. Notificaciones y ajuste de WhatsApp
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

  // j. Ajustes del coach
  await caseSteps(browser, IPHONE, "j", [
    ["j1. 'Ver Flexivo PRO' activa la prueba", async (page) => {
      await goto(page, "/t/ajustes/");
      await page.getByText("Ver Flexivo PRO", { exact: true }).click();
      await page.getByText("PRO de prueba activo").first().waitFor();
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
      await page.getByText("PRO de prueba activo").first().waitFor();
    }],
  ]);

  // k. Cliente Inicio
  await caseRun(browser, "k. cliente Inicio: saludo, paquete, meta, racha, mensaje con corazón, sesiones", IPHONE, "k", async (page) => {
    await goto(page, "/c/");
    await page.getByText("Hola, Valeria").first().waitFor();
    for (const t of ["Paquete pagado", "₡45.000", "Tu meta", "5 de 8 sesiones", "Racha de 5", "Tus sesiones", "Te falta agendar"]) {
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
      const sessionsBefore = await page.locator("ol > li").count();
      await page.getByRole("link", { name: /Agendar/ }).first().click();
      await page.waitForURL(/\/c\/agendar\/$/);
      await page.getByRole("radiogroup", { name: "Espacios libres" }).getByRole("radio").first().click();
      await page.getByRole("button", { name: "Confirmar sesión" }).click();
      await page.waitForURL(/\/c\/$/);
      await page.getByText("Hola, Valeria").first().waitFor();
      const sessionsAfter = await page.locator("ol > li").count();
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
    ["n2. SINPE con referencia → 'esperando que Andrés lo confirme' y no deja pagar de nuevo", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Pagar por SINPE en su lugar" }).click();
      await page.getByPlaceholder("Ej. 123456").fill("REF123456");
      await page.getByRole("button", { name: "Ya hice el SINPE", exact: true }).click();
      await page.getByText("esperando que Andrés lo confirme").waitFor();
      assert((await page.getByRole("button", { name: "Ya hice el SINPE", exact: true }).count()) === 0, "se puede volver a enviar el SINPE");
      assert((await page.getByRole("button", { name: /^Pagar ₡/ }).count()) === 0, "se ofrece pagar de nuevo");
      await page.reload({ waitUntil: "load" });
      await page.getByText("esperando que Andrés lo confirme").waitFor();
      assert((await page.getByRole("button", { name: /^Pagar ₡/ }).count()) === 0, "tras recargar se puede pagar de nuevo");
    }],
  ]);
  await caseSteps(browser, IPHONE, "n-extra", [
    ["n3. 'Sumar 1' suma una sesión al paquete", async (page) => {
      await goto(page, "/c/paquete/");
      await page.getByRole("button", { name: "Sumar 1", exact: true }).click();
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

  // p. Medidas
  await caseRun(browser, "p. Medidas: 5 gráficos con primer y último valor", IPHONE, "p", async (page) => {
    await goto(page, "/c/medidas/");
    const expected = {
      Peso: ["78,9", "72,4"],
      Cintura: ["88", "81"],
      Pecho: ["96", "98"],
      Brazo: ["32,5", "34,5"],
      Muslo: ["56", "57"],
    };
    for (const [label, [first, last]] of Object.entries(expected)) {
      await page.getByRole("heading", { name: label, exact: true }).waitFor();
      const chart = page.locator(`[aria-label^="${label}:"]`).first();
      const al = (await chart.getAttribute("aria-label")) ?? "";
      assert(al.includes(first) && al.includes(last), `${label}: aria-label = "${al}"`);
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
    ["t1. manifest: name 'Flexivo', theme_color #07151C, íconos 192/512 responden 200", async (page) => {
      await goto(page, "/");
      const link = await page.locator('link[rel="manifest"]').count();
      assert(link === 1, `link rel=manifest: ${link}`);
      const res = await page.request.get(`${BASE}/manifest.webmanifest`);
      assert(res.status() === 200, `manifest HTTP ${res.status()}`);
      const m = await res.json();
      assert(m.name === "Flexivo", `name = ${m.name}`);
      assert(String(m.theme_color).toLowerCase() === "#07151c", `theme_color = ${m.theme_color}`);
      for (const size of ["192x192", "512x512"]) {
        const icon = m.icons.find((i) => i.sizes === size);
        assert(icon, `falta ícono ${size}`);
        const r = await page.request.get(absUrl(icon.src).href);
        assert(r.status() === 200, `ícono ${size} HTTP ${r.status()}`);
      }
    }],
    ["t2. sw.js con CACHE_VERSION v6 y service worker registrado", async (page) => {
      const sw = await page.request.get(`${BASE}/sw.js`);
      const body = await sw.text();
      assert(/CACHE_VERSION\s*=\s*"v6"/.test(body), "sw.js no tiene CACHE_VERSION v6");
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

  // u. Zonas táctiles ≥ 44 px
  for (const path of ["/t/", "/t/clientes/", "/c/", "/c/agendar/", "/c/paquete/"]) {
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
      const routes = [
        "/", "/t/", "/t/notificaciones/", "/t/clientes/", "/t/clientes/nuevo/", `/t/cliente/?id=${vid}`,
        "/t/favoritas/", `/t/rutina/?cliente=${vid}`, "/t/biblioteca/", "/t/ajustes/", "/t/ajustes/paquetes/",
        "/t/ajustes/mensajes/", "/t/reporte/", "/c/", "/c/rutinas/", "/c/medidas/", "/c/ajustes/", "/c/agendar/", "/c/paquete/",
      ];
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
