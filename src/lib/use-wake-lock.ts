import { useEffect } from "react";

/** The screen doesn't dim or lock while this is mounted. The browser lets go when the tab is hidden: ask again. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const hold = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock?.request("screen");
        if (gone) void got?.release();
        else lock = got ?? null;
      } catch {} // low battery or not supported: everything else works all the same
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}
