import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { api } from "../api/client";
import { makeNote } from "../test/fixtures";
import BoardPage from "./BoardPage";
import Editor from "./Editor";
import { emptyDraft } from "../domain/notes";
import type { Note } from "../api/types";
vi.mock("../auth/session", () => ({
  useSession: () => ({
    user: { id: "owner", email: "me@example.com" },
    logout: vi.fn(),
  }),
}));
let notes: Note[];
function board() {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={cache}>
      <MemoryRouter>
        <BoardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  notes = [makeNote(), makeNote({ id: "b", title: "Про дом", tags: ["дом"] })];
  vi.spyOn(api, "notes").mockImplementation(async () => [...notes]);
  vi.spyOn(api, "tags").mockResolvedValue(["дом", "идеи"]);
  vi.spyOn(api, "create").mockImplementation(async (data) => {
    const note = makeNote({
      ...data,
      id: "new",
      body: data.body ?? "",
      tags: data.tags ?? [],
    });
    notes = [note, ...notes];
    return note;
  });
  vi.spyOn(api, "edit").mockImplementation(async (id, data) => {
    const index = notes.findIndex((note) => note.id === id);
    notes[index] = { ...notes[index], ...data } as Note;
    return notes[index];
  });
  vi.spyOn(api, "remove").mockImplementation(async (id) => {
    notes = notes.filter((note) => note.id !== id);
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
describe("доска", () => {
  it("показывает карточки и фильтрует с логикой ИЛИ", async () => {
    const user = userEvent.setup();
    board();
    await screen.findByRole("button", { name: "Открыть: Первая мысль" });
    await user.click(screen.getByRole("button", { name: /^идеи/ }));
    expect(
      screen.queryByRole("button", { name: "Открыть: Про дом" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^дом/ }));
    expect(
      screen.getByRole("button", { name: "Открыть: Про дом" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Перетащить:/ }),
    ).not.toBeInTheDocument();
  });
  it("заново открывает пустой черновик после подтверждения", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    board();
    await screen.findByRole("button", { name: "Открыть: Первая мысль" });
    await user.click(screen.getByRole("button", { name: "Новая записка" }));
    await user.type(screen.getByLabelText(/^Заголовок/), "Черновик");
    await user.click(screen.getByRole("button", { name: "Новая записка" }));
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^Заголовок/)).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Закрыть редактор" }));
    expect(window.confirm).toHaveBeenCalledTimes(1);
  });
  it("защищает неподтверждённый тег при Escape", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    board();
    await screen.findByRole("button", { name: "Открыть: Первая мысль" });
    await user.click(screen.getByRole("button", { name: "Новая записка" }));
    await user.type(screen.getByLabelText(/^Теги/), "важно");
    await user.keyboard("{Escape}");
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("создаёт записку и открывает результат сохранения", async () => {
    const user = userEvent.setup();
    board();
    await screen.findByRole("button", { name: "Открыть: Первая мысль" });
    await user.click(screen.getByRole("button", { name: "Новая записка" }));
    await user.type(screen.getByLabelText(/^Заголовок/), "Моя новая мысль");
    await user.click(screen.getByRole("button", { name: "Сохранить записку" }));
    expect(
      await screen.findByRole("dialog", { name: "Просмотр записки" }),
    ).toHaveTextContent("Моя новая мысль");
    expect(api.create).toHaveBeenCalledWith({
      title: "Моя новая мысль",
      body: "",
      tags: [],
    });
  });
  it("отмена правки возвращает в просмотр", async () => {
    const user = userEvent.setup();
    board();
    await user.click(
      await screen.findByRole("button", { name: "Открыть: Первая мысль" }),
    );
    await user.click(screen.getByRole("button", { name: "Редактировать" }));
    await user.click(screen.getByRole("button", { name: "Отмена" }));
    expect(
      screen.getByRole("dialog", { name: "Просмотр записки" }),
    ).toBeInTheDocument();
    expect(api.edit).not.toHaveBeenCalled();
  });
  it("удаляет только после подтверждения", async () => {
    const user = userEvent.setup();
    board();
    await user.click(
      await screen.findByRole("button", { name: "Открыть: Первая мысль" }),
    );
    await user.click(screen.getByRole("button", { name: "Удалить записку" }));
    expect(api.remove).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Оставить",
      }),
    );
    expect(api.remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Удалить записку" }));
    await user.click(screen.getByRole("button", { name: "Да, удалить" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("button", { name: "Открыть: Первая мысль" }),
    ).not.toBeInTheDocument();
  });
  it("не сохраняет невалидную форму", async () => {
    const user = userEvent.setup();
    board();
    await screen.findByRole("button", { name: "Открыть: Первая мысль" });
    await user.click(screen.getByRole("button", { name: "Новая записка" }));
    await user.click(screen.getByRole("button", { name: "Сохранить записку" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Добавьте заголовок");
    expect(api.create).not.toHaveBeenCalled();
  });
});
it("редактор включает незафиксированный тег при сохранении с клавиатуры", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  function Form() {
    const [draft, setDraft] = useState({ ...emptyDraft(), title: "Идея" });
    return (
      <Editor
        mode="create"
        note={undefined}
        draft={draft}
        dirty
        busy={false}
        onDraft={setDraft}
        onClose={() => {}}
        onCancel={() => {}}
        onEdit={() => {}}
        onSave={save}
        onDelete={async () => {}}
      />
    );
  }
  const user = userEvent.setup();
  render(<Form />);
  await user.type(screen.getByLabelText(/^Теги/), "Важное");
  await user.click(screen.getByRole("button", { name: "Сохранить записку" }));
  expect(save).toHaveBeenCalledWith({
    title: "Идея",
    body: "",
    tags: ["важное"],
  });
});
