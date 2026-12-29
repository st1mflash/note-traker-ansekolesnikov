import { test, expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
if (existsSync(resolve("../.env"))) process.loadEnvFile(resolve("../.env"));
const password = "browser-test-password";
async function register(page: Page, prefix = "reader") {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Создать аккаунт" }).click();
  await expect(
    page.getByRole("heading", { name: "Мои записки." }),
  ).toBeVisible();
  return email;
}
async function create(page: Page, title: string, tag = "") {
  await page
    .getByRole("button", { name: "Новая записка", exact: true })
    .click();
  await page.getByLabel(/^Заголовок/).fill(title);
  await page.getByLabel(/^Текст/).fill("Сохранено в браузерном сценарии.");
  if (tag) await page.getByLabel(/^Теги/).fill(tag);
  await page.getByRole("button", { name: "Сохранить записку" }).click();
  await expect(
    page.getByRole("dialog", { name: "Просмотр записки" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Закрыть редактор" }).click();
}

test("полный цикл: регистрация, правка, порядок, перезагрузка, изоляция, удаление", async ({
  page,
}) => {
  const email = await register(page, "alice");
  await expect(
    page.getByText("Записок пока нет", { exact: true }),
  ).toBeVisible();
  await create(page, "Первая браузерная записка", "идеи");
  await create(page, "Вторая браузерная записка", "дом");
  await page
    .getByRole("button", {
      name: "Открыть: Первая браузерная записка",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Редактировать", exact: true })
    .click();
  await page.getByLabel(/^Заголовок/).fill("Обновлённая записка");
  await page.getByRole("button", { name: "Сохранить записку" }).click();
  await expect(page.getByRole("dialog")).toContainText("Обновлённая записка");
  await page.getByRole("button", { name: "Закрыть редактор" }).click();
  await page
    .getByRole("button", { name: "Поднять: Обновлённая записка", exact: true })
    .click();
  await expect(page.locator(".note-card").first()).toContainText(
    "Обновлённая записка",
  );
  await page.reload();
  await expect(page.locator(".note-card").first()).toContainText(
    "Обновлённая записка",
  );
  const id = await page
    .locator(".note-card")
    .first()
    .getAttribute("data-note-id");
  await page.getByRole("button", { name: /^идеи/ }).click();
  await expect(page.locator(".note-card")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Перетащить:/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Сбросить фильтр ×" }).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "С возвращением" }),
  ).toBeVisible();
  await register(page, "bob");
  await expect(
    page.getByText("Записок пока нет", { exact: true }),
  ).toBeVisible();
  const token = await page.evaluate(() =>
    localStorage.getItem("listok.session"),
  );
  const foreign = await page.request.get(`/api/notes/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(foreign.status()).toBe(404);
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Войти в Листок" }).click();
  await page
    .getByRole("button", { name: "Открыть: Обновлённая записка", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Удалить записку", exact: true })
    .click();
  await page.getByRole("button", { name: "Оставить", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("button", { name: "Удалить записку", exact: true })
    .click();
  await page.getByRole("button", { name: "Да, удалить", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Открыть: Обновлённая записка",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("черновик, повторное создание и возврат фокуса", async ({ page }) => {
  await register(page);
  await page
    .getByRole("button", { name: "Новая записка", exact: true })
    .click();
  await page.getByLabel(/^Теги/).fill("ещё не подтверждённый тег");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Новая записка" }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Новая записка", exact: true })
    .click();
  await expect(page.getByLabel(/^Теги/)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Новая записка", exact: true }),
  ).toBeFocused();
});

test("истёкшая сессия очищает доску", async ({ page }) => {
  await register(page);
  await create(page, "Только до выхода");
  await page.evaluate(() =>
    localStorage.setItem("listok.session", "invalid-session"),
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "С возвращением" }),
  ).toBeVisible();
  await expect(
    page.getByText("Сессия истекла, войдите снова", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".note-card")).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem("listok.session")),
  ).toBeNull();
});

test("демонстрационная доска: 20 карточек, клавиатура и мобильная ширина", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("demo@listok.local");
  await page
    .getByLabel("Пароль", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Войти в Листок" }).click();
  await expect(page.locator(".note-card")).toHaveCount(20);
  mkdirSync(resolve("../docs/screenshots"), { recursive: true });
  await page.screenshot({
    path: resolve("../docs/screenshots/board-desktop.png"),
    fullPage: true,
  });
  // Keyboard sensor: grab the first card, move to its neighbour, then drop.
  const original = await page
    .locator(".note-card")
    .first()
    .getAttribute("data-note-id");
  const handle = page.getByRole("button", { name: /^Перетащить:/ }).first();
  await handle.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(page.locator(".note-card").first()).not.toHaveAttribute(
    "data-note-id",
    original!,
  );
  // Restore the demonstration order for repeatable screenshots and tests.
  const notes = await page.request.get("/api/notes", {
    headers: {
      Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("listok.session"))}`,
    },
  });
  const rows = await notes.json();
  const moved = rows.find((row: { id: string }) => row.id === original);
  await page.request.post(`/api/notes/${moved.id}/move`, {
    headers: {
      Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("listok.session"))}`,
    },
    data: { prevId: null, nextId: rows[0].id },
  });
  await page.reload();
  await expect(page.locator(".note-card")).toHaveCount(20);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: resolve("../docs/screenshots/board-mobile.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: /^Открыть:/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: resolve("../docs/screenshots/editor-mobile.png"),
  });
});

test("перетаскивание мышью", async ({ page }) => {
  await register(page, "pointer");
  await create(page, "Карточка снизу");
  await create(page, "Карточка сверху");
  const handles = page.getByRole("button", { name: /^Перетащить:/ });
  const from = await handles.nth(0).boundingBox();
  const to = await handles.nth(1).boundingBox();
  if (!from || !to) throw new Error("Drag handles must be visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    from.x + from.width / 2 + 12,
    from.y + from.height / 2 + 12,
    { steps: 4 },
  );
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 15,
  });
  await page.mouse.up();
  await expect(page.locator(".note-card").first()).toContainText(
    "Карточка снизу",
  );
  await page.reload();
  await expect(page.locator(".note-card").first()).toContainText(
    "Карточка снизу",
  );
});

test("перетаскивание касанием на телефоне", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await register(page, "touch");
    await create(page, "Нижняя карточка");
    await create(page, "Верхняя карточка");
    const handles = page.getByRole("button", { name: /^Перетащить:/ });
    const from = await handles.nth(0).boundingBox();
    const to = await handles.nth(1).boundingBox();
    if (!from || !to) throw new Error("Touch handles must be visible");
    const cdp = await context.newCDPSession(page);
    const x = from.x + from.width / 2;
    const y = from.y + from.height / 2;
    const targetY = to.y + to.height / 2;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y, id: 1 }],
    });
    await page
      .locator(".note-card.dragging")
      .first()
      .waitFor({ state: "visible" });
    for (let step = 1; step <= 15; step++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y + ((targetY - y) * step) / 15, id: 1 }],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator(".note-card").first()).toContainText(
      "Нижняя карточка",
    );
  } finally {
    await context.close();
  }
});

test("повторное сохранение второй записки не создаёт лишние карточки", async ({
  page,
}) => {
  await register(page, "single-save");
  await create(page, "Первая без повторов");
  let submissions = 0;
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/notes"
    )
      submissions++;
  });
  await page
    .getByRole("button", { name: "Новая записка", exact: true })
    .click();
  await page.getByLabel(/^Заголовок/).fill("Вторая без повторов");
  await page.locator("form.editor-form").evaluate((form) => {
    for (let index = 0; index < 3; index++)
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
  });
  await expect(
    page.getByRole("dialog", { name: "Просмотр записки" }),
  ).toBeVisible();
  await expect(page.locator(".note-card")).toHaveCount(2);
  expect(submissions).toBe(1);
  await page.reload();
  await expect(page.locator(".note-card")).toHaveCount(2);
});
