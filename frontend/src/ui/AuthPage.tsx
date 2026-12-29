import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { useSession } from "../auth/session";
import Brand from "./Brand";

export default function AuthPage({ signup = false }: { signup?: boolean }) {
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const destination = (location.state as { from?: string } | null)?.from ?? "/";
  if (session.user) return <Navigate to="/" replace />;
  async function submit(event: FormEvent) {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()))
      problems.email = "Введите корректный email";
    if (signup && ([...password].length < 8 || [...password].length > 128))
      problems.password = "От 8 до 128 символов";
    else if (!password) problems.password = "Введите пароль";
    setErrors(problems);
    setMessage("");
    if (Object.keys(problems).length) return;
    setPending(true);
    try {
      await session.login(email.trim().toLowerCase(), password, signup);
      navigate(destination, { replace: true });
    } catch (error) {
      const fields = error instanceof ApiError ? error.fields() : {};
      setErrors(fields);
      if (!Object.keys(fields).length)
        setMessage(
          error instanceof Error ? error.message : "Сервер недоступен",
        );
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-story">
        <Brand light />
        <div className="story-copy">
          <p className="eyebrow">МЕСТО ДЛЯ ВАШИХ МЫСЛЕЙ</p>
          <h1>
            Хорошие идеи
            <br />
            начинаются
            <br />
            <em>с листка.</em>
          </h1>
          <p>
            Планы на завтра, заметки на полях и то,
            <br />
            что хочется сохранить. Всё в одном месте.
          </p>
        </div>
        <div className="paper-stack" aria-hidden="true">
          <div className="sample-paper">
            <span>на заметку</span>
            <p>
              Оставить немного
              <br />
              места для нового.
            </p>
            <i>идеи&nbsp;&nbsp; · &nbsp;&nbsp;личное</i>
          </div>
        </div>
        <p className="story-bottom">Меньше шума. Больше ясности.</p>
      </section>
      <section className="auth-main">
        <div className="auth-mobile-brand">
          <Brand />
        </div>
        <div className="auth-form-wrap">
          <span className="eyebrow">ВАШ ЛИЧНЫЙ УГОЛОК</span>
          <h2>{signup ? "Начнём с чистого листа" : "С возвращением"}</h2>
          <p className="muted">
            {signup
              ? "Создайте аккаунт — и собирайте важное."
              : "Ваши мысли уже ждут вас на доске."}
          </p>
          {session.expired && (
            <p className="notice" role="status">
              Сессия истекла, войдите снова
            </p>
          )}
          <form onSubmit={submit} noValidate className="auth-form">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.ru"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "email-error" : undefined}
            />
            {errors.email && (
              <p id="email-error" className="field-error" role="alert">
                {errors.email}
              </p>
            )}
            <label htmlFor="password">Пароль</label>
            <input
              id="password"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              placeholder={signup ? "Не меньше 8 символов" : "Ваш пароль"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "password-error" : undefined}
            />
            {errors.password && (
              <p id="password-error" className="field-error" role="alert">
                {errors.password}
              </p>
            )}
            {message && (
              <p className="error-box" role="alert">
                {message}
              </p>
            )}
            <button className="button primary" disabled={pending}>
              {pending
                ? "Подождите…"
                : signup
                  ? "Создать аккаунт"
                  : "Войти в Листок"}
              <span aria-hidden="true">↗</span>
            </button>
          </form>
          <p className="auth-switch">
            {signup ? "Уже есть аккаунт? " : "Пока нет аккаунта? "}
            <Link to={signup ? "/login" : "/register"} state={location.state}>
              {signup ? "Войти" : "Зарегистрироваться"}
            </Link>
          </p>
          <p className="privacy-line">
            <span aria-hidden="true">◈</span> Ваши записки видны только вам
          </p>
        </div>
        <footer className="auth-footer">ЛИСТОК / ANSEKOLESNIKOV</footer>
      </section>
    </main>
  );
}
