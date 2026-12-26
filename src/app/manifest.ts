import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'HUMAN — Work Smarter. Achieve More.',
    short_name: 'HUMAN',
    description:
      'Work Smarter. Achieve More. Tasks, attendance, approvals and store performance for frontline teams.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#07060c',
    theme_color: '#07060c',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
