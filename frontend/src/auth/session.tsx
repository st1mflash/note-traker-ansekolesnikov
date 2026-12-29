import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, SESSION_LOST, tokens } from "../api/client";
import type { User } from "../api/types";

type Session = {
  user: User | null;
  loading: boolean;
  expired: boolean;
  failure: string;
  login: (email: string, password: string, signup?: boolean) => Promise<void>;
  logout: () => void;
};
const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(tokens.read()));
  const [expired, setExpired] = useState(false);
  const [failure, setFailure] = useState("");
  const clear = useCallback(
    (sessionExpired = false) => {
      tokens.clear();
      setUser(null);
      setLoading(false);
      setExpired(sessionExpired);
      setFailure("");
      void cache.cancelQueries();
      cache.clear();
    },
    [cache],
  );

  useEffect(() => {
    const controller = new AbortController();
    const restoringToken = tokens.read();
    if (restoringToken)
      api
        .me(controller.signal)
        .then((account) => {
          if (!controller.signal.aborted && tokens.read() === restoringToken)
            setUser(account);
        })
        .catch((error) => {
          if (controller.signal.aborted || tokens.read() !== restoringToken)
            return;
          if (error instanceof ApiError && error.status === 401) clear(true);
          else
            setFailure(
              "Не удалось проверить сессию. Проверьте соединение и обновите страницу.",
            );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    const lost = () => clear(true);
    const storage = (event: StorageEvent) => {
      if (event.key === tokens.key) window.location.reload();
    };
    window.addEventListener(SESSION_LOST, lost);
    window.addEventListener("storage", storage);
    return () => {
      controller.abort();
      window.removeEventListener(SESSION_LOST, lost);
      window.removeEventListener("storage", storage);
    };
  }, [clear]);

  const login = async (email: string, password: string, signup = false) => {
    if (signup) await api.signup(email, password);
    const token = await api.login(email, password);
    await cache.cancelQueries();
    cache.clear();
    tokens.save(token);
    try {
      setUser(await api.me());
      setLoading(false);
      setExpired(false);
      setFailure("");
    } catch (error) {
      clear();
      throw error;
    }
  };
  return (
    <Context.Provider
      value={{ user, loading, expired, failure, login, logout: () => clear() }}
    >
      {children}
    </Context.Provider>
  );
}

// Context and provider intentionally share their small module.
// eslint-disable-next-line react-refresh/only-export-components
export function useSession() {
  const session = useContext(Context);
  if (!session) throw new Error("SessionProvider is required");
  return session;
}
