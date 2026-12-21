import SettingsDialog from "@/app/settings/dialog";
import { SettingsNav } from "@/app/settings/navigation";
import { identity } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const who = await identity();
  if (!who) redirect("/");
  return (
    <SettingsDialog>
      <SettingsNav owner={who.owner} />
      {children}
    </SettingsDialog>
  );
}
