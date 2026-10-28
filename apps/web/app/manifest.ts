import type { MetadataRoute } from 'next';

/** Install and home-screen details. The icon is the moon tile in public/icon.svg. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'shipLua',
    short_name: 'shipLua',
    description: 'Analytics and live ops for Roblox games',
    start_url: '/app',
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#09090b',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
