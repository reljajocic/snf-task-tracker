import { AVATAR_COLORS } from "@/lib/team";

type Person = { initials: string; avatar_bg: string; avatar_fg: string; full_name?: string; avatar_url?: string | null };

/** Circle with the person's photo, or their initials on their colour. Stacks overlap by 8px. */
export function Avatar({ person, size = 28 }: { person: Person; size?: number }) {
  if (person.avatar_url) {
    return (
      <img
        src={person.avatar_url}
        alt={person.full_name ?? person.initials}
        title={person.full_name}
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size, background: person.avatar_bg }}
      />
    );
  }
  return (
    <span
      title={person.full_name}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        background: person.avatar_bg,
        color: person.avatar_fg,
        fontSize: Math.round(size * 0.43),
      }}
    >
      {person.initials}
    </span>
  );
}

const OVERLAP = 8;
const GAP = 2;

/** Overlapping avatars. Each one is cut where the next sits on it (a gap of 2px), so they read apart on any background,
 *  and a stack that fades (done work) fades as one shape. */
export function AvatarStack({ people, size = 28 }: { people: Person[]; size?: number; ring?: string }) {
  const r = size / 2;
  const cut = `radial-gradient(circle ${r + GAP}px at ${size - OVERLAP + r}px 50%, rgb(0 0 0 / 0) 99%, #000 100%)`;
  return (
    // Fixed size and aligned to the top: inside a flex row it would otherwise stretch.
    <span className="inline-flex flex-none items-start self-start">
      {people.map((p, i) => (
        <span
          key={p.initials + i}
          className="flex flex-none rounded-full"
          style={{
            width: size,
            height: size,
            marginLeft: i === 0 ? 0 : -OVERLAP,
            ...(i < people.length - 1 ? { WebkitMaskImage: cut, maskImage: cut } : null),
          }}
        >
          <Avatar person={p} size={size} />
        </span>
      ))}
    </span>
  );
}

/** Slate n' Frame speaking as the studio (notes and summaries in the client portal): "S" on the brand peach. */
const STUDIO = { initials: "S", full_name: "Slate n' Frame", avatar_bg: AVATAR_COLORS[0].bg, avatar_fg: AVATAR_COLORS[0].fg };
export function StudioAvatar({ size = 32 }: { size?: number }) {
  return <Avatar person={STUDIO} size={size} />;
}
