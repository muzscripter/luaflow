import { DOC_KINDS, type DocLinkDto } from '@luaflow/contracts';
import type { DragEvent } from 'react';

/** Library docs dragged into a message box travel as this type, never as plain text. */
export const DOC_DRAG_TYPE = 'application/x-shiplua-doc';

export type DraggedDoc = Pick<DocLinkDto, 'id' | 'title' | 'kind'>;

export function startDocDrag(event: DragEvent, doc: DraggedDoc) {
  event.dataTransfer.setData(DOC_DRAG_TYPE, JSON.stringify(doc));
  event.dataTransfer.effectAllowed = 'copy';
}

export function isDocDrag(event: DragEvent): boolean {
  return event.dataTransfer.types.includes(DOC_DRAG_TYPE);
}

/** The dropped doc, or null when the data is not one (it came from another page or app). */
export function readDocDrag(event: DragEvent): DraggedDoc | null {
  try {
    const value = JSON.parse(event.dataTransfer.getData(DOC_DRAG_TYPE)) as Partial<DraggedDoc>;
    return typeof value.id === 'string' &&
      typeof value.title === 'string' &&
      value.kind !== undefined &&
      DOC_KINDS.includes(value.kind)
      ? { id: value.id, title: value.title, kind: value.kind }
      : null;
  } catch {
    return null;
  }
}
