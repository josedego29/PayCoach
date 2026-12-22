// E2E de Flexivo (v6 + v7): recorre los flujos de las secciones "v6 — Flexivo" y "v7 — cambios pedidos por Bryan"
// de docs/DEMO_SPEC.md contra el sitio estático.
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

/** v7: Free/Pro desde la hoja Demo ("Free" o "Pro"). */
async function setPlan(page, plan) {
  await openDemoSheet(page);
  await demoDialog(page).getByRole("button", { name: plan, exact: true }).click();
  await closeDemo(page);
}

/** v7: activa PRO con el botón "Ver Flexivo PRO" de Ajustes (prueba simulada). */
async function activatePro(page) {
  await goto(page, "/t/ajustes/");
  await page.getByRole("button", { name: "Ver Flexivo PRO", exact: true }).click();
  await page.getByText("PRO activo", { exact: true }).first().waitFor();
}

/** v7: color de acento efectivo (rgb) del tema cliente, resuelto por el navegador. */
async function resolvedAccent(page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-theme="cliente"]') ?? document.body;
    const probe = document.createElement("span");
    probe.style.color = "var(--accent)";
    host.appendChild(probe);
    const rgb = getComputedStyle(probe).color;
    probe.remove();
    return rgb;
  });
}

/** v7: voseo. Con lookarounds Unicode, porque \b no reconoce "ú" como letra en JavaScript. */
const VOSEO_RE = /(?<![\p{L}])(tú|tienes|puedes|quieres|usted|ustedes|vosotros|queréis|tenéis|podéis|agenda tu|paga tu|elige|mira)(?![\p{L}])/giu;

/** v7: textos de sugerencia del panel del coach (los mismos que usa c1). */
const suggestionTexts = (page) => page.locator("p.rounded-xl.bg-bg").allInnerTexts();

