import { useEffect, useState } from "react";

import type { Message } from "@/lib/inbox/mail";

export function scheduledMessage(thread: Array<Message>) {
  return thread.find(
    (m): m is Message & { autoSettlement: string } =>
      !!m.autoSettlement && m.autoSettlement !== "checking",
  );
}

export function SettlementTimer({ deadline }: { deadline: string }) {
  const [seconds, setSeconds] = useState<number>();
  useEffect(() => {
    const tick = () =>
      setSeconds(
        Math.max(0, Math.ceil((Date.parse(deadline) - Date.now()) / 1000)),
      );

    tick();
    const timer = setInterval(tick, 1000);

    return () => clearInterval(timer);
  }, [deadline]);

  return (
    <span
      role="timer"
      title="Time until automatic settlement"
      className="font-mono text-meta tabular-nums"
    >
      {seconds === undefined ? "…" : seconds + "s"}
    </span>
  );
}
