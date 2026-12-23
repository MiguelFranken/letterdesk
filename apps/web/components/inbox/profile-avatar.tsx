import Image from "next/image";
import { useState } from "react";

import { avatarInitial } from "@/lib/inbox/mail";

export function ProfileAvatar({
  label,
  picture,
}: {
  label: string;
  picture?: string;
}) {
  const [failed, setFailed] = useState<string>();
  if (!picture || failed === picture) {
    return avatarInitial(label);
  }

  return (
    <Image
      unoptimized
      alt=""
      className="size-full rounded-full object-cover"
      width={28}
      height={28}
      referrerPolicy="no-referrer"
      src={picture}
      onError={() => setFailed(picture)}
    />
  );
}
