import { z } from "zod";

export const timeZone = z
  .string()
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });

      return true;
    } catch {
      return false;
    }
  });
