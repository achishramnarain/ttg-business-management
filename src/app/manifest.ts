import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'TTG Business',
    short_name: 'TTG Business',
    description: 'TTG Group business management',
    start_url: '/login',
    scope: '/',
    display: 'standalone',
    background_color: '#091a38',
    theme_color: '#0a1b3d',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable'
      }
    ]
  };
}
