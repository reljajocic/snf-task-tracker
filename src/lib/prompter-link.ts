import { createClient } from "@/lib/supabase/client";

// The live line between one person's devices on one shoot: a phone steers the teleprompter open on a laptop or
// tablet. A private Realtime channel named after the account (see 20261222120000_prompter_remote.sql), so nobody
// else's device can hear it or send on it. Nothing is stored.

/** What the remote asks for. Steps rather than values: the screen knows where it stands, the phone may be behind. */
export type PrompterCommand =
  | { do: "ping" | "play" | "pause" | "start" | "close" }
  | { do: "open"; video: string }
  | { do: "speed" | "size" | "lines" | "script"; by: 1 | -1 };

/** What the screen answers. */
export type PrompterState =
  | { open: false }
  | {
      open: true;
      video: string;
      /** Its place in the screen's own running order (which may differ from the phone's), from 1. */
      place: number;
      total: number;
      running: boolean;
      /** Seconds to go in the countdown. */
      count: number | null;
      /** Seconds of reading left. */
      left: number;
      /** 0 to 1. */
      progress: number;
      /** Which spoken part is on the reading line. */
      part: number;
      /** How far into that part, 0 to 1. */
      into: number;
      speed: number;
      size: number;
      /** False when it could fill the whole screen but doesn't. */
      full: boolean;
      /** The page is behind another tab or window: the browser holds the text still. */
      hidden: boolean;
    };

export type PrompterScreen = { id: string; kind: "laptop" | "tablet"; hidden: boolean; since: number };
type Snapshot = {
  online: boolean;
  screens: PrompterScreen[];
  /** The one being steered: remembered while it's off the line, so messages name the right device. */
  steering: PrompterScreen["kind"] | null;
};

export const NO_LINK: Snapshot = { online: false, screens: [], steering: null };
/** The screen only talks while a remote is asking. */
const ASKED_FOR = 10_000;

/** The one to steer: in front before hidden, then the one opened last. */
export function pickScreen(screens: PrompterScreen[], chosen: string | null): PrompterScreen | null {
  const same = screens.find((s) => s.id === chosen);
  return same ?? [...screens].sort((a, b) => Number(a.hidden) - Number(b.hidden) || b.since - a.since)[0] ?? null;
}

/** Phones hold the remote; anything bigger can show the text. */
const isPhone = () => Math.min(window.screen.width, window.screen.height) < 700;

export type PrompterLink = ReturnType<typeof createPrompterLink>;

export function createPrompterLink(userId: string, shootId: string) {
  // Tells this account's own open pages apart; crypto.randomUUID is missing on older phones and plain http.
  const id = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 8)).join("");
  const watchers = new Set<() => void>();
  const commands = new Set<(c: PrompterCommand) => void>();
  const states = new Set<(s: PrompterState) => void>();
  let snapshot = NO_LINK;
  let chosen: string | null = null;
  let asked = -Infinity;
  let say: ((event: "cmd" | "state", payload: Record<string, unknown>) => void) | null = null;

  const update = (patch: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...patch };
    watchers.forEach((w) => w());
  };
  const listen =
    <T,>(set: Set<T>) =>
    (cb: T) => {
      set.add(cb);
      return () => void set.delete(cb);
    };

  return {
    subscribe: listen(watchers),
    get: () => snapshot,
    onCommand: listen(commands),
    onState: listen(states),

    /** Phone: to the screen being steered. */
    send(command: PrompterCommand) {
      const screen = pickScreen(snapshot.screens, chosen);
      chosen = screen?.id ?? null;
      if (screen && screen.kind !== snapshot.steering) update({ steering: screen.kind });
      if (chosen) say?.("cmd", { to: chosen, command });
    },
    /** Phone: pick the screen anew (the next time the remote is opened). */
    release() {
      chosen = null;
    },
    /** Screen: how it stands, if a remote is listening. */
    report(state: PrompterState) {
      if (performance.now() - asked < ASKED_FOR) say?.("state", { from: id, state });
    },

    connect() {
      const supabase = createClient();
      const phone = isPhone();
      const since = Date.now();
      let gone = false;
      let close = () => {};
      void (async () => {
        await supabase.realtime.setAuth();
        if (gone) return;
        const channel = supabase.channel(`prompter:${userId}:${shootId}`, { config: { private: true, broadcast: { self: false }, presence: { key: id } } });
        const announce = () => {
          const kind = window.matchMedia("(any-pointer: fine)").matches ? "laptop" : "tablet";
          if (!phone && snapshot.online) void channel.track({ id, kind, hidden: document.hidden, since } satisfies PrompterScreen);
        };
        channel
          .on("broadcast", { event: "cmd" }, ({ payload }) => {
            if (payload?.to !== id) return;
            asked = performance.now();
            commands.forEach((cb) => cb(payload.command as PrompterCommand));
          })
          .on("broadcast", { event: "state" }, ({ payload }) => {
            if (phone && payload?.from === chosen) states.forEach((cb) => cb(payload.state as PrompterState));
          })
          .on("presence", { event: "sync" }, () => {
            if (phone) update({ screens: Object.values(channel.presenceState<PrompterScreen>()).map((entries) => entries[entries.length - 1]) });
          })
          .subscribe((status) => {
            if (gone) return;
            const online = status === "SUBSCRIBED";
            say = online ? (event, payload) => void channel.send({ type: "broadcast", event, payload }) : null;
            // Off the line, the list of screens is kept: it comes back with the connection.
            update({ online });
            announce();
          });
        document.addEventListener("visibilitychange", announce);
        close = () => {
          document.removeEventListener("visibilitychange", announce);
          void supabase.removeChannel(channel);
        };
      })().catch(() => {}); // no connection: the teleprompter works on its own
      return () => {
        gone = true;
        say = null;
        close();
        update(NO_LINK);
      };
    },
  };
}
