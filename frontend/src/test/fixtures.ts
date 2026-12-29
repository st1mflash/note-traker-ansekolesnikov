import type { Note } from "../api/types";
export const makeNote = (patch: Partial<Note> = {}): Note => ({
  id: "5f601501-1742-4c44-880a-d236bc05ec81",
  title: "Первая мысль",
  body: "Текст",
  tags: ["идеи"],
  position: 1024,
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  ...patch,
});
