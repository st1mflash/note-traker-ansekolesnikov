import type { Note, NoteInput, NotePatch, Token, User } from "./types";

const TOKEN_KEY = "listok.session";
export const SESSION_LOST = "listok:session-lost";
export const tokens = {
  read: () => localStorage.getItem(TOKEN_KEY),
  save: (value: string) => localStorage.setItem(TOKEN_KEY, value),
  clear: () => localStorage.removeItem(TOKEN_KEY),
  key: TOKEN_KEY,
};

type Issue = { loc?: (string | number)[]; msg?: string };
export class ApiError extends Error {
  constructor(
    public status: number,
    public detail: unknown,
  ) {
    super(typeof detail === "string" ? detail : "Не удалось выполнить запрос");
  }
  fields(): Record<string, string> {
    const result: Record<string, string> = {};
    if (Array.isArray(this.detail))
      for (const issue of this.detail as Issue[]) {
        const path = issue.loc?.[0] === "body" ? issue.loc.slice(1) : issue.loc;
        const field = path?.find((value) =>
          ["title", "body", "tags", "email", "password"].includes(
            String(value),
          ),
        );
        if (field)
          result[String(field)] = (issue.msg ?? "Проверьте значение").replace(
            /^Value error, /,
            "",
          );
      }
    return result;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = tokens.read();
  const headers = new Headers(init.headers);
  if (init.body)
    headers.set(
      "Content-Type",
      init.body instanceof URLSearchParams
        ? "application/x-www-form-urlencoded"
        : "application/json",
    );
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    // An old request must not sign out a newly authenticated account.
    if (response.status === 401 && token && token === tokens.read()) {
      tokens.clear();
      window.dispatchEvent(new Event(SESSION_LOST));
    }
    throw new ApiError(response.status, payload?.detail);
  }
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>);
}

export const api = {
  signup: (email: string, password: string) =>
    call<User>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  login: async (email: string, password: string) =>
    (
      await call<Token>("/auth/login", {
        method: "POST",
        body: new URLSearchParams({ username: email, password }),
      })
    ).access_token,
  me: (signal?: AbortSignal) => call<User>("/me", { signal }),
  notes: (signal?: AbortSignal) => call<Note[]>("/notes", { signal }),
  tags: (signal?: AbortSignal) => call<string[]>("/tags", { signal }),
  create: (data: NoteInput) =>
    call<Note>("/notes", { method: "POST", body: JSON.stringify(data) }),
  edit: (id: string, data: NotePatch) =>
    call<Note>(`/notes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  remove: (id: string) => call<void>(`/notes/${id}`, { method: "DELETE" }),
  move: (id: string, prevId: string | null, nextId: string | null) =>
    call<Note>(`/notes/${id}/move`, {
      method: "POST",
      body: JSON.stringify({ prevId, nextId }),
    }),
};
