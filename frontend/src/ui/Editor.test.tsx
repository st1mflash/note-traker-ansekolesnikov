import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { emptyDraft } from "../domain/notes";
import Editor from "./Editor";

function form(save: () => Promise<void>, busy = false) {
  render(
    <Editor
      mode="create"
      note={undefined}
      draft={{ ...emptyDraft(), title: "Одна записка" }}
      dirty
      busy={busy}
      onDraft={() => {}}
      onClose={() => {}}
      onCancel={() => {}}
      onEdit={() => {}}
      onSave={save}
      onDelete={async () => {}}
    />,
  );
  return screen
    .getByRole("button", { name: busy ? "Сохраняем…" : "Сохранить записку" })
    .closest("form")!;
}

describe("защита сохранения", () => {
  it("объединяет повторные события submit до обновления busy", async () => {
    let complete!: () => void;
    const save = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    const target = form(save);
    act(() => {
      fireEvent.submit(target);
      fireEvent.submit(target);
      fireEvent.submit(target);
    });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => complete());
  });
  it("позволяет повторить сохранение после ошибки", async () => {
    let fail!: (error: Error) => void;
    const save = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            fail = reject;
          }),
      )
      .mockResolvedValue(undefined);
    const target = form(save);
    fireEvent.submit(target);
    await act(async () => fail(new Error("Соединение прервано")));
    expect(screen.getByRole("alert")).toHaveTextContent("Соединение прервано");
    await act(async () => {
      fireEvent.submit(target);
    });
    expect(save).toHaveBeenCalledTimes(2);
  });
  it("не отправляет форму во время незавершённой операции", () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const target = form(save, true);
    fireEvent.submit(target);
    expect(save).not.toHaveBeenCalled();
  });
});
