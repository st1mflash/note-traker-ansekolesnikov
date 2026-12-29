import { KeyboardSensor, PointerSensor } from "@dnd-kit/dom";
import { DragDropProvider } from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import type { Note } from "../api/types";
import { dateLabel } from "../domain/notes";

const sensors = [
  PointerSensor,
  KeyboardSensor.configure({
    keyboardCodes: {
      start: ["Space"],
      end: ["Space"],
      cancel: ["Escape"],
      up: ["ArrowUp"],
      down: ["ArrowDown"],
      left: ["ArrowLeft"],
      right: ["ArrowRight"],
    },
  }),
];
type CardProps = {
  note: Note;
  index: number;
  count: number;
  disabled: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, index: number) => void;
};
function Card({ note, index, count, disabled, onOpen, onMove }: CardProps) {
  const sortable = useSortable({ id: note.id, index, disabled });
  return (
    <article
      ref={sortable.ref}
      className={`note-card tone-${index % 4} ${sortable.isDragging ? "dragging" : ""}`}
      data-note-id={note.id}
    >
      {!disabled && (
        <button
          ref={sortable.handleRef}
          className="drag-handle"
          aria-label={`Перетащить: ${note.title}`}
          title="Пробел — взять, стрелки — переместить, пробел — отпустить"
        >
          ⠿
        </button>
      )}
      <button
        className="card-open"
        onClick={() => onOpen(note.id)}
        aria-label={`Открыть: ${note.title}`}
      >
        <span className="card-number">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="card-title">{note.title}</span>
        <span className="card-body">
          {note.body || "Пока только заголовок — начало положено."}
        </span>
        <span className="card-tags">
          {note.tags.map((tag) => (
            <span className="tag" key={tag}>
              {tag}
            </span>
          ))}
        </span>
      </button>
      <footer className="card-footer">
        <time dateTime={note.updatedAt}>{dateLabel(note.updatedAt)}</time>
        {!disabled && (
          <div className="order-buttons">
            <button
              aria-label={`Поднять: ${note.title}`}
              disabled={index === 0}
              onClick={() => onMove(note.id, index - 1)}
            >
              ↑
            </button>
            <button
              aria-label={`Опустить: ${note.title}`}
              disabled={index === count - 1}
              onClick={() => onMove(note.id, index + 1)}
            >
              ↓
            </button>
          </div>
        )}
      </footer>
    </article>
  );
}
export default function NoteGrid({
  notes,
  disabled,
  onOpen,
  onMove,
}: {
  notes: Note[];
  disabled: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, index: number) => void;
}) {
  return (
    <DragDropProvider
      sensors={sensors}
      onDragEnd={(event) => {
        const source = event.operation.source;
        if (
          event.canceled ||
          !source ||
          !isSortable(source) ||
          source.initialIndex === source.index
        )
          return;
        onMove(String(source.id), source.index);
      }}
    >
      <div className="note-grid">
        {notes.map((note, index) => (
          <Card
            key={note.id}
            note={note}
            index={index}
            count={notes.length}
            disabled={disabled}
            onOpen={onOpen}
            onMove={onMove}
          />
        ))}
      </div>
    </DragDropProvider>
  );
}
