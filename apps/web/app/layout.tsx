import { ThemeProvider } from "next-themes";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import { Toaster } from "./toaster";

import "./globals.css";

export const metadata = {
  title: "Letterdesk · Inbox",
  robots: { index: false, follow: false },
};

export default function Layout({
  children,
  settings,
}: {
  children: React.ReactNode;
  settings: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-background font-sans text-sm text-foreground antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          storageKey="letterdesk-theme"
        >
          {children}
          {settings}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
