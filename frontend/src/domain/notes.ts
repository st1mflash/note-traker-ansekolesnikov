import type { Note, NoteInput } from "../api/types";

export type Draft = {
  title: string;
  body: string;
  tags: string[];
  pendingTag: string;
};
export const emptyDraft = (): Draft => ({
  title: "",
  body: "",
  tags: [],
  pendingTag: "",
});
export const draftFrom = (note: Note): Draft => ({
  title: note.title,
  body: note.body,
  tags: [...note.tags],
  pendingTag: "",
});
export const normalizeTags = (tags: string[]): string[] =>
  [
    ...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "ru"));
export const payloadFrom = (draft: Draft): NoteInput => ({
  title: draft.title.trim(),
  body: draft.body.trim(),
  tags: normalizeTags([...draft.tags, ...draft.pendingTag.split(",")]),
});
export function isChanged(draft: Draft, original: Draft): boolean {
  return (
    draft.title !== original.title ||
    draft.body !== original.body ||
    draft.pendingTag.trim() !== "" ||
    JSON.stringify(normalizeTags(draft.tags)) !==
      JSON.stringify(normalizeTags(original.tags))
  );
}
export function validate(draft: Draft): Record<string, string> {
  const data = payloadFrom(draft);
  const errors: Record<string, string> = {};
  const length = (value: string) => [...value].length;
  if (!data.title) errors.title = "Добавьте заголовок";
  else if (length(data.title) > 120) errors.title = "Не больше 120 символов";
  if (length(data.body ?? "") > 5000) errors.body = "Не больше 5000 символов";
  if ((data.tags ?? []).length > 10) errors.tags = "Не больше 10 тегов";
  else if (data.tags?.some((tag) => length(tag) > 30))
    errors.tags = "Тег — не больше 30 символов";
  return errors;
}
export const visibleNotes = (notes: Note[], selected: string[]): Note[] =>
  selected.length
    ? notes.filter((note) => selected.some((tag) => note.tags.includes(tag)))
    : notes;
export function placement(notes: Note[], id: string, target: number) {
  const rest = notes.filter((note) => note.id !== id);
  const index = Math.max(0, Math.min(target, rest.length));
  return {
    prevId: rest[index - 1]?.id ?? null,
    nextId: rest[index]?.id ?? null,
  };
}
export const dateLabel = (iso: string): string =>
  new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
