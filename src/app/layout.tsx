import type { Metadata } from 'next';
import {
  Plus_Jakarta_Sans,
  Bricolage_Grotesque,
  JetBrains_Mono,
  Fraunces,
  Manrope,
} from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-bricolage',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-fraunces',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const SITE_TITLE = 'FrameVault — Capture, Local AI Synthesis & Grading Studio';
const SITE_DESCRIPTION =
  'FrameVault local-first imaging suite: full-resolution web & Instagram capture, local folder gallery, batch crop/resize, non-destructive color grading, GIF89a motion, Ollama/Gemma vision, and local SD/ComfyUI/MOSS generation.';

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var raw = localStorage.getItem('fv_studio_theme_v1');
    var lightThemes = { 'archival-paper': true, 'gallery-monograph': true };
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.themeId) {
        document.documentElement.setAttribute('data-fv-theme', parsed.themeId);
        if (lightThemes[parsed.themeId]) {
          document.documentElement.classList.remove('dark');
        } else {
          document.documentElement.classList.add('dark');
        }
        return;
      }
    }
    var legacy = localStorage.getItem('theme');
    if (legacy === 'light') {
      document.documentElement.setAttribute('data-fv-theme', 'archival-paper');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.setAttribute('data-fv-theme', 'obsidian-atelier');
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${bricolageGrotesque.variable} ${jetbrainsMono.variable} ${fraunces.variable} ${manrope.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        suppressHydrationWarning
        className="studio-canvas-bg text-[var(--fv-ink)] font-sans antialiased min-h-screen selection:bg-blue-600/20 selection:text-blue-600 dark:selection:text-blue-400"
      >
        {children}
      </body>
    </html>
  );
}
