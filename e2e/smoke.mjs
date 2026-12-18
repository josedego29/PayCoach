// Smoke e2e del demo PayCoach. Uso: BASE_URL=http://localhost:3100 node e2e/smoke.mjs
// Cada caso imprime PASS/FAIL. Exit code 1 si alguno falla.
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  const require = createRequire(import.meta.url);
  ({ chromium } = require("/opt/node-tools/node_modules/playwright"));
}

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SECRET = process.env.MOCK_WEBHOOK_SECRET ?? "demo-secret";
const CRON = process.env.CRON_SECRET ?? "demo-cron";
const MONTH = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit" })
  .format(new Date())
  .slice(0, 7);

let failed = 0;
const ids = {}; // ids capturados en runtime

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}: ${String(err?.message ?? err).split("\n")[0]}`);
  }
}

async function resetDemo(page) {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Reiniciar demo" }).click();
  await page.waitForLoadState("networkidle");
}

async function loginAs(page, firstName) {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: `Entrar como ${firstName}` }).click();
  await page.waitForLoadState("networkidle");
}

async function totalNumber(page) {
  await page.goto(`${BASE}/t`);
  const txt = await page.locator("p.text-3xl").first().innerText();
  return Number(txt.replace(/\D/g, ""));
}

/** Id de cliente a partir del enlace de su nombre en /t. */
async function clientIdByName(page, name) {
  await page.goto(`${BASE}/t`);
  const href = await page.locator(`a[href^="/t/clientes/"]`, { hasText: name }).first().getAttribute("href");
  assert(href, `no encontré el enlace de ${name} en /t`);
  return href.split("/").pop();
}

/** Token del enlace /c/[token] leído del detalle del cliente. */
async function portalTokenFor(page, clientId) {
  await page.goto(`${BASE}/t/clientes/${clientId}`);
  const m = (await page.content()).match(/\/c\/([0-9a-f-]{36})/);
  assert(m, `no encontré el enlace /c/ en el detalle ${clientId}`);
  return m[1];
}

/** Botón de la fila (li) de la lista de pendientes que contiene el nombre. */
function rowButton(page, name, label) {
  return page
    .locator("section", { has: page.locator("#sec-pend") })
    .locator("li")
    .filter({ hasText: name })
    .getByRole("button", { name: label });
}

/** Abre un enlace /c/[token] y falla si la página muestra error del servidor. */
async function openPortal(page, token) {
  await page.goto(`${BASE}/c/${token}`);
  await page.waitForLoadState("networkidle");
  const txt = await page.locator("body").innerText();
  assert(!/couldn.t load|A server error occurred/i.test(txt), "el enlace del cliente muestra 'A server error occurred' (error del servidor)");
}

function signedBody(event) {
  const raw = JSON.stringify(event);
  return { raw, sig: createHmac("sha256", SECRET).update(raw).digest("hex") };
}

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();

// a. Portada, panel de Andrés
await check("a. Portada carga, panel de Andrés muestra total, SINPE, pendientes y clientes", async () => {
  await resetDemo(page);
  const r = await page.goto(`${BASE}/`);
  assert(r && r.ok(), `portada respondió ${r?.status()}`);
  await loginAs(page, "Andrés");
  await page.goto(`${BASE}/t`);
  const txt = await page.locator("body").innerText();
  assert(/Cobrado en/i.test(txt), "falta el total cobrado del mes ('Cobrado en <mes>')");
  assert(txt.includes("SINPE por confirmar"), "falta 'SINPE por confirmar'");
  assert(txt.includes("Pendientes"), "falta 'Pendientes'");
  assert(txt.includes("Ana Rojas"), "faltan clientes (no aparece Ana Rojas)");
});

// b. Confirmar SINPE pendiente
await check("b. Confirmar SINPE pendiente: sale de la lista y el total sube", async () => {
  await page.goto(`${BASE}/t`);
  const before = await totalNumber(page);
  const sec = page.locator("#sec-sinpe").locator("..");
  const buttons = sec.getByRole("button", { name: "Confirmar" });
  const n0 = await buttons.count();
  assert(n0 > 0, "no hay SINPE pendiente para confirmar");
  await buttons.first().click();
  await page.waitForLoadState("networkidle");
  await page.goto(`${BASE}/t`);
  const n1 = await page.locator("#sec-sinpe").locator("..").getByRole("button", { name: "Confirmar" }).count();
  assert(n1 === n0 - 1, `pendientes pasó de ${n0} a ${n1}`);
  const after = await totalNumber(page);
  assert(after > before, `total no subió (${before} -> ${after})`);
});

// c. Pago con tarjeta por el enlace del cliente vencido
await check("c1. Rechazo de tarjeta en cliente vencido: mensaje de rechazo y sigue vencido", async () => {
  // Nota: el seed solo tiene un cliente vencido con tarjeta (Fernanda); se prueba el rechazo
  // antes del pago exitoso porque no hay otro cliente vencido con tarjeta.
  await loginAs(page, "Andrés");
  ids.fernanda = await clientIdByName(page, "Fernanda Castro");
  const token = await portalTokenFor(page, ids.fernanda);
  await openPortal(page, token);
  await page.getByText("Pagar con tarjeta", { exact: true }).click();
  await page.waitForURL(/mock-gateway\/checkout\//);
  await page.getByRole("button", { name: /Simular tarjeta rechazada/ }).click();
  await page.waitForURL(/pago=rechazado/);
  const txt = await page.locator("body").innerText();
  assert(/rechazado/i.test(txt), "no aparece el mensaje de rechazo");
  assert(/vencido/i.test(txt), "el cliente no aparece como vencido tras el rechazo");
});

await check("c2. Pago con tarjeta en pasarela simulada: vuelve con pago ok y estado 'Al día'", async () => {
  await openPortal(page, await portalTokenFor(page, ids.fernanda));
  await page.getByText("Pagar con tarjeta", { exact: true }).click();
  await page.waitForURL(/mock-gateway\/checkout\//);
  await page.getByRole("button", { name: /^Pagar ₡/ }).click();
  await page.waitForURL(/pago=ok/);
  const txt = await page.locator("body").innerText();
  assert(txt.includes("¡Pago recibido!"), "no aparece el mensaje de pago recibido");
  assert(/Al día/i.test(txt), "el estado no pasó a 'Al día'");
});

// d. Recordatorio por WhatsApp
await check("d. Enviar recordatorio aparece en /demo/whatsapp; segundo envío el mismo día da error", async () => {
  await loginAs(page, "Andrés");
  await page.goto(`${BASE}/t`);
  await rowButton(page, "Daniela Solís", "Enviar recordatorio").click();
  await page.waitForLoadState("networkidle");
  await page.goto(`${BASE}/demo/whatsapp`);
  assert((await page.locator("body").innerText()).includes("Daniela"), "el mensaje no aparece en /demo/whatsapp");
  await page.goto(`${BASE}/t`);
  await rowButton(page, "Daniela Solís", "Enviar recordatorio").click();
  await page.getByText(/Ya le mandaste un recordatorio/).waitFor({ timeout: 5000 });
});

// e. Reloj y cron
await check("e. 'Avanzar 1 día' y 'Correr cron diario' reportan recordatorios enviados > 0", async () => {
  await page.goto(`${BASE}/t`);
  await page.getByRole("button", { name: "Avanzar 1 día" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Correr cron diario" }).click();
  const statusMsg = page.getByRole("status").filter({ hasText: /recordatorio/ });
  await statusMsg.waitFor({ timeout: 15000 }).catch(() => {});
  const txt = await page.locator("body").innerText();
  const m = txt.match(/(\d+) recordatorio\(s\) enviado/i);
  assert(m, "el cron no reporta cantidad de recordatorios enviados");
  assert(Number(m[1]) > 0, `el cron reportó ${m[1]} enviados`);
});

// f. Plan gratis (Sofía)
await check("f1. Sofía no puede agregar un 4.º cliente (error visible)", async () => {
  await loginAs(page, "Sofía");
  await page.goto(`${BASE}/t/clientes/nuevo`);
  const nameInput = page.getByLabel(/nombre/i).first();
  if (await nameInput.count()) {
    await nameInput.fill("Cuarto Cliente");
    await page.getByLabel(/whatsapp/i).first().fill("8888-9999");
    await page.getByRole("button", { name: /guardar|agregar|crear/i }).first().click();
    await page.waitForLoadState("networkidle");
  }
  const txt = await page.locator("body").innerText();
  assert(/hasta 3 clientes|límite/i.test(txt), "no aparece error ni aviso de límite del plan gratis");
});

await check("f2. Enlace de cliente de Sofía ofrece solo SINPE manual", async () => {
  await loginAs(page, "Sofía");
  ids.marta = await clientIdByName(page, "Marta Fallas");
  const token = await portalTokenFor(page, ids.marta);
  ids.martaToken = token;
  await openPortal(page, token);
  const txt = await page.locator("body").innerText();
  assert(!txt.includes("Pagar con tarjeta"), "ofrece pago con tarjeta en plan gratis");
  assert(!txt.includes("Pagar con SINPE Móvil"), "ofrece SINPE automático en plan gratis");
  assert(txt.includes("SINPE Móvil"), "no ofrece SINPE manual");
});

await check("f3. Reportar referencia SINPE crea pago por confirmar visible en el panel de Sofía", async () => {
  await openPortal(page, ids.martaToken);
  await page.getByLabel(/Número de referencia/i).fill("SMK123456");
  await page.getByRole("button", { name: /Ya pagué, enviar referencia/ }).click();
  await page.waitForLoadState("networkidle");
  await loginAs(page, "Sofía");
  await page.goto(`${BASE}/t`);
  assert((await page.locator("body").innerText()).includes("SMK123456"), "la referencia no aparece en el panel de Sofía");
});

// g. Sesiones (Andrés)
await check("g. 'Descontar sesión' reduce el contador", async () => {
  await loginAs(page, "Andrés");
  await page.goto(`${BASE}/t`);
  const hrefs = await page.locator(`a[href^="/t/clientes/"]`).evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
  const readCount = (txt) => {
    const m = txt.match(/Sesiones restantes\D{0,20}(\d+)/i) ?? txt.match(/(\d+)\s*sesiones? restantes?/i);
    return m ? Number(m[1]) : null;
  };
  let done = false;
  for (const href of hrefs) {
    await page.goto(`${BASE}${href}`);
    const btn = page.getByRole("button", { name: "Descontar sesión" });
    if (!(await btn.count())) continue;
    const before = readCount(await page.locator("body").innerText());
    assert(before !== null, "no se muestra el contador de sesiones restantes");
    await btn.click();
    await page.waitForLoadState("networkidle");
    await page.goto(`${BASE}${href}`);
    const after = readCount(await page.locator("body").innerText());
    assert(after === before - 1, `contador pasó de ${before} a ${after}`);
    done = true;
    break;
  }
  assert(done, "no encontré un cliente de sesiones con 'Descontar sesión'");
});

// h. API
await check("h1. Webhook con firma inválida responde 401", async () => {
  const r = await fetch(`${BASE}/api/webhooks/payments`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-mock-signature": "0".repeat(64) },
    body: JSON.stringify({ id: "evt_bad", type: "payment.succeeded", data: {} }),
  });
  assert(r.status === 401, `respondió ${r.status}`);
});

await check("h2. /api/cron/daily sin auth 401; con Bearer demo-cron 200", async () => {
  const noAuth = await fetch(`${BASE}/api/cron/daily`);
  assert(noAuth.status === 401, `sin auth respondió ${noAuth.status}`);
  const ok = await fetch(`${BASE}/api/cron/daily`, { headers: { authorization: `Bearer ${CRON}` } });
  assert(ok.status === 200, `con auth respondió ${ok.status}`);
});

await check("h3. /api/reports/<mes> con cookie de Andrés 200 text/csv; sin cookie 401", async () => {
  const ok = await fetch(`${BASE}/api/reports/${MONTH}`, { headers: { cookie: "demo_trainer=trainer_andres" } });
  assert(ok.status === 200, `con cookie respondió ${ok.status}`);
  assert((ok.headers.get("content-type") ?? "").startsWith("text/csv"), `content-type ${ok.headers.get("content-type")}`);
  assert((await ok.text()).includes("Fecha,Cliente"), "el CSV no tiene encabezado");
  const no = await fetch(`${BASE}/api/reports/${MONTH}`);
  assert(no.status === 401, `sin cookie respondió ${no.status}`);
});

// i. Idempotencia del webhook
await check("i. Evento firmado válido enviado dos veces: segunda respuesta duplicate, sin segundo pago", async () => {
  await loginAs(page, "Andrés");
  ids.ana = await clientIdByName(page, "Ana Rojas");
  await openPortal(page, await portalTokenFor(page, ids.ana));
  await page.getByText("Pagar con tarjeta", { exact: true }).click();
  await page.waitForURL(/mock-gateway\/checkout\//);
  const sessionId = new URL(page.url()).pathname.split("/").pop();
  const event = {
    id: `evt_smoke_${Date.now()}`,
    type: "payment.succeeded",
    data: {
      sessionId,
      merchantAccountId: "acct_mock_andres",
      clientId: ids.ana,
      amountCRC: 35000,
      method: "card",
      reference: "ref_smoke_idem",
      gatewayFeeCRC: 1225,
      platformFeeCRC: 350,
    },
  };
  const { raw, sig } = signedBody(event);
  const post = () =>
    fetch(`${BASE}/api/webhooks/payments`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-mock-signature": sig },
      body: raw,
    });
  const r1 = await post();
  const j1 = await r1.json().catch(() => ({}));
  assert(r1.status === 200 && !j1.duplicate, `primer envío respondió ${r1.status} ${JSON.stringify(j1)}`);
  const r2 = await post();
  const j2 = await r2.json().catch(() => ({}));
  assert(r2.status === 200 && j2.duplicate === true, `segundo envío respondió ${r2.status} ${JSON.stringify(j2)}`);
  const csv = await (await fetch(`${BASE}/api/reports/${MONTH}`, { headers: { cookie: "demo_trainer=trainer_andres" } })).text();
  const rows = csv.split("\n").filter((l) => l.includes("ref_smoke_idem")).length;
  assert(rows === 1, `se registraron ${rows} pagos con la misma referencia, se esperaba 1`);
});

// j. Aislamiento
await check("j. Andrés no puede abrir un cliente de Sofía (404)", async () => {
  assert(ids.marta, "no hay id de cliente de Sofía (falló el caso f2)");
  const r = await fetch(`${BASE}/t/clientes/${ids.marta}`, {
    headers: { cookie: "demo_trainer=trainer_andres" },
    redirect: "manual",
  });
  assert(r.status === 404, `respondió ${r.status}`);
});

// k. Móvil
await check("k. Sin scroll horizontal en 390px: /t y /c/[token]", async () => {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await mobile.newPage();
  await loginAs(mp, "Andrés");
  await mp.goto(`${BASE}/t`);
  const w1 = await mp.evaluate(() => document.documentElement.scrollWidth);
  assert(w1 <= 390, `/t scrollWidth ${w1}`);
  await openPortal(mp, await portalTokenFor(mp, ids.ana));
  const w2 = await mp.evaluate(() => document.documentElement.scrollWidth);
  assert(w2 <= 390, `/c scrollWidth ${w2}`);
  await mobile.close();
});

// l. Sin pago doble (SINPE pendiente de Gabriel)
await check("l. Sin pago doble: con SINPE pendiente no hay métodos de pago; 'No me llegó' los devuelve", async () => {
  await resetDemo(page); // independiente del caso b, que confirma el primer SINPE de la lista
  await loginAs(page, "Andrés");
  const gabrielToken = await portalTokenFor(page, "client_gabriel");
  await openPortal(page, gabrielToken);
  let txt = await page.locator("body").innerText();
  assert(txt.includes("Ya reportaste un SINPE"), "no aparece 'Ya reportaste un SINPE' en el enlace de Gabriel");
  assert(!txt.includes("Pagar con tarjeta"), "ofrece 'Pagar con tarjeta' con un SINPE pendiente");
  assert(!txt.includes("Pagar con SINPE Móvil"), "ofrece 'Pagar con SINPE Móvil' con un SINPE pendiente");
  assert((await page.getByLabel(/Número de referencia/i).count()) === 0, "muestra 'Número de referencia' con un SINPE pendiente");

  await page.goto(`${BASE}/t`);
  const row = page.locator("#sec-sinpe").locator("..").locator("li").filter({ hasText: "Gabriel" });
  assert((await row.count()) > 0, "no aparece el SINPE de Gabriel en /t");
  await row.getByRole("button", { name: "No me llegó" }).click();
  await page.waitForLoadState("networkidle");

  await openPortal(page, gabrielToken);
  txt = await page.locator("body").innerText();
  assert(!txt.includes("Ya reportaste un SINPE"), "tras 'No me llegó' sigue apareciendo 'Ya reportaste un SINPE'");
  assert(
    txt.includes("Pagar con tarjeta") || txt.includes("Pagar con SINPE Móvil") || txt.includes("SINPE Móvil a tu entrenador"),
    "tras 'No me llegó' no vuelven los métodos de pago",
  );
});

await browser.close();
console.log(failed === 0 ? "RESULTADO: todos los casos pasaron" : `RESULTADO: ${failed} caso(s) fallaron`);
process.exit(failed === 0 ? 0 : 1);
