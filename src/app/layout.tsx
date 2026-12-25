import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Vernier", template: "%s · Vernier" },
  description: "A keyboard-first terminal for market data. Quotes, charts, news, screens and watchlists from one command bar.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e3e9ea" },
    { media: "(prefers-color-scheme: dark)", color: "#0c171c" },
  ],
};

// Applies the saved theme before first paint. The account copy is synced by the shell.
const themeScript = `try{var t=localStorage.getItem("vernier-theme");if(t==="day"||t==="night")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
