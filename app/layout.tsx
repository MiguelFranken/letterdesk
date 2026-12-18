import "@fontsource-variable/geist";
import "./globals.css";
export const metadata = {
  title: "Letterdesk · Inbox",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "Geist Variable, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
