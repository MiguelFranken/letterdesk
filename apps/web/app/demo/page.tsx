"use client";

import { useRouter } from "next/navigation";

import { SampleInbox } from "@/components/inbox/desk";

export default function Demo() {
  const router = useRouter();

  return <SampleInbox exit={() => router.replace("/")} />;
}
