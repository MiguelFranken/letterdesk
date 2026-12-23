import { ThemeProvider } from "next-themes";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";

import { SettingsErrors } from "./settings/use-autosave";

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
          <SettingsErrors />
        </ThemeProvider>
      </body>
    </html>
  );
}
