import { createLucideIcon } from 'lucide-react';

/**
 * Robux mark for Monetization (revenue in Robux), drawn in the lucide grid so it sits beside the
 * other menu icons: a hexagon around a rounded square.
 */
export const RobuxIcon = createLucideIcon('robux', [
  ['path', { d: 'M12 2.5 20.5 7.25v9.5L12 21.5 3.5 16.75v-9.5z', key: 'hex' }],
  ['rect', { x: '8.5', y: '8.5', width: '7', height: '7', rx: '1', key: 'core' }],
]);
