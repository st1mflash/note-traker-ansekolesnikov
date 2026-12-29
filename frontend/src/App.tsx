import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSession } from "./auth/session";
import AuthPage from "./ui/AuthPage";
import BoardPage from "./ui/BoardPage";

function PrivateBoard() {
  const session = useSession();
  const location = useLocation();
  if (session.loading)
    return (
      <main className="session-status" role="status">
        Открываем ваш Листок…
      </main>
    );
  if (session.failure)
    return (
      <main className="session-status" role="alert">
        <p>{session.failure}</p>
        <button
          className="button secondary"
          onClick={() => window.location.reload()}
        >
          Попробовать снова
        </button>
        <button className="button secondary" onClick={session.logout}>
          Выйти
        </button>
      </main>
    );
  return session.user ? (
    <BoardPage />
  ) : (
    <Navigate
      to="/login"
      replace
      state={{ from: location.pathname + location.search }}
    />
  );
}
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage />} />
      <Route path="/register" element={<AuthPage signup />} />
      <Route path="/" element={<PrivateBoard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
