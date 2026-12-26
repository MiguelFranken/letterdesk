import { ThemeProvider } from "next-themes";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import { Toaster } from "@/components/providers/toaster";

import "./globals.css";

export const metadata = {
  title: "Letterdesk",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-background font-sans text-copy text-foreground antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          storageKey="letterdesk-theme"
        >
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
