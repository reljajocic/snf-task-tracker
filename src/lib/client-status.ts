// Client/project constants that client components can import too.
export const CLIENT_STATUSES = ["active", "prospect", "paused", "finished"] as const;
export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const CLIENT_STATUS_COLOR: Record<ClientStatus, string> = {
  active: "var(--client-active)",
  prospect: "var(--client-prospect)",
  paused: "var(--client-paused)",
  finished: "var(--client-finished)",
};

/** "NoLimit Gym" → "NG" */
export function clientInitials(name: string) {
  return name
    .replace(/[[\]()]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
