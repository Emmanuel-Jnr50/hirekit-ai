import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { PostHogProvider } from '@/components/analytics/posthog-provider';
import './globals.css';

/**
 * Uto (Fenotype) is a licensed commercial typeface. Outfit is a close,
 * OFL-licensed geometric substitute, self-hosted so builds don't depend on
 * Google Fonts. To use Uto, drop the licensed .woff2 files into /public/fonts
 * and point `src` at them (variable weight range 100–900).
 */
const sans = localFont({
  src: '../../public/fonts/Outfit-Variable.woff2',
  display: 'swap',
  variable: '--font-sans',
  weight: '100 900',
  fallback: ['ui-sans-serif', 'system-ui', 'Segoe UI', 'Arial', 'sans-serif'],
});

export const metadata: Metadata = {
  title: {
    default: 'HireKit — AI job application kits',
    template: '%s | HireKit',
  },
  description:
    'Tailor your CV, write a cover letter, score your match and prepare for interviews in minutes.',
  applicationName: 'HireKit',
  icons: {
    icon: [{ url: '/icon.png', type: 'image/png' }],
    apple: [{ url: '/apple-icon.png', type: 'image/png' }],
    shortcut: ['/icon.png'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f7f8f4',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <PostHogProvider>{children}</PostHogProvider>
      </body>
    </html>
  );
}
