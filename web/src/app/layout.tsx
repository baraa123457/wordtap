import type { Metadata, Viewport } from "next";
import "@fontsource-variable/readex-pro";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { SegmentedEnhancer } from "@/components/SegmentedEnhancer";

export const metadata: Metadata = {
  title: "WordTap: practice the words you tap while watching",
  description:
    "WordTap keeps every subtitle word you translate with the browser extension and turns them into short daily practice.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="theme-color" content="#ffffff" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){
              try {
                var raw = localStorage.getItem('wordtap_settings');
                var parsed = null;
                try {
                  if (raw && raw !== 'undefined' && raw !== 'null') parsed = JSON.parse(raw);
                } catch(e) {}
                var t = (parsed && parsed.theme) || localStorage.getItem('wordtap_theme') || 'system';
                var root = document.documentElement;
                var media = window.matchMedia('(prefers-color-scheme: dark)');
                var tint = document.querySelector('meta[name="theme-color"]');
                function syncTint() {
                  var color = getComputedStyle(root).getPropertyValue('--surface').trim();
                  tint.content = color || (root.classList.contains('dark') ? '#141731' : '#ffffff');
                }
                function setMode(mode) {
                  var dark = mode === 'dark' || (mode === 'system' && media.matches);
                  root.classList.toggle('dark', dark);
                  root.classList.toggle('light', !dark);
                  root.setAttribute('data-theme', mode);
                  syncTint();
                }
                setMode(t);
                window.addEventListener('wordtap_theme_changed', syncTint);
                media.addEventListener('change', function() {
                  if (root.getAttribute('data-theme') === 'system') setMode('system');
                });
              } catch(e) {}
            })()`,
          }}
        />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
        <SegmentedEnhancer />
      </body>
    </html>
  );
}
