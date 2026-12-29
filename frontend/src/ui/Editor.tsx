import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/client";
import type { Note, NoteInput } from "../api/types";
import {
  dateLabel,
  normalizeTags,
  payloadFrom,
  validate,
  type Draft,
} from "../domain/notes";

type Props = {
  mode: "create" | "edit" | "view";
  note: Note | undefined;
  draft: Draft;
  dirty: boolean;
  busy: boolean;
  onDraft: (value: Draft) => void;
  onClose: () => void;
  onCancel: () => void;
  onEdit: () => void;
  onSave: (data: NoteInput) => Promise<void>;
  onDelete: () => Promise<void>;
};
export default function Editor({
  mode,
  note,
  draft,
  dirty,
  busy,
  onDraft,
  onClose,
  onCancel,
  onEdit,
  onSave,
  onDelete,
}: Props) {
  const panel = useRef<HTMLElement>(null);
  const saveInFlight = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const isForm = mode !== "view";
  const errors = { ...validate(draft), ...serverErrors };
  const errorFor = (field: string) =>
    submitted || touched[field] || serverErrors[field]
      ? errors[field]
      : undefined;
  useEffect(() => {
    const target = isForm
      ? panel.current?.querySelector<HTMLInputElement>("#note-title")
      : panel.current;
    target?.focus();
  }, [isForm]);
  function update(patch: Partial<Draft>) {
    onDraft({ ...draft, ...patch });
    setServerErrors({});
    setMessage("");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || saveInFlight.current) return;
    setSubmitted(true);
    setMessage("");
    setServerErrors({});
    if (Object.keys(validate(draft)).length) return;
    // The pending prop updates on a later render; block repeated events immediately.
    saveInFlight.current = true;
    try {
      await onSave(payloadFrom(draft));
    } catch (error) {
      const fields = error instanceof ApiError ? error.fields() : {};
      setServerErrors(fields);
      if (!Object.keys(fields).length)
        setMessage(
          error instanceof Error
            ? error.message
            : "Не удалось сохранить записку",
        );
    } finally {
      saveInFlight.current = false;
    }
  }
  async function remove() {
    try {
      await onDelete();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Не удалось удалить записку",
      );
    }
  }
  function commitTag() {
    if (draft.pendingTag.trim())
      update({
        tags: normalizeTags([...draft.tags, ...draft.pendingTag.split(",")]),
        pendingTag: "",
      });
  }
  return (
    <aside
      ref={panel}
      className="editor"
      role="dialog"
      aria-modal="false"
      aria-label={
        mode === "view"
          ? "Просмотр записки"
          : mode === "create"
            ? "Новая записка"
            : "Редактирование записки"
      }
      tabIndex={-1}
    >
      <header className="editor-top">
        <span className="eyebrow">
          {mode === "view"
            ? "ВАША ЗАПИСКА"
            : mode === "create"
              ? "ЧИСТЫЙ ЛИСТ"
              : "РЕДАКТОР"}
        </span>
        <button
          className="icon-button"
          onClick={onClose}
          disabled={busy}
          aria-label="Закрыть редактор"
        >
          ×
        </button>
      </header>
      {isForm ? (
        <form onSubmit={submit} noValidate className="editor-form">
          <h2>{mode === "create" ? "Что у вас на уме?" : "Продолжим мысль"}</h2>
          <p className="muted editor-subtitle">
            {dirty
              ? "Есть несохранённые изменения"
              : "Для больших идей и повседневных мелочей."}
          </p>
          <label htmlFor="note-title">
            Заголовок{" "}
            <span className="muted">{[...draft.title].length}/120</span>
          </label>
          <input
            id="note-title"
            value={draft.title}
            placeholder="С чего начнём?"
            onChange={(event) => update({ title: event.target.value })}
            onBlur={() => setTouched({ ...touched, title: true })}
            aria-invalid={Boolean(errorFor("title"))}
            aria-describedby={errorFor("title") ? "title-error" : undefined}
          />
          {errorFor("title") && (
            <p id="title-error" className="field-error" role="alert">
              {errorFor("title")}
            </p>
          )}
          <label htmlFor="note-body">
            Текст <span className="muted">{[...draft.body].length}/5000</span>
          </label>
          <textarea
            id="note-body"
            rows={10}
            value={draft.body}
            placeholder="Запишите, пока не забылось…"
            onChange={(event) => update({ body: event.target.value })}
            onBlur={() => setTouched({ ...touched, body: true })}
            aria-invalid={Boolean(errorFor("body"))}
            aria-describedby={errorFor("body") ? "body-error" : undefined}
          />
          {errorFor("body") && (
            <p id="body-error" className="field-error" role="alert">
              {errorFor("body")}
            </p>
          )}
          <label htmlFor="note-tags">
            Теги <span className="muted">до 10</span>
          </label>
          <div className="tag-editor">
            {draft.tags.map((tag) => (
              <span className="tag" key={tag}>
                {tag}
                <button
                  type="button"
                  aria-label={`Убрать тег ${tag}`}
                  onClick={() =>
                    update({
                      tags: draft.tags.filter((value) => value !== tag),
                    })
                  }
                >
                  ×
                </button>
              </span>
            ))}
            <input
              id="note-tags"
              value={draft.pendingTag}
              placeholder="Тег + Enter"
              onChange={(event) => {
                const parts = event.target.value.split(",");
                const pendingTag = parts.pop() ?? "";
                update({
                  pendingTag,
                  tags: normalizeTags([...draft.tags, ...parts]),
                });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitTag();
                }
              }}
              onBlur={() => {
                commitTag();
                setTouched({ ...touched, tags: true });
              }}
              aria-invalid={Boolean(errorFor("tags"))}
              aria-describedby={errorFor("tags") ? "tags-error" : "tags-hint"}
            />
          </div>
          <p id="tags-hint" className="input-hint">
            Разделяйте теги запятой или нажимайте Enter.
          </p>
          {errorFor("tags") && (
            <p id="tags-error" className="field-error" role="alert">
              {errorFor("tags")}
            </p>
          )}
          {message && (
            <p className="error-box" role="alert">
              {message}
            </p>
          )}
          <footer className="editor-actions">
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "Сохраняем…" : "Сохранить записку"}
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={onCancel}
              disabled={busy}
            >
              Отмена
            </button>
          </footer>
        </form>
      ) : (
        note && (
          <div className="entry-view">
            <h2>{note.title}</h2>
            <p className="full-body">
              {note.body || "У этой записки пока нет текста."}
            </p>
            <div className="view-tags">
              {note.tags.map((tag) => (
                <span key={tag} className="tag">
                  {tag}
                </span>
              ))}
            </div>
            <dl className="entry-dates">
              <div>
                <dt>Создана</dt>
                <dd>
                  <time dateTime={note.createdAt}>
                    {dateLabel(note.createdAt)}
                  </time>
                </dd>
              </div>
              <div>
                <dt>Изменена</dt>
                <dd>
                  <time dateTime={note.updatedAt}>
                    {dateLabel(note.updatedAt)}
                  </time>
                </dd>
              </div>
            </dl>
            {message && (
              <p className="error-box" role="alert">
                {message}
              </p>
            )}
            {confirming ? (
              <div
                className="delete-confirm"
                role="alertdialog"
                aria-label="Подтверждение удаления"
              >
                <p>Удалить записку «{note.title}»?</p>
                <p className="muted">Вернуть её после удаления не получится.</p>
                <div className="button-row">
                  <button
                    className="button danger"
                    disabled={busy}
                    onClick={remove}
                  >
                    Да, удалить
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                  >
                    Оставить
                  </button>
                </div>
              </div>
            ) : (
              <footer className="editor-actions">
                <button className="button primary" onClick={onEdit}>
                  Редактировать
                </button>
                <button
                  className="button text-danger"
                  onClick={() => setConfirming(true)}
                >
                  Удалить записку
                </button>
              </footer>
            )}
          </div>
        )
      )}
    </aside>
  );
}
