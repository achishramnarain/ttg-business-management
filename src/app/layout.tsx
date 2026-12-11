import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'TTG Group',
  manifest: '/manifest.webmanifest',
  icons: { apple: '/icons/apple-touch-icon.png', icon: '/icons/icon-192.png' },
  appleWebApp: { capable: true, title: 'TTG Group', statusBarStyle: 'black-translucent' }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0A1B3D',
  viewportFit: 'cover'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-navy-900 antialiased">{children}</body>
    </html>
  );
}
