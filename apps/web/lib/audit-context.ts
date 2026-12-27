import { AsyncLocalStorage } from "node:async_hooks";

export const auditSession = new AsyncLocalStorage<string>();
