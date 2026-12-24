import { DefaultSandbox, defineSandbox } from "eve/sandbox";

// Warm Eve's workflow and inbox only. The sidebar's tools use HTTP and
// structured UI, so allocating a sandbox before a message would waste compute.
export const environment = DefaultSandbox.environment({ idleTimeoutMs: 0 });

export default defineSandbox(() => environment.open());
