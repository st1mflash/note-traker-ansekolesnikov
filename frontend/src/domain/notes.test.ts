import { describe, it, expect } from "vitest";
import {
  draftFrom,
  emptyDraft,
  isChanged,
  normalizeTags,
  payloadFrom,
  placement,
  validate,
  visibleNotes,
} from "./notes";
import { makeNote } from "../test/fixtures";
describe("правила записок", () => {
  it("нормализует теги и удаляет повторы", () => {
    expect(normalizeTags([" Идеи ", "ИДЕИ", "", "Дом"])).toEqual([
      "дом",
      "идеи",
    ]);
  });
  it("фильтрует по любому выбранному тегу", () => {
    const notes = [
      makeNote(),
      makeNote({ id: "2", tags: ["дом"] }),
      makeNote({ id: "3", tags: [] }),
    ];
    expect(visibleNotes(notes, ["идеи", "дом"])).toHaveLength(2);
    expect(visibleNotes(notes, [])).toHaveLength(3);
  });
  it("учитывает ещё не подтверждённый тег в черновике", () => {
    expect(
      isChanged({ ...emptyDraft(), pendingTag: "идея" }, emptyDraft()),
    ).toBe(true);
  });
  it("не считает перестановку тегов изменением", () => {
    expect(
      isChanged(
        { ...emptyDraft(), tags: ["a", "b"] },
        { ...emptyDraft(), tags: ["b", "a"] },
      ),
    ).toBe(false);
  });
  it("не меняет исходную записку при редактировании", () => {
    const note = makeNote();
    const draft = draftFrom(note);
    draft.tags.push("новое");
    expect(note.tags).toEqual(["идеи"]);
  });
  it("включает введённый тег в запрос сохранения", () => {
    expect(
      payloadFrom({ ...emptyDraft(), title: "  Тема  ", pendingTag: " Идея " }),
    ).toEqual({ title: "Тема", body: "", tags: ["идея"] });
  });
  it("отклоняет пустой заголовок", () => {
    expect(validate(emptyDraft())).toHaveProperty("title");
  });
  it("проверяет длины после обрезки пробелов", () => {
    expect(
      validate({ ...emptyDraft(), title: " " + "a".repeat(120) + " " }),
    ).toEqual({});
    expect(
      validate({ ...emptyDraft(), title: "a".repeat(121) }),
    ).toHaveProperty("title");
  });
  it("считает Unicode-символы одинаково с Python", () => {
    expect(validate({ ...emptyDraft(), title: "🌿".repeat(120) })).toEqual({});
  });
  it("проверяет лимит текста", () => {
    expect(
      validate({ ...emptyDraft(), title: "Тема", body: "a".repeat(5001) }),
    ).toHaveProperty("body");
  });
  it("проверяет число и длину тегов", () => {
    expect(
      validate({
        ...emptyDraft(),
        title: "Тема",
        tags: Array.from({ length: 11 }, (_, i) => String(i)),
      }),
    ).toHaveProperty("tags");
    expect(
      validate({ ...emptyDraft(), title: "Тема", pendingTag: "a".repeat(31) }),
    ).toHaveProperty("tags");
  });
  it("находит соседей при перемещении в начало и конец", () => {
    const notes = [
      makeNote({ id: "a" }),
      makeNote({ id: "b" }),
      makeNote({ id: "c" }),
    ];
    expect(placement(notes, "c", 0)).toEqual({ prevId: null, nextId: "a" });
    expect(placement(notes, "a", 2)).toEqual({ prevId: "c", nextId: null });
  });
  it("исключает перемещаемую записку из соседей", () => {
    const notes = [
      makeNote({ id: "a" }),
      makeNote({ id: "b" }),
      makeNote({ id: "c" }),
    ];
    expect(placement(notes, "c", 1)).toEqual({ prevId: "a", nextId: "b" });
  });
});
