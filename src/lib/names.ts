/** "Ana, Marko" ⇄ ["Ana", "Marko"]: names live in tasks.on_camera, comma-separated. */
export const splitNames = (s: string | null) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
export const joinNames = (names: string[]) => names.join(", ") || null;
