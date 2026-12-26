import { RootProvider } from "fumadocs-ui/provider/next";

import "./docs.css";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div data-docs className="flex min-h-screen flex-col">
      <RootProvider theme={{ enabled: false }}>{children}</RootProvider>
    </div>
  );
}
