import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import { Brand } from "@/components/workspace/controls";

export function baseOptions(): BaseLayoutProps {
  return {
    nav: { title: <Brand />, url: "/" },
    links: [
      { text: "Open inbox", url: "/inbox" },
      { text: "OpenAPI JSON", url: "/api/v1/openapi.json", external: true },
    ],
  };
}
