/**
 * Devices that should get the flat game strip instead of the WebGL sphere: data saver and very
 * low-memory touch devices. Brave and reduced motion keep the sphere (the infinite menu should show
 * everywhere it can run); the menu itself stops autoplay and the intro spin under reduced motion.
 */
export function prefersLiteSphere(env: {
  reducedMotion: boolean;
  saveData: boolean;
  brave: boolean;
  coarse: boolean;
  cores: number | undefined;
  memoryGb: number | undefined;
}): boolean {
  if (env.saveData) return true;
  return env.coarse && (env.memoryGb ?? 8) <= 2;
}
