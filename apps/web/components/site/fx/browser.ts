/*
 * Brave ships a `navigator.brave` object. Its shields slow down canvas and WebGL work and its
 * compositor struggles with large blurs, so the site turns its heaviest effects down there.
 */
export function isBrave(): boolean {
  return typeof navigator !== 'undefined' && 'brave' in navigator;
}
