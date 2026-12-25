import { pages } from "@/lib/settings/pages";
import { inboxRedirect } from "@/lib/settings/return-cookie";

// Bookmarks open the same dialog as the inbox controls. No standalone Settings UI.
export async function GET(
  _request: Request,
  context: { params: Promise<{ path?: Array<string> }> },
) {
  const { path = ["teams"] } = await context.params;
  const section = pages.find((page) => page.id === path[0]);

  return inboxRedirect(section?.id);
}
