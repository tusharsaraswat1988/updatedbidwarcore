import { useEffect, useState } from "react";
import { getServerNowMs } from "@workspace/api-base/server-clock";

export function useTimerExpired(timerEndsAt: string | null | undefined): boolean {
  const [expired, setExpired] = useState<boolean>(() => {
    if (!timerEndsAt) return false;
    return new Date(timerEndsAt).getTime() <= getServerNowMs();
  });

  useEffect(() => {
    if (!timerEndsAt) { setExpired(false); return; }
    const remaining = new Date(timerEndsAt).getTime() - getServerNowMs();
    if (remaining <= 0) { setExpired(true); return; }
    setExpired(false);
    const id = setTimeout(() => setExpired(true), remaining);
    return () => clearTimeout(id);
  }, [timerEndsAt]);

  return expired;
}
