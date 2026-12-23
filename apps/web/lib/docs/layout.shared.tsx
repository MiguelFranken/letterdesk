import { Brand } from "@/components/workspace/controls";
import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
export function baseOptions(): BaseLayoutProps {
  return {
    nav: { title: <Brand />, url: "/" },
    links: [
      { text: "Open inbox", url: "/" },
      { text: "OpenAPI JSON", url: "/api/v1/openapi.json", external: true },
    ],
  };
}
