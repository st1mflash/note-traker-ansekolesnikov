import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBoard } from "../api/board";
import type { NoteInput } from "../api/types";
import { useSession } from "../auth/session";
import {
  draftFrom,
  emptyDraft,
  isChanged,
  placement,
  visibleNotes,
  type Draft,
} from "../domain/notes";
import Brand from "./Brand";
import Editor from "./Editor";
import NoteGrid from "./NoteGrid";

type Panel =
  | { mode: "closed" }
  | { mode: "create"; version: number }
  | { mode: "view" | "edit"; id: string };
export default function BoardPage() {
  const { user, logout } = useSession();
  const navigate = useNavigate();
  const board = useBoard();
  const [selected, setSelected] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>({ mode: "closed" });
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLElement | null>(null);
  const newButton = useRef<HTMLButtonElement>(null);
  const creation = useRef(0);
  const notes = board.notes.data ?? [];
  const tags = board.tags.data ?? [];
  const shown = visibleNotes(notes, selected);
  const active =
    "id" in panel ? notes.find((note) => note.id === panel.id) : undefined;
  const baseline =
    panel.mode === "edit" && active ? draftFrom(active) : emptyDraft();
  const dirty =
    (panel.mode === "edit" || panel.mode === "create") &&
    isChanged(draft, baseline);
  const busy =
    board.create.isPending || board.edit.isPending || board.remove.isPending;
  const canLeave = useCallback(
    () =>
      !busy &&
      (!dirty ||
        window.confirm("Есть несохранённые изменения. Выйти без сохранения?")),
    [busy, dirty],
  );
  const focusBack = useCallback(
    () =>
      requestAnimationFrame(() => {
        (trigger.current?.isConnected
          ? trigger.current
          : newButton.current
        )?.focus();
      }),
    [],
  );
  const close = useCallback(() => {
    if (canLeave()) {
      setPanel({ mode: "closed" });
      focusBack();
    }
  }, [canLeave, focusBack]);
  useEffect(() => {
    if (panel.mode === "closed") return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [panel.mode, close]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  function remember() {
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setNotice("");
  }
  function open(id: string) {
    if (canLeave()) {
      remember();
      setPanel({ mode: "view", id });
      setDraft(emptyDraft());
    }
  }
  function create() {
    if (canLeave()) {
      remember();
      creation.current += 1;
      setDraft(emptyDraft());
      setPanel({ mode: "create", version: creation.current });
    }
  }
  async function save(data: NoteInput) {
    const saved =
      panel.mode === "create"
        ? await board.create.mutateAsync(data)
        : panel.mode === "edit"
          ? await board.edit.mutateAsync({ id: panel.id, data })
          : null;
    if (saved) {
      setDraft(emptyDraft());
      setPanel({ mode: "view", id: saved.id });
      setNotice("Записка сохранена");
    }
  }
  async function remove() {
    if (!active) return;
    await board.remove.mutateAsync(active.id);
    setPanel({ mode: "closed" });
    setNotice("Записка удалена");
    focusBack();
  }
  async function move(id: string, index: number) {
    try {
      setActionError("");
      await board.move.mutateAsync({ id, ...placement(notes, id, index) });
      setNotice("Порядок записок сохранён");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Не удалось изменить порядок",
      );
    }
  }
  const loading = board.notes.isPending || board.tags.isPending;
  const loadError = board.notes.error || board.tags.error;
  const date = new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    weekday: "long",
  }).format(new Date());
  return (
    <div
      className={`app-shell ${panel.mode !== "closed" ? "with-editor" : ""}`}
    >
      <aside className="navigation">
        <Brand />
        <div className="nav-caption">ЛИЧНОЕ ПРОСТРАНСТВО</div>
        <button
          className={`all-notes ${selected.length ? "" : "active"}`}
          aria-pressed={!selected.length}
          onClick={() => setSelected([])}
        >
          <span aria-hidden="true">▦</span> Все записки{" "}
          <span className="count">{notes.length}</span>
        </button>
        <div className="nav-section-heading">
          <span>МОИ ТЕГИ</span>
          <span>{tags.length}</span>
        </div>
        <div className="tag-navigation">
          {tags.length ? (
            tags.map((tag) => (
              <button
                key={tag}
                className={selected.includes(tag) ? "selected" : ""}
                aria-pressed={selected.includes(tag)}
                onClick={() =>
                  setSelected((current) =>
                    current.includes(tag)
                      ? current.filter((value) => value !== tag)
                      : [...current, tag],
                  )
                }
              >
                <span className="tag-dot" />
                {tag}
                <span className="tag-count">
                  {notes.filter((note) => note.tags.includes(tag)).length}
                </span>
              </button>
            ))
          ) : (
            <p className="muted nav-empty">
              Теги появятся вместе
              <br />с вашими записками.
            </p>
          )}
        </div>
        <div className="nav-bottom">
          <div className="privacy-card">
            <span aria-hidden="true">◈</span>
            <p>
              Только ваше.
              <br />
              <span>Мысли в своём ритме.</span>
            </p>
          </div>
          <div className="profile">
            <span className="avatar">{user?.email[0].toUpperCase()}</span>
            <div>
              <span className="profile-label">МОЙ АККАУНТ</span>
              <span className="profile-email" title={user?.email}>
                {user?.email}
              </span>
            </div>
            <button
              className="icon-button"
              title="Выйти"
              aria-label="Выйти"
              disabled={busy}
              onClick={() => {
                if (canLeave()) {
                  logout();
                  navigate("/login");
                }
              }}
            >
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        </div>
      </aside>
      <main className="board-main">
        <header className="board-header">
          <div>
            <p className="eyebrow date-eyebrow">{date}</p>
            <h1>
              Мои записки<span className="heading-dot">.</span>
            </h1>
            <p className="muted">Немного порядка для большого потока мыслей.</p>
          </div>
          <button
            ref={newButton}
            className="button primary new-note"
            onClick={create}
            disabled={busy}
          >
            <span aria-hidden="true">＋</span>Новая записка
          </button>
        </header>
        <div className="board-toolbar">
          <div className="board-info">
            <span className="section-marker" />{" "}
            {selected.length ? "По выбранным тегам" : "Всё важное — здесь"}
            <span className="result-count">{shown.length}</span>
          </div>
          {selected.length ? (
            <button className="reset-filter" onClick={() => setSelected([])}>
              Сбросить фильтр ×
            </button>
          ) : (
            <span className="reorder-hint">
              Перетаскивайте карточки, чтобы навести порядок
            </span>
          )}
        </div>
        {selected.length > 0 && (
          <div className="filter-notice">
            Выбрано: {selected.join(", ")}. Сбросьте фильтр, чтобы менять
            порядок.
          </div>
        )}
        {notice && (
          <p className="toast" role="status">
            ✓ {notice}
          </p>
        )}
        {actionError && (
          <p className="error-box" role="alert">
            {actionError}
          </p>
        )}
        {loading ? (
          <div
            className="skeleton-grid"
            role="status"
            aria-label="Загрузка записок"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <div className="skeleton" key={index} />
            ))}
          </div>
        ) : loadError ? (
          <div className="empty-state">
            <span className="empty-symbol">↻</span>
            <h2>Не удалось загрузить записки</h2>
            <p>{loadError.message}</p>
            <button
              className="button secondary"
              onClick={() => {
                void board.notes.refetch();
                void board.tags.refetch();
              }}
            >
              Попробовать снова
            </button>
          </div>
        ) : shown.length ? (
          <NoteGrid
            notes={shown}
            disabled={selected.length > 0 || board.move.isPending}
            onOpen={open}
            onMove={move}
          />
        ) : (
          <div className="empty-state">
            <div className="empty-paper" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <p className="eyebrow">
              {selected.length ? "НИЧЕГО НЕ НАШЛОСЬ" : "ВСЁ НАЧИНАЕТСЯ С МЫСЛИ"}
            </p>
            <h2>
              {selected.length
                ? "По выбранным тегам ничего нет"
                : "Записок пока нет"}
            </h2>
            <p>
              {selected.length
                ? "Попробуйте другие теги или вернитесь ко всей доске."
                : "Сохраните идею, составьте план или просто запишите то, что не хочется забыть."}
            </p>
            <button
              className="button primary"
              onClick={selected.length ? () => setSelected([]) : create}
            >
              {selected.length ? "Сбросить фильтр" : "Создать первую записку"}
            </button>
          </div>
        )}
        <footer className="board-footer">
          <span>ЛИСТОК · ЛИЧНЫЕ ЗАПИСКИ</span>
          <span>Место для мыслей, а не для спешки.</span>
        </footer>
      </main>
      {panel.mode !== "closed" && (panel.mode === "create" || active) && (
        <Editor
          key={
            panel.mode === "create"
              ? `new-${panel.version}`
              : `${panel.mode}-${active?.id}`
          }
          mode={panel.mode}
          note={active}
          draft={draft}
          dirty={dirty}
          busy={busy}
          onDraft={setDraft}
          onClose={close}
          onCancel={() => {
            if (canLeave()) {
              if (panel.mode === "edit") {
                setPanel({ mode: "view", id: panel.id });
                setDraft(emptyDraft());
              } else {
                setPanel({ mode: "closed" });
                focusBack();
              }
            }
          }}
          onEdit={() => {
            if (active) {
              setDraft(draftFrom(active));
              setPanel({ mode: "edit", id: active.id });
            }
          }}
          onSave={save}
          onDelete={remove}
        />
      )}
    </div>
  );
}
