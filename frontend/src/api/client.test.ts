import { beforeEach, describe, it, expect, vi } from "vitest";
import { api, ApiError, SESSION_LOST, tokens } from "./client";
beforeEach(() => vi.stubGlobal("fetch", vi.fn()));
describe("HTTP boundary", () => {
  it("sends the token once through the common client", async () => {
    tokens.save("session");
    vi.mocked(fetch).mockResolvedValue(new Response("[]"));
    await api.notes();
    const init = vi.mocked(fetch).mock.calls[0][1];
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer session",
    );
  });
  it("uses an OAuth2 form for login", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({ access_token: "token", token_type: "bearer" }),
      ),
    );
    expect(await api.login("me@example.com", "password")).toBe("token");
    const init = vi.mocked(fetch).mock.calls[0][1];
    expect(init?.body).toBeInstanceOf(URLSearchParams);
    expect(String(init?.body)).toContain("username=me%40example.com");
  });
  it("does not try to parse a 204 body", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api.remove("id")).resolves.toBeUndefined();
  });
  it("clears an invalid session and broadcasts once", async () => {
    tokens.save("old");
    const listener = vi.fn();
    window.addEventListener(SESSION_LOST, listener);
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ detail: "Expired" }), { status: 401 }),
    );
    await expect(api.notes()).rejects.toBeInstanceOf(ApiError);
    expect(tokens.read()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_LOST, listener);
  });
  it("does not clear a newer login when an old request fails", async () => {
    tokens.save("old");
    let resolve!: (response: Response) => void;
    vi.mocked(fetch).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const pending = api.notes();
    tokens.save("new");
    resolve(new Response("{}", { status: 401 }));
    await expect(pending).rejects.toBeInstanceOf(ApiError);
    expect(tokens.read()).toBe("new");
  });
  it("maps indexed tag errors to the field", () => {
    const error = new ApiError(422, [
      { loc: ["body", "tags", 0], msg: "Value error, Слишком длинный тег" },
    ]);
    expect(error.fields()).toEqual({ tags: "Слишком длинный тег" });
  });
});
