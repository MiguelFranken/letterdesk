import { withWorkflow } from "workflow/next";
import { withEve } from "eve/next";
import { createMDX } from "fumadocs-mdx/next";
const withMDX = createMDX();
export default withEve(
  withWorkflow(
    withMDX({
      cacheComponents: true,
      partialPrefetching: true,
      devIndicators: false,
      transpilePackages: ["@letterdesk/emails", "@letterdesk/ui"],
    }),
  ),
);
