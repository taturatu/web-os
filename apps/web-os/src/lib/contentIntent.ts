/**
 * One-shot deep-link intents from Spotlight's content search
 * (Wave 10 A1), following the same pattern as lib/storeIntent /
 * lib/browserIntent: the search side records what to open, the
 * target app consumes it on mount (and via an event when it is
 * already open).
 */

export const OPEN_NOTE_EVENT = "webos-open-note";
export const HIGHLIGHT_TODO_EVENT = "webos-highlight-todo";
export const SELECT_VFILE_EVENT = "webos-select-vfile";
export const SHOW_CALENDAR_DATE_EVENT = "webos-show-calendar-date";

let pendingNoteId: string | null = null;
let pendingTodoId: number | null = null;
let pendingVFileId: string | null = null;
let pendingCalendarDate: string | null = null;

export function requestOpenNote(id: string): void {
  pendingNoteId = id;
  window.dispatchEvent(new CustomEvent<string>(OPEN_NOTE_EVENT, { detail: id }));
}
export function takePendingNote(): string | null {
  const v = pendingNoteId;
  pendingNoteId = null;
  return v;
}

export function requestHighlightTodo(id: number): void {
  pendingTodoId = id;
  window.dispatchEvent(new CustomEvent<number>(HIGHLIGHT_TODO_EVENT, { detail: id }));
}
export function takePendingTodo(): number | null {
  const v = pendingTodoId;
  pendingTodoId = null;
  return v;
}

export function requestSelectVFile(id: string): void {
  pendingVFileId = id;
  window.dispatchEvent(new CustomEvent<string>(SELECT_VFILE_EVENT, { detail: id }));
}
export function takePendingVFile(): string | null {
  const v = pendingVFileId;
  pendingVFileId = null;
  return v;
}

/** Calendar date jump (2026-12-18, A-3): the calendar app
 *  consumes the "YYYY-MM-DD" key on mount (and via the event
 *  when already open) and shows that day. */
export function requestShowCalendarDate(dateKey: string): void {
  pendingCalendarDate = dateKey;
  window.dispatchEvent(new CustomEvent<string>(SHOW_CALENDAR_DATE_EVENT, { detail: dateKey }));
}
export function takePendingCalendarDate(): string | null {
  const v = pendingCalendarDate;
  pendingCalendarDate = null;
  return v;
}
