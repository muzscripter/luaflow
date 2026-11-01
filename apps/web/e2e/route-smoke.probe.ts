export interface Probe {
  /** Pixels the page is wider than the window (0 when it fits). */
  overflowX: number;
  /** The elements reaching furthest right, for finding the cause. */
  wide: string[];
  overlaps: string[];
  textOverflow: string[];
}

/**
 * Runs inside the page (serialised by page.evaluate), so it must not use anything from outside.
 * Rules, kept simple on purpose:
 * - interactive elements: visible links, buttons and fields; two of them overlap when the parts
 *   of their boxes on screen (after clipping and scrolling parents) share more than 4 px² and
 *   neither contains the other. Fixed/sticky layers are compared only
 *   with their own layer, since a pinned bar always sits over scrolled content.
 * - text spill: an element with its own text whose content is wider than its box while its
 *   overflow is `visible` (ellipsis, clipped and scrolling boxes are intentional).
 */
export function pageProbe(): Probe {
  const doc = document.documentElement;
  const label = (el: Element): string => {
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
    const cls =
      typeof (el as HTMLElement).className === 'string'
        ? (el as HTMLElement).className.split(/\s+/).slice(0, 3).join('.')
        : '';
    return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}>"${text}"`;
  };
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const check = (el as HTMLElement).checkVisibility?.({
      checkOpacity: true,
      checkVisibilityCSS: true,
    });
    return check !== false;
  };
  const layer = (el: Element): Element | null => {
    for (let n: Element | null = el; n; n = n.parentElement) {
      const p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return n;
    }
    return null;
  };
  // Inside a box that scrolls on its own (carousel, table), hidden parts cannot be compared.
  const clipped = (el: Element): boolean => {
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1)
        return true;
    }
    return false;
  };

  const all = Array.from(document.body.querySelectorAll('*'));
  const wide = all
    .filter(
      (el) => visible(el) && !clipped(el) && el.getBoundingClientRect().right > innerWidth + 1,
    )
    .map((el) => ({ el, right: el.getBoundingClientRect().right }))
    .sort((a, b) => b.right - a.right)
    .slice(0, 3)
    .map((w) => `${label(w.el)} right=${Math.round(w.right)}`);

  // Screen-reader-only elements (sr-only: clipped to nothing) are meant to be invisible.
  const srOnly = (el: Element): boolean => {
    const st = getComputedStyle(el);
    return (
      /inset\(50%\)/.test(st.clipPath) || /rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)/.test(st.clip)
    );
  };
  // The part of a box that is actually on screen: ancestors that clip or scroll cut it down, so a
  // row scrolled under a list's edge does not count as lying on top of what is below the list.
  const shown = (el: Element): DOMRect | null => {
    const r = el.getBoundingClientRect();
    let left = r.left;
    let top = r.top;
    let right = r.right;
    let bottom = r.bottom;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const st = getComputedStyle(n);
      if (st.overflowX === 'visible' && st.overflowY === 'visible') continue;
      const c = n.getBoundingClientRect();
      left = Math.max(left, c.left);
      top = Math.max(top, c.top);
      right = Math.min(right, c.right);
      bottom = Math.min(bottom, c.bottom);
      if (st.position === 'fixed') break;
    }
    return right - left > 2 && bottom - top > 2
      ? new DOMRect(left, top, right - left, bottom - top)
      : null;
  };

  const sel =
    'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[role=menuitem],[role=switch],[role=checkbox]';
  const items = Array.from(document.body.querySelectorAll(sel))
    .filter((el) => visible(el) && !srOnly(el) && !el.closest('[aria-hidden=true],[inert]'))
    .map((el) => ({ el, rect: shown(el), layer: layer(el) }))
    // Skip-links and screen-reader-only controls are meant to be off screen or tiny.
    .filter(
      (item): item is { el: Element; rect: DOMRect; layer: Element | null } =>
        item.rect !== null && item.rect.bottom > -1 && item.rect.right > -1,
    );

  const overlaps: string[] = [];
  for (let i = 0; i < items.length && overlaps.length < 8; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (!a || !b || a.layer !== b.layer) continue;
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // A label wrapping a field, or a field and its own label, share a box on purpose.
      if (a.el.closest('label')?.contains(b.el) || b.el.closest('label')?.contains(a.el)) continue;
      const w = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const h = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (w > 2 && h > 2 && w * h > 4) {
        overlaps.push(
          `${label(a.el)} [${Math.round(a.rect.left)},${Math.round(a.rect.top)} ${Math.round(a.rect.width)}x${Math.round(a.rect.height)}] x ${label(b.el)} [${Math.round(b.rect.left)},${Math.round(b.rect.top)} ${Math.round(b.rect.width)}x${Math.round(b.rect.height)}]`,
        );
        if (overlaps.length >= 8) break;
      }
    }
  }

  const textOverflow: string[] = [];
  const range = document.createRange();
  for (const el of all) {
    if (textOverflow.length >= 8) break;
    const own = Array.from(el.childNodes).filter(
      (n) => n.nodeType === 3 && (n.textContent ?? '').trim(),
    );
    if (!own.length) continue;
    // Month labels over a heatmap are narrower than their text on purpose.
    if (el.getBoundingClientRect().width < 24) continue;
    const s = getComputedStyle(el);
    if (s.overflowX !== 'visible' || !visible(el) || clipped(el)) continue;
    if (['svg', 'option', 'select', 'pre', 'code'].includes(el.tagName.toLowerCase())) continue;
    if (el.closest('pre,code')) continue;
    // Measure the text itself, not boxes (hit-area helpers) that stick out on purpose.
    let right = -Infinity;
    for (const n of own) {
      range.selectNodeContents(n);
      right = Math.max(right, range.getBoundingClientRect().right);
    }
    const box = el.getBoundingClientRect();
    if (right > box.right + 1 && right > 0) {
      textOverflow.push(
        `${label(el)} text ends at ${Math.round(right)}px, box at ${Math.round(box.right)}px`,
      );
    }
  }

  return {
    overflowX: Math.max(0, Math.round(doc.scrollWidth - innerWidth)),
    wide,
    overlaps,
    textOverflow,
  };
}
