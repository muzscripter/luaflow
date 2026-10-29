/**
 * Devices that should get the flat game strip instead of the WebGL sphere: reduced motion, data
 * saver, Brave (its shields slow WebGL) and low-end touch devices.
 */
export function prefersLiteSphere(env: {
  reducedMotion: boolean;
  saveData: boolean;
  brave: boolean;
  coarse: boolean;
  cores: number | undefined;
  memoryGb: number | undefined;
}): boolean {
  if (env.reducedMotion || env.saveData || env.brave) return true;
  return env.coarse && ((env.cores ?? 8) <= 4 || (env.memoryGb ?? 8) <= 4);
}
