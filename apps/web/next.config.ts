import { withEve } from "eve/next";
import { createMDX } from "fumadocs-mdx/next";
import { withWorkflow } from "workflow/next";

const withMDX = createMDX();
export default withEve(
  withWorkflow(
    withMDX({
      cacheComponents: true,
      partialPrefetching: true,
      devIndicators: false,

      transpilePackages: [
        "@letterdesk/database",
        "@letterdesk/emails",
        "@letterdesk/ui",
      ],
    }),
  ),
);
