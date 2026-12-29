import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { api, SESSION_LOST, tokens, ApiError } from "../api/client";
import { SessionProvider, useSession } from "./session";
import type { User } from "../api/types";
function Widget() {
  const session = useSession();
  return (
    <div>
      <p>{session.user?.email ?? "anonymous"}</p>
      <p>{session.expired ? "expired" : "active"}</p>
      <button onClick={() => session.logout()}>logout</button>
      <button onClick={() => session.login("new@example.com", "password")}>
        login
      </button>
    </div>
  );
}
function mount() {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  cache.setQueryData(["notes", "old"], [{ title: "private" }]);
  render(
    <QueryClientProvider client={cache}>
      <SessionProvider>
        <Widget />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return cache;
}
describe("session boundary", () => {
  it("logout clears the token and query cache", async () => {
    tokens.save("old");
    vi.spyOn(api, "me").mockResolvedValue({
      id: "old",
      email: "old@example.com",
    });
    const cache = mount();
    await screen.findByText("old@example.com");
    await userEvent.click(screen.getByText("logout"));
    expect(tokens.read()).toBeNull();
    expect(cache.getQueryCache().getAll()).toHaveLength(0);
    expect(screen.getByText("anonymous")).toBeInTheDocument();
  });
  it("401 event removes account data and marks the session expired", async () => {
    tokens.save("old");
    vi.spyOn(api, "me").mockResolvedValue({
      id: "old",
      email: "old@example.com",
    });
    const cache = mount();
    await screen.findByText("old@example.com");
    window.dispatchEvent(new Event(SESSION_LOST));
    await screen.findByText("expired");
    expect(tokens.read()).toBeNull();
    expect(cache.getQueryCache().getAll()).toHaveLength(0);
  });
  it("a slow restore cannot resurrect a logged-out user", async () => {
    tokens.save("old");
    let resolve!: (user: User) => void;
    vi.spyOn(api, "me").mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    mount();
    await userEvent.click(screen.getByText("logout"));
    resolve({ id: "old", email: "old@example.com" });
    await waitFor(() =>
      expect(screen.getByText("anonymous")).toBeInTheDocument(),
    );
    expect(screen.queryByText("old@example.com")).not.toBeInTheDocument();
  });
  it("a slow old 401 cannot discard a new login", async () => {
    tokens.save("old");
    let reject!: (error: Error) => void;
    vi.spyOn(api, "login").mockResolvedValue("new-token");
    vi.spyOn(api, "me")
      .mockReturnValueOnce(
        new Promise((_, fail) => {
          reject = fail;
        }),
      )
      .mockResolvedValue({ id: "new", email: "new@example.com" });
    mount();
    await userEvent.click(screen.getByText("login"));
    await screen.findByText("new@example.com");
    reject(new ApiError(401, "old request"));
    await waitFor(() => expect(tokens.read()).toBe("new-token"));
    expect(screen.getByText("new@example.com")).toBeInTheDocument();
  });
});
