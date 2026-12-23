"use client";

import { useEffect } from "react";

import { pages } from "./pages";

export default function Settings() {
  useEffect(() => {
    const page = pages.find((p) => p.id === location.hash.slice(1));
    location.replace("/settings/" + (page?.id ?? "teams") + location.search);
  }, []);

  return null;
}
