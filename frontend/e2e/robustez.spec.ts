import { expect, type Page, test } from "@playwright/test";

// Respuestas de la API controladas por la prueba: así se provocan carreras y fallos que en la demo dependen del azar.

const evento = (cambios = {}) => ({
  id: "e1", source: "github", delivery_id: "d1", event_type: "push", status: "delivered", attempts: 1,
  next_attempt_at: "2026-01-01T10:00:00", last_error: null, received_at: "2026-01-01T10:00:00",
  delivered_at: null, payload: "{}", outbound: {}, attempt_history: [], ...cambios,
});

/** El detalle de e1 recorre `respuestas` (null = fallo del servidor) y se queda en la última. */
async function sondeo(page: Page, respuestas: (object | null)[]) {
  let n = 0;
  await page.route("**/api/events/e1", (r) => {
    const cuerpo = respuestas[Math.min(n++, respuestas.length - 1)];
    return cuerpo ? r.fulfill({ json: cuerpo }) : r.fulfill({ status: 503, json: { detail: "servidor ocupado" } });
  });
}

test("«Saltar al contenido» lleva el foco al contenido sin cambiar de vista", async ({ page }) => {
  await page.goto("/#/dead");
  await expect(page.getByRole("heading", { name: "Eventos fallidos" })).toBeVisible();
  await page.getByRole("link", { name: "Saltar al contenido" }).press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await expect(page.getByRole("heading", { name: "Eventos fallidos" })).toBeVisible();
});

test("una respuesta lenta del filtro anterior no pisa la del actual", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T10:00:01Z")); // sin sondeo que lo corrija después
  let soltar!: () => void;
  const lenta = new Promise<void>((ok) => (soltar = ok));
  await page.route("**/api/events?*", async (r) => {
    const status = new URL(r.request().url()).searchParams.get("status");
    if (status === "dead") await lenta;
    await r.fulfill({ json: { total: 1, items: [evento({ status: status ?? "received" })] } });
  });
  await page.goto("/#/events");
  await page.getByLabel("Estado").selectOption("dead");
  await page.getByLabel("Estado").selectOption("delivered");
  const fila = page.locator("tbody tr");
  await expect(fila).toContainText("Entregado");
  const tardia = page.waitForResponse(/status=dead/);
  soltar();
  await (await tardia).finished();
  await page.clock.runFor(100); // deja que React pinte, sin llegar al siguiente sondeo
  await expect(fila).toContainText("Entregado");
});

test("si la página actual se queda vacía se puede volver atrás", async ({ page }) => {
  await page.route("**/api/events?*", (r) => {
    const segunda = new URL(r.request().url()).searchParams.get("offset") === "25";
    const items = Array.from({ length: 25 }, (_, i) => evento({ id: `e${i}` }));
    return r.fulfill({ json: segunda ? { total: 25, items: [] } : { total: 26, items } });
  });
  await page.goto("/#/events");
  await page.getByRole("button", { name: "Siguiente" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await page.getByRole("button", { name: "Anterior" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(25);
});

test("un filtro sin resultados no dice que no haya eventos", async ({ page }) => {
  await page.route("**/api/events?*", (r) => r.fulfill({ json: { total: 0, items: [] } }));
  await page.goto("/#/events");
  await expect(page.locator(".empty")).toContainText("Aún no hay eventos");
  await page.getByLabel("Estado").selectOption("dead");
  await expect(page.locator(".empty")).toHaveText("Ningún evento con este filtro.");
});

test("un reintento que el sondeo no llegó a ver no rompe el lienzo", async ({ page }) => {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(e.message));
  // Con esperas de menos de 1 s, el sondeo puede ver dos intentos seguidos en «processing».
  await sondeo(page, [
    evento({ status: "processing", attempts: 0 }),
    evento({ status: "processing", attempts: 1 }),
    evento({ status: "delivered", attempts: 2 }),
  ]);
  await page.goto("/#/events/e1");
  await expect(page.locator(".flow-caption")).toHaveText("Entregado al intento 2, tras 1 fallo(s).");
  expect(errores).toEqual([]);
});

test("un fallo puntual al refrescar no borra el detalle", async ({ page }) => {
  await sondeo(page, [evento({ status: "processing", attempts: 0 }), null]);
  await page.goto("/#/events/e1");
  await expect(page.getByRole("alert")).toContainText("servidor ocupado");
  await expect(page.getByRole("heading", { name: /Evento push/ })).toBeVisible();
});

test("con movimiento reducido tampoco giran ni laten los pseudoelementos", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await sondeo(page, [evento({ status: "processing", attempts: 0 })]);
  await page.goto("/#/events/e1");
  const animacion = (sel: string) =>
    page.locator(sel).evaluate((el) => getComputedStyle(el, "::before").animationName);
  expect(await animacion(".node.busy")).toBe("none");
  expect(await animacion(".pill.live")).toBe("none");
});
