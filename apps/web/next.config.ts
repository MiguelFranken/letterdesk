import { withWorkflow } from "workflow/next";
import { withEve } from "eve/next";
export default withEve(
  withWorkflow({ devIndicators: false, transpilePackages: ["@letterdesk/ui"] }),
);