/** v7: número que muestra el temporizador de descanso ("Quedan 90 segundos"). */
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
    ["i0. congelar 07:30 para ver las preguntas de asistencia (y PRO: el aviso de WhatsApp es solo PRO en v7)", async (page) => {
      await openPanel(page);
      await freezeAt(page, "07:30");
      await activatePro(page);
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
    ["j1. 'Ver Flexivo PRO' activa la prueba (v7: 'PRO activo')", async (page) => {
      await goto(page, "/t/ajustes/");
      await page.getByRole("button", { name: "Ver Flexivo PRO", exact: true }).click();
      await page.getByText("PRO activo", { exact: true }).first().waitFor();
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
      await page.getByText("PRO activo", { exact: true }).first().waitFor();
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
  await caseRun(browser, "p. Medidas (v7): un gráfico con selector Peso / % de grasa / Masa muscular, primer y último valor", IPHONE, "p", async (page) => {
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
    ["t2. sw.js con CACHE_VERSION v7 y service worker registrado", async (page) => {
      const sw = await page.request.get(`${BASE}/sw.js`);
      const body = await sw.text();
      assert(/CACHE_VERSION\s*=\s*"v7"/.test(body), "sw.js no tiene CACHE_VERSION v7");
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
  for (const path of ["/t/", "/t/clientes/", "/c/", "/c/agendar/", "/c/paquete/", "/t/agenda/", "/t/rutinas/", "/t/ajustes/personalizacion/", "/t/ajustes/paquetes/", "/c/medidas/", "/c/rutinas/"]) {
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
        "/t/agenda/", "/t/rutinas/", "/t/ajustes/personalizacion/",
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

  // =============================================================================================
  // v7 — cambios pedidos por Bryan (docs/DEMO_SPEC.md, sección "v7 — cambios pedidos por Bryan")
  // =============================================================================================

  // v7-A. Free y PRO
  await caseSteps(browser, IPHONE, "v7a", [
    ["v7-a1. la demo arranca en Free: Ajustes dice 'Probalo gratis' y no 'PRO activo'", async (page) => {
      await goto(page, "/t/ajustes/");
      await page.getByText("Probalo gratis", { exact: true }).waitFor();
      assert((await page.getByText("PRO activo", { exact: true }).count()) === 0, "la demo arrancó en PRO");
    }],
    ["v7-a2. en Ajustes, Personalización y el aviso por WhatsApp dicen 'Disponible en Pro' (WhatsApp apagado)", async (page) => {
      await goto(page, "/t/ajustes/");
      const perso = await page.locator('a[href$="/t/ajustes/personalizacion/"]').innerText();
      assert(perso.includes("Disponible en Pro"), `Personalización: "${perso.replace(/\n/g, " | ")}"`);
      const wa = page.getByRole("switch", { name: "Aviso por WhatsApp si no paga" });
      assert(await wa.isDisabled(), "el switch de WhatsApp no está deshabilitado en Free");
      assert((await wa.getAttribute("aria-checked")) === "false", "el switch de WhatsApp aparece encendido en Free");
    }],
    ["v7-a3. Personalización bloqueada en Free: 'Disponible en Pro' y 'Guardar' deshabilitado", async (page) => {
      await goto(page, "/t/ajustes/personalizacion/");
      await page.getByText("Disponible en Pro", { exact: true }).first().waitFor();
      assert(await page.getByRole("button", { name: "Guardar", exact: true }).isDisabled(), "'Guardar' no está deshabilitado en Free");
    }],
    ["v7-a4. Demo → Pro: Personalización sin aviso y 'Guardar' activo", async (page) => {
      await openPanel(page);
      await setPlan(page, "Pro");
      await goto(page, "/t/ajustes/personalizacion/");
      await page.getByRole("button", { name: "Guardar", exact: true }).waitFor();
      assert(!(await page.getByRole("button", { name: "Guardar", exact: true }).isDisabled()), "'Guardar' sigue deshabilitado con PRO");
      assert((await page.getByText("Disponible en Pro", { exact: true }).count()) === 0, "con PRO sigue el aviso 'Disponible en Pro'");
    }],
    ["v7-a5. guardar 'Andrés Fit', color Violeta y frase → 'Personalización guardada'", async (page) => {
      await goto(page, "/t/ajustes/personalizacion/");
      await page.getByLabel("Nombre de tu negocio").fill("Andrés Fit");
      await page.locator('[aria-label="Violeta"]').first().click();
      await page.getByLabel("Frase de bienvenida").fill("Vamos con todo, Valeria");
      await page.getByRole("button", { name: "Guardar", exact: true }).click();
      await page.getByText("Personalización guardada").first().waitFor();
    }],
    ["v7-a6. /c/ muestra 'Andrés Fit', la frase y el acento violeta (--accent)", async (page) => {
      await goto(page, "/c/");
      await page.getByText("Vamos con todo, Valeria").first().waitFor();
      assert((await page.getByText("Andrés Fit", { exact: false }).count()) > 0, "no aparece 'Andrés Fit' en /c/");
      const acc = await resolvedAccent(page);
      notes.push(`v7-a6 --accent con PRO violeta: ${acc}`);
      assert(acc === "rgb(183, 156, 255)", `--accent = ${acc}, se esperaba rgb(183, 156, 255) (#B79CFF)`);
    }],
    ["v7-a7. volver a Free: el cliente vuelve al turquesa y no muestra nombre ni frase de PRO", async (page) => {
      await openPanel(page);
      await setPlan(page, "Free");
      await goto(page, "/c/");
      await page.getByText("Hola, Valeria").first().waitFor();
      const acc = await resolvedAccent(page);
      notes.push(`v7-a7 --accent en Free: ${acc}`);
      assert(acc === "rgb(79, 224, 220)", `--accent en Free = ${acc}, se esperaba rgb(79, 224, 220) (#4FE0DC)`);
      assert((await page.getByText("Vamos con todo, Valeria").count()) === 0, "en Free sigue la frase de PRO");
      assert((await page.getByText("Andrés Fit").count()) === 0, "en Free sigue el nombre de PRO");
    }],
  ]);

  // v7-B. Límites Free (5 planes, 'Crear ejercicio nuevo' bloqueado; con PRO sí se puede crear)
  const createPlan = async (page, name) => {
    await goto(page, "/t/rutinas/");
    await page.getByRole("link", { name: "Crear plan nuevo", exact: true }).click();
    await page.waitForURL(/\/t\/rutina\//);
    await page.getByLabel("Nombre del plan").fill(name);
    await page.getByRole("button", { name: "Agregar", exact: true }).click();
    const dlg = page.getByRole("dialog", { name: "Biblioteca de ejercicios" });
    await dlg.locator("li button[aria-pressed]").nth(0).click();
    await dlg.getByRole("button", { name: /^Agregar a la rutina/ }).click();
    await page.getByRole("dialog", { name: "Biblioteca de ejercicios" }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
    await page.waitForURL(/\/t\/rutinas\/$/, { timeout: 5000 });
    await page.getByText(name).first().waitFor();
  };
  await caseSteps(browser, IPHONE, "v7b", [
    ["v7-b1. /t/rutinas/ en Free: 'N de 5 en Free' con menos de 5 y 'Crear plan nuevo' habilitado", async (page) => {
      await goto(page, "/t/rutinas/");
      const m = (await page.locator("body").innerText()).match(/(\d+) de 5 en Free/);
      assert(m, "no aparece 'N de 5 en Free'");
      notes.push(`v7-b1 planes al inicio: ${m[1]}`);
      assert(Number(m[1]) < 5, `ya hay ${m[1]} planes`);
      await page.getByRole("link", { name: "Crear plan nuevo", exact: true }).waitFor();
    }],
    ["v7-b2. se crean planes hasta 5; con 5 'Crear plan nuevo' queda bloqueado", async (page) => {
      await goto(page, "/t/rutinas/");
      const n = Number((await page.locator("body").innerText()).match(/(\d+) de 5 en Free/)[1]);
      for (let i = n; i < 5; i++) await createPlan(page, `Plan Free ${i + 1}`);
      await goto(page, "/t/rutinas/");
      await page.getByText("5 de 5 en Free").first().waitFor();
      assert((await page.getByText("Ya usaste tus 5 planes de Free").count()) === 1, "falta el aviso de límite");
      assert(await page.getByRole("button", { name: /Crear plan nuevo/ }).isDisabled(), "'Crear plan nuevo' no está bloqueado con 5 planes en Free");
    }],
    ["v7-b3. un 6.º plan desde el editor → error 'hasta 5 planes'", async (page) => {
      await goto(page, "/t/rutina/");
      await page.getByLabel("Nombre del plan").fill("Plan sexto");
      await page.getByRole("button", { name: "Agregar", exact: true }).click();
      const dlg = page.getByRole("dialog", { name: "Biblioteca de ejercicios" });
      await dlg.locator("li button[aria-pressed]").nth(0).click();
      await dlg.getByRole("button", { name: /^Agregar a la rutina/ }).click();
      await page.getByRole("dialog", { name: "Biblioteca de ejercicios" }).waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
      await page.getByText(/Con Flexivo Free podés tener hasta 5 planes/).first().waitFor();
    }],
    ["v7-b4. 'Crear ejercicio nuevo' bloqueado en Free", async (page) => {
      await goto(page, "/t/biblioteca/");
      const b = page.getByRole("button", { name: /Crear ejercicio nuevo/ });
      await b.waitFor();
      assert(await b.isDisabled(), "'Crear ejercicio nuevo' no está deshabilitado en Free");
    }],
    ["v7-b5. con PRO se puede crear un ejercicio", async (page) => {
      await openPanel(page);
      await setPlan(page, "Pro");
      await goto(page, "/t/biblioteca/");
      await page.getByRole("button", { name: "Crear ejercicio nuevo", exact: true }).click();
      await page.getByLabel("Nombre del ejercicio").fill("Remo en polea prueba v7");
      await page.getByLabel("Pasos (uno por línea)").fill("Sentate derecho\nTirá el agarre hacia el abdomen");
      await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
      await page.getByText("Remo en polea prueba v7").first().waitFor();
    }],
  ]);

  // v7-C. Paquetes
  await caseSteps(browser, IPHONE, "v7c", [
    ["v7-c1. agregar paquete 4 sesiones, a tu ritmo, 4 semanas, ₡25.000 → aparece en /c/paquete/", async (page) => {
      await goto(page, "/t/ajustes/paquetes/");
      await page.getByRole("button", { name: "Agregar paquete", exact: true }).click();
      const form = page.locator('form[aria-label="Paquete nuevo"]');
      await form.getByText("A tu ritmo", { exact: true }).click();
      await form.getByLabel("Sesiones", { exact: true }).fill("4");
      await form.getByLabel("Semanas de vigencia").fill("4");
      await form.getByLabel("Precio (₡)").fill("25000");
      await form.getByRole("button", { name: "Guardar paquete", exact: true }).click();
      await page.getByText("Paquete agregado").first().waitFor();
      await goto(page, "/c/paquete/");
      await page.getByRole("radio", { name: /^4 sesiones/ }).waitFor();
      const t = await page.getByRole("radio", { name: /^4 sesiones/ }).innerText();
      notes.push(`v7-c1 opción nueva en /c/paquete/: "${t.replace(/\n/g, " | ")}"`);
      assert(t.includes("₡25.000"), `opción sin el precio ₡25.000: "${t}"`);
    }],
    ["v7-c2. quitar el paquete de 4 sesiones → desaparece de /c/paquete/", async (page) => {
      await goto(page, "/t/ajustes/paquetes/");
      await page.getByRole("button", { name: "Quitar el paquete de 4 sesiones" }).click();
      await page.getByRole("button", { name: "Sí, quitar", exact: true }).click();
      await page.getByText("Paquete quitado").first().waitFor();
      await goto(page, "/c/paquete/");
      await page.getByRole("radio", { name: /^12 sesiones/ }).waitFor();
      assert((await page.getByRole("radio", { name: /^4 sesiones/ }).count()) === 0, "el paquete quitado sigue en /c/paquete/");
    }],
    ["v7-c3. cambiar el precio de la sesión extra → se ve en /c/paquete/", async (page) => {
      await goto(page, "/t/ajustes/paquetes/");
      await page.getByLabel("Precio de la sesión extra (₡)").fill("15000");
      await page.getByRole("button", { name: "Guardar precio", exact: true }).click();
      await page.getByText("Precio de la sesión extra actualizado").first().waitFor();
      await goto(page, "/c/paquete/");
      await page.getByText("₡15.000").first().waitFor();
    }],
  ]);

  // v7-D. Pestaña Rutinas en la barra del coach
  await caseSteps(browser, IPHONE, "v7d", [
    ["v7-d1. barra del coach: Panel · Clientes · Rutinas · Ajustes; 'Rutinas' lleva a /t/rutinas/ y queda activa", async (page) => {
      await openPanel(page);
      const nav = page.getByRole("navigation", { name: "Navegación principal" });
      const labels = (await nav.locator("li").allInnerTexts()).map((s) => s.trim());
      assert(JSON.stringify(labels) === JSON.stringify(["Panel", "Clientes", "Rutinas", "Ajustes"]), `pestañas: ${JSON.stringify(labels)}`);
      await nav.getByRole("link", { name: "Rutinas", exact: true }).click();
      await page.waitForURL(/\/t\/rutinas\/$/);
      assert((await nav.getByRole("link", { name: "Rutinas", exact: true }).getAttribute("aria-current")) === "page", "'Rutinas' no queda activa");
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
      await page.waitForFunction(() => [...document.querySelectorAll("ol > li")].some((li) => li.innerText.includes("Esteban") && /4:00\s+p\. m\./.test(li.innerText)));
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
      assert((await page.locator("ol > li", { hasText: "Valeria" }).count()) === 0, "Valeria sigue en la agenda de hoy");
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
      await page.waitForFunction(() => [...document.querySelectorAll("ol > li")].some((li) => li.innerText.includes("Valeria") && /10:00\s+a\. m\./.test(li.innerText)));
    }],
    ["v7-e8. Valeria vuelve a 'Te falta agendar 1 sesión' tras agendar", async (page) => {
      await goto(page, "/c/");
      await page.getByText(/Te falta agendar 1 sesión/).first().waitFor();
    }],
  ]);

  // v7-F. Mensajes en primera persona
  await caseSteps(browser, IPHONE, "v7f", [
    ["v7-f1. sugerencias del panel (8 vueltas de 'Otro mensaje') sin tuteo ni usted", async (page) => {
      await openPanel(page);
      const seen = new Set();
      for (let i = 0; i < 8; i++) {
        for (const t of await suggestionTexts(page)) seen.add(t);
        await page.getByRole("button", { name: "Otro mensaje" }).first().click();
        await page.waitForTimeout(150);
      }
      const list = [...seen];
      notes.push(`v7-f1 sugerencias distintas leídas: ${list.length}`);
      assert(list.length > 0, "no se leyó ninguna sugerencia");
      const bad = list.filter((t) => [...t.matchAll(VOSEO_RE)].length > 0);
      assert(bad.length === 0, `sugerencias con tuteo/usted: ${bad.join(" || ")}`);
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
      "/", "/t/", "/t/notificaciones/", "/t/clientes/", "/t/clientes/nuevo/", `/t/cliente/?id=${ids[0]}`, "/t/favoritas/",
      `/t/rutina/?cliente=${ids[0]}`, "/t/rutina/", "/t/rutinas/", "/t/biblioteca/", "/t/agenda/", "/t/ajustes/", "/t/ajustes/paquetes/",
      "/t/ajustes/mensajes/", "/t/ajustes/personalizacion/", "/t/reporte/", "/c/", "/c/rutinas/", "/c/medidas/", "/c/ajustes/",
      "/c/agendar/", "/c/paquete/", "/c/?token=token-inventado-123",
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

  // v7-H. Cliente: Inicio, botón +, Medidas, temporizador, peso por ejercicio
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
    ["v7-h2. botón '+' con fondo ámbar (degradado F6C766 → FFB37A), distinto del acento turquesa", async (page) => {
      const bg = await page.getByRole("button", { name: "Agendar o pagar", exact: true }).evaluate((el) => {
        const cs = getComputedStyle(el);
        return { image: cs.backgroundImage, color: cs.backgroundColor };
      });
      const acc = await resolvedAccent(page);
      notes.push(`v7-h2 botón +: ${JSON.stringify(bg)} · acento ${acc}`);
      assert(/gradient/.test(bg.image) && /246, 199, 102/.test(bg.image) && /255, 179, 122/.test(bg.image), `fondo del '+' = ${JSON.stringify(bg)}`);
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
    ["v7-h4. Free: 'Registrar peso' deshabilitado con 'Disponible en Pro' y el historial se ve", async (page) => {
      await goto(page, "/c/rutinas/");
      assert(await page.getByRole("button", { name: "Registrar peso: disponible en Pro" }).first().isDisabled(), "'Registrar peso' no está deshabilitado en Free");
      await page.getByText("Último: 27,5 kg × 8").first().waitFor();
    }],
    ["v7-h5. Pro: registrar 30 kg × 8 → 'Último: 30 kg × 8'", async (page) => {
      await openPanel(page);
      await setPlan(page, "Pro");
      await goto(page, "/c/rutinas/");
      await page.getByRole("button", { name: "Registrar peso", exact: true }).first().click();
      await page.getByLabel("Peso (kg)").first().fill("30");
      await page.getByLabel("Reps (opcional)").first().fill("8");
      await page.getByRole("button", { name: "Guardar", exact: true }).first().click();
      await page.getByText("Último: 30 kg × 8").first().waitFor();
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
