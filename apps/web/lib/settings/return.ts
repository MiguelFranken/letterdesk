import { pages } from "./pages";
import type { Destination } from "./pages";

export function consumeReturn(name: string): Destination | undefined {
  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith(name + "="));

  if (!cookie) {
    return;
  }

  document.cookie = name + "=; Path=/inbox; Max-Age=0; SameSite=Lax";
  const value = cookie.slice(name.length + 1);
  const page = pages.find((item) => item.id === value);
  if (page) {
    return { section: page.id };
  }

  const [provider, status] = value.split(".");
  if (provider === "mcp" && (status === "connected" || status === "failed")) {
    return { section: "connectors", status };
  }

  if (
    provider === "instagram" &&
    ["connected", "selection", "changed", "cancelled", "failed"].includes(
      status,
    )
  ) {
    return { section: "channels", channel: "instagram", status };
  }
}
