"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ScriptLabel } from "@/components/tasks/ScriptLabel";
import { Glyph } from "@/components/ui/Glyph";
import { Segmented } from "@/components/ui/Segmented";
import { fullscreen } from "@/lib/fullscreen";
import {
  ALIGNS,
  clampTo,
  clock,
  COUNTDOWNS,
  countWords,
  defaultSettings,
  FONTS,
  parseSettings,
  RANGES,
  READING_LINES,
  scrollSpeed,
  spokenParts,
  type PrompterSettings,
  type RangeKey,
} from "@/lib/prompter";
import type { PrompterCommand, PrompterLink } from "@/lib/prompter-link";
import type { Task } from "@/lib/tasks";
import { useWakeLock } from "@/lib/use-wake-lock";
import { RoundButton } from "./ShootTools";

const STORE_KEY = "snf-prompter";
const HIDE_AFTER = 2500;
const FONT_STACK: Record<PrompterSettings["font"], string> = {
  sans: "var(--font-body)",
  serif: 'Georgia, "Times New Roman", serif',
  wide: "Verdana, Geneva, sans-serif",
};
// Where the text is read, from the top of the screen (dvh). High: close to the lens of a phone or laptop.
const LINE_AT: Record<PrompterSettings["line"], number> = { off: 22, high: 22, middle: 42 };
const FOCUSABLE = "button:not([disabled]), input:not([disabled])";

type Layout = { max: number; words: number; parts: { top: number; height: number }[] };

/** The same words under the reading line after the text changes size: which part, and how far into it. */
function carryOver(pos: number, from: Layout, to: Layout) {
  const i = from.parts.findLastIndex((p) => p.top <= pos);
  if (i < 0 || !to.parts[i]) return Math.min(pos, to.max);
  const into = from.parts[i].height ? Math.min(1, (pos - from.parts[i].top) / from.parts[i].height) : 0;
  return Math.min(to.max, to.parts[i].top + into * to.parts[i].height);
}

/**
 * A shoot's script as a teleprompter over the whole screen. The text moves by itself at a reading pace (words a
 * minute), and can still be dragged or scrolled by hand at any time: it carries on from there. A tap on the text or
 * Space starts and pauses it; the controls step aside while it runs. Settings are kept on this device.
 */
export function Teleprompter({
  videos,
  id,
  link,
  onStep,
  onClose,
}: {
  /** The day's videos in running order. */
  videos: Task[];
  /** The one being read. */
  id: string;
  /** Where a phone's remote is heard and answered. */
  link: PrompterLink;
  onStep: (id: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("prompter");
  const [settings, setSettings] = useState(() => {
    const defaults = defaultSettings(window.innerWidth);
    try {
      return parseSettings(localStorage.getItem(STORE_KEY), defaults);
    } catch {
      return defaults;
    }
  });
  const [playing, setPlaying] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [panel, setPanel] = useState(false);
  const [awake, setAwake] = useState(true); // the controls were just used
  const isFull = useSyncExternalStore(fullscreen.subscribe, fullscreen.active, () => false);

  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // The scroll, outside React: it changes every frame.
  const run = useRef({ pos: 0, shown: 0, holdUntil: 0, touching: false, layout: null as Layout | null, mouse: "", spaceTaken: false });
  const hideTimer = useRef(0);

  const video = videos.find((v) => v.id === id);
  const parts = spokenParts(video?.script ?? []);
  const words = countWords(parts);
  // Videos without a script are skipped (the open one stays, even if its script was just emptied).
  const readable = videos.filter((v) => v.id === id || spokenParts(v.script).length > 0);
  const at = readable.findIndex((v) => v.id === id);
  const running = playing || count !== null;
  const controls = awake || panel || !running;

  const set = (patch: Partial<PrompterSettings>) => setSettings((cur) => ({ ...cur, ...patch }));
  const nudge = (key: RangeKey, steps: number) => setSettings((cur) => ({ ...cur, [key]: clampTo(key, cur[key] + steps * RANGES[key].step) }));

  const poke = useCallback(() => {
    setAwake(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setAwake(false), HIDE_AFTER);
  }, []);

  // ---- The scroll ----

  /** Time left and the progress line, after anything moved. */
  const report = () => {
    const { pos, layout } = run.current;
    if (!layout) return;
    const pace = scrollSpeed(layout.max, layout.words, settings.speed);
    setLeft(pace ? Math.ceil((layout.max - pos) / pace) : 0);
    if (bar.current) bar.current.style.transform = `scaleX(${layout.max ? pos / layout.max : 0})`;
  };

  const place = (pos: number) => {
    const el = scroller.current;
    if (!el || !text.current) return;
    // Whole pixels by scrolling, the rest by a transform: smooth at slow speeds, and still an ordinary scroll area.
    el.scrollTop = Math.floor(pos);
    run.current.pos = pos;
    run.current.shown = el.scrollTop;
    text.current.style.transform = `translateY(${run.current.shown - pos}px)`;
  };

  /** Someone moved the text by hand: go on from where they left it, once it settles. */
  const followHand = (now: number) => {
    const el = scroller.current;
    if (!el || Math.abs(el.scrollTop - run.current.shown) < 1.5) return;
    run.current.pos = run.current.shown = el.scrollTop;
    run.current.holdUntil = now + 160;
  };

  const step = useEffectEvent((now: number, dt: number) => {
    const { layout, touching } = run.current;
    if (!layout) return;
    followHand(now);
    if (!touching && now > run.current.holdUntil) {
      const next = run.current.pos + scrollSpeed(layout.max, layout.words, settings.speed) * dt;
      place(Math.min(next, layout.max));
      if (next >= layout.max) setPlaying(false);
    }
    report();
  });

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // A stall (a busy phone, a hidden tab) never makes the text jump ahead.
      step(now, Math.min(0.1, Math.max(0, now - last) / 1000));
      last = now;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  // Measure on every change of size (settings, rotation, an edited script) and keep the same words on the line.
  const measure = useEffectEvent(() => {
    const el = scroller.current;
    const block = text.current;
    if (!el || !block) return;
    const layout: Layout = {
      max: block.offsetHeight,
      words,
      parts: [...block.querySelectorAll<HTMLElement>("[data-part]")].map((p) => ({ top: p.offsetTop, height: p.offsetHeight })),
    };
    const before = run.current.layout;
    run.current.layout = layout;
    place(before ? carryOver(run.current.pos, before, layout) : 0);
    report();
  });
  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(() => measure());
    if (text.current) ro.observe(text.current);
    if (scroller.current) ro.observe(scroller.current);
    return () => ro.disconnect();
  }, [id, words]);

  const glideTo = (pos: number) => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The running scroll waits for the jump (followHand keeps extending the wait until the jump settles).
    run.current.holdUntil = performance.now() + 160;
    scroller.current?.scrollTo({ top: Math.max(0, pos), behavior: still ? "auto" : "smooth" });
  };
  const jumpLines = (lines: number) => glideTo(run.current.pos + lines * settings.size * settings.leading);
  /** To the start of the next or previous part (Hook, Body, CTA). */
  const jumpPart = (dir: 1 | -1) => {
    const { pos, layout } = run.current;
    const tops = layout?.parts.map((p) => p.top) ?? [];
    glideTo((dir === 1 ? tops.find((y) => y > pos + 2) : tops.findLast((y) => y < pos - settings.size)) ?? (dir === 1 ? (layout?.max ?? 0) : 0));
  };

  // ---- Start, pause, move between scripts ----

  const stop = () => {
    setCount(null);
    setPlaying(false);
  };
  const toggle = () => {
    poke();
    if (running) return stop();
    const { pos, layout } = run.current;
    if (!parts.length || !layout) return;
    const from = pos >= layout.max - 1 ? 0 : pos;
    if (from !== pos) place(from);
    // The countdown is for stepping into frame: only from the top, not when carrying on after a pause.
    if (from < settings.size / 2 && settings.countdown) setCount(settings.countdown);
    else setPlaying(true);
  };
  const toStart = () => {
    stop();
    place(0);
    report();
  };
  const show = (next: string) => {
    stop();
    place(0);
    run.current.layout = null;
    onStep(next);
  };
  const goTo = (dir: 1 | -1) => {
    const next = readable[at + dir];
    if (next) show(next.id);
  };
  const toggleFull = () => (isFull ? fullscreen.exit() : fullscreen.enter());

  useEffect(() => {
    if (count === null) return;
    const timer = window.setTimeout(() => {
      if (count > 1) setCount(count - 1);
      else {
        setCount(null);
        setPlaying(true);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [count]);

  const save = useEffectEvent(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(settings));
    } catch {}
    report();
  });
  useEffect(() => save(), [settings]);

  useWakeLock();

  // ---- The phone's remote ----

  const tell = useEffectEvent(() => {
    const { pos, layout } = run.current;
    const pace = layout ? scrollSpeed(layout.max, layout.words, settings.speed) : 0;
    const part = Math.max(0, layout?.parts.findLastIndex((p) => p.top <= pos + 2) ?? 0);
    const box = layout?.parts[part];
    link.report({
      open: true,
      video: id,
      place: at + 1,
      total: readable.length,
      running,
      count,
      left: layout && pace ? Math.ceil((layout.max - pos) / pace) : 0,
      progress: layout?.max ? pos / layout.max : 0,
      part,
      into: box?.height ? Math.min(1, Math.max(0, (pos - box.top) / box.height)) : 0,
      speed: settings.speed,
      size: settings.size,
      full: isFull || !fullscreen.supported(),
      hidden: document.hidden,
    });
  });
  const obey = useEffectEvent((c: PrompterCommand) => {
    if (c.do === "ping") return tell();
    if (c.do === "open") return c.video === id ? tell() : show(c.video);
    if (c.do === "play") return running ? tell() : toggle();
    if (c.do === "pause") return running ? stop() : tell();
    if (c.do === "speed") return nudge("speed", c.by);
    if (c.do === "size") return nudge("size", c.by * 2);
    if (c.do === "script") return goTo(c.by);
    if (c.do === "start") toStart();
    if (c.do === "lines") jumpLines(c.by * 2);
    // Told again once the text has settled where it was sent.
    window.setTimeout(tell, 450);
  });
  useEffect(() => link.onCommand((c) => obey(c)), [link]);
  useEffect(() => tell(), [id, running, count, settings.speed, settings.size, isFull]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => tell(), 1000);
    return () => window.clearInterval(timer);
  }, [playing]);

  // ---- Keyboard ----

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const active = document.activeElement as HTMLElement | null;
    poke();
    if (e.key === "Tab") {
      const items = [...(root.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      const i = items.indexOf(active as HTMLElement);
      if (e.shiftKey ? i <= 0 : i === items.length - 1) {
        e.preventDefault();
        items.at(e.shiftKey ? -1 : 0)?.focus();
      }
      return;
    }
    const slider = active instanceof HTMLInputElement;
    if (slider && /^(Arrow|Home|End|Page)/.test(e.key)) return;
    // Space always starts and pauses, unless a button was reached with the keyboard: then it presses that button.
    if (e.key === " " && active instanceof HTMLButtonElement && active.matches(":focus-visible")) return;
    const actions: Record<string, () => void> = {
      " ": toggle,
      ArrowUp: () => nudge("speed", 1),
      ArrowDown: () => nudge("speed", -1),
      ArrowLeft: () => jumpLines(-2),
      ArrowRight: () => jumpLines(2),
      // A presentation remote sends these.
      PageUp: () => jumpPart(-1),
      PageDown: () => jumpPart(1),
      Home: toStart,
      "+": () => nudge("size", 2),
      "=": () => nudge("size", 2),
      "-": () => nudge("size", -2),
      n: () => goTo(1),
      p: () => goTo(-1),
      m: () => set({ mirror: !settings.mirror }),
      f: toggleFull,
      s: () => setPanel(!panel),
      Escape: () => {
        if (!panel) return onClose();
        // Focus goes back to the button that opens the panel, not to nowhere.
        if (active?.closest("[data-prompter-settings]")) root.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
        setPanel(false);
      },
    };
    const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    // Firefox presses a focused button on key up: remember that Space was already used.
    if (e.key === " ") run.current.spaceTaken = true;
    if (e.repeat && !/^(Arrow|[+=-])/.test(e.key)) return;
    action();
  });
  const onKeyUp = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== " " || !run.current.spaceTaken) return;
    run.current.spaceTaken = false;
    e.preventDefault();
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    const down = (e: KeyboardEvent) => onKey(e);
    const up = (e: KeyboardEvent) => onKeyUp(e);
    document.addEventListener("keydown", down, true);
    document.addEventListener("keyup", up, true);
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", down, true);
      document.removeEventListener("keyup", up, true);
      html.style.overflow = was;
      window.clearTimeout(hideTimer.current);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  if (!video) return null;

  const lineAt = LINE_AT[settings.line];
  // The first part's name stands above the reading line, so it starts on the first words (the label's own height).
  const lead = settings.labels && parts[0]?.label.trim() ? Math.max(settings.size * 0.45, 13) * 1.55 : 0;
  const fade = `transition-opacity duration-[var(--dur-fast)] ${controls ? "" : "pointer-events-none opacity-0"}`;

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t("label", { title: video.title })}
      tabIndex={-1}
      onPointerMove={(e) => {
        // The browser also reports a "move" when text scrolls under a still mouse: only a real one counts.
        const now = `${e.clientX},${e.clientY}`;
        if (e.pointerType === "mouse" && now !== run.current.mouse) {
          run.current.mouse = now;
          poke();
        }
      }}
      className={`always-dark snf-fade fixed inset-0 z-[70] overflow-hidden bg-prompter text-ink outline-none focus-visible:shadow-none ${controls ? "" : "cursor-none"}`}
    >
      {/* Everything the reader sees flips together for the glass in front of the lens; the controls don't. */}
      <div className="absolute inset-0" style={settings.mirror ? { transform: "scaleX(-1)" } : undefined}>
        {settings.line !== "off" && parts.length > 0 && (
          <div aria-hidden className="absolute inset-x-0 bg-chip" style={{ top: `${lineAt}dvh`, height: settings.size * settings.leading }}>
            <span className="absolute inset-y-0 left-0 w-1 bg-accent" />
            <span className="absolute inset-y-0 right-0 w-1 bg-accent" />
          </div>
        )}
        <div
          ref={scroller}
          tabIndex={-1}
          onScroll={() => {
            followHand(performance.now());
            if (!playing) report();
          }}
          onTouchStart={() => void (run.current.touching = true)}
          onTouchEnd={(e) => void (run.current.touching = e.touches.length > 0)}
          onTouchCancel={() => void (run.current.touching = false)}
          onClick={() => (panel ? setPanel(false) : toggle())}
          className={`no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain outline-none [overflow-anchor:none] focus-visible:shadow-none ${count !== null ? "opacity-30" : ""}`}
        >
          {parts.length > 0 ? (
            <div style={{ paddingTop: `calc(${lineAt}dvh - ${lead}px)`, paddingBottom: `calc(${100 - lineAt}dvh + ${lead}px)` }}>
              <div
                ref={text}
                className="relative flex flex-col gap-[0.7em] px-5 lg:px-10"
                style={{
                  width: `${settings.width}%`,
                  marginLeft: `${((100 - settings.width) * settings.position) / 100}%`,
                  fontSize: settings.size,
                  lineHeight: settings.leading,
                  textAlign: settings.align,
                  fontFamily: FONT_STACK[settings.font],
                  fontWeight: settings.bold ? 700 : 400,
                }}
              >
                {parts.map((part, i) => (
                  <div key={i} data-part className="flex flex-col">
                    {settings.labels && <ScriptLabel label={part.label} className="!text-[max(0.45em,13px)]" />}
                    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{part.text.trim()}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="grid h-full place-items-center px-10 text-center text-[20px] text-ink2">{t("empty")}</p>
          )}
        </div>
        {count !== null && (
          <span key={count} role="status" className="display snf-pop pointer-events-none absolute inset-0 grid place-items-center text-[min(45vmin,320px)]">
            {count}
          </span>
        )}
      </div>

      <div onPointerDown={poke} className={`absolute inset-x-3 top-3 flex items-start justify-between gap-3 lg:inset-x-5 lg:top-5 ${fade}`}>
        <div className="glass flex min-h-11 min-w-0 flex-col justify-center rounded-lg px-4 py-1.5 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-center [@media(max-height:500px)]:gap-3">
          <span className="truncate text-[15px] font-semibold leading-snug">{video.title}</span>
          <span className="truncate text-[13px] leading-snug text-ink2 [@media(max-height:500px)]:flex-none">
            {[readable.length > 1 && t("place", { n: at + 1, total: readable.length }), parts.length > 0 && t("left", { time: clock(left) })].filter(Boolean).join(", ")}
          </span>
        </div>
        <div className="flex flex-none gap-2">
          {fullscreen.supported() && <RoundButton glass icon={isFull ? "shrink" : "expand"} label={t(isFull ? "exitFull" : "full")} onClick={toggleFull} />}
          <RoundButton glass icon="close" label={t("close")} onClick={onClose} />
        </div>
      </div>

      {/* The panel comes after the bar in the order of Tab, and stands above it on screen. */}
      <div onPointerDown={poke} className={`absolute inset-x-0 bottom-[calc(var(--nav-bottom)+12px)] flex flex-col-reverse items-center gap-2.5 px-3 lg:bottom-5 ${fade}`}>
        <div className="glass relative flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 overflow-hidden rounded-menu p-2">
          <span aria-hidden className="absolute inset-x-5 bottom-0.5 h-[3px] overflow-hidden rounded-full bg-chip">
            <span ref={bar} className="block h-full origin-left bg-accent" style={{ transform: "scaleX(0)" }} />
          </span>
          <div className="flex items-center" role="group" aria-label={t("speed")}>
            <RoundButton icon="minus" label={t("slower")} disabled={settings.speed <= RANGES.speed.min} onClick={() => nudge("speed", -1)} />
            <span aria-live="polite" className="flex w-[92px] flex-col items-center leading-none">
              <span className="text-[18px] font-semibold">{settings.speed}</span>
              <span className="mt-1 text-[11px] text-ink2">{t("wpm")}</span>
            </span>
            <RoundButton icon="plus" label={t("faster")} disabled={settings.speed >= RANGES.speed.max} onClick={() => nudge("speed", 1)} />
          </div>
          <div className="flex items-center gap-1">
            <RoundButton icon="toTop" label={t("toStart")} disabled={!parts.length} onClick={toStart} />
            {readable.length > 1 && <RoundButton icon="left" label={t("prev")} disabled={at <= 0} onClick={() => goTo(-1)} />}
            <button
              type="button"
              aria-label={t(running ? "pause" : "play")}
              title={t(running ? "pause" : "play")}
              disabled={!parts.length}
              onClick={toggle}
              className="mx-1 grid size-14 cursor-pointer place-items-center rounded-full bg-accent shadow-[var(--shadow-accent)] disabled:cursor-default disabled:opacity-45"
            >
              <Glyph name={running ? "pause" : "play"} size={26} strokeWidth={2} />
            </button>
            {readable.length > 1 && <RoundButton icon="right" label={t("next")} disabled={at === readable.length - 1} onClick={() => goTo(1)} />}
            <RoundButton icon="sliders" label={t("settings")} expanded={panel} onClick={() => setPanel(!panel)} />
          </div>
        </div>
        {panel && <SettingsPanel settings={settings} set={set} onReset={() => setSettings((cur) => ({ ...defaultSettings(window.innerWidth), speed: cur.speed }))} />}
      </div>
    </div>,
    document.body,
  );
}

const SHORTCUTS = ["play", "speed", "lines", "parts", "start", "size", "scripts", "mirror", "full", "settings", "close"] as const;

function SettingsPanel({ settings: s, set, onReset }: { settings: PrompterSettings; set: (patch: Partial<PrompterSettings>) => void; onReset: () => void }) {
  const t = useTranslations("prompter");
  const slider = (key: RangeKey, value: string, disabled = false) => (
    <label className={`flex flex-col ${disabled ? "opacity-45" : ""}`}>
      <span className="flex justify-between gap-3 text-[13px]">
        <span className="font-semibold text-ink2">{t(key)}</span>
        <span className="text-ink">{value}</span>
      </span>
      <input
        type="range"
        {...RANGES[key]}
        value={s[key]}
        disabled={disabled}
        aria-valuetext={value}
        onChange={(e) => set({ [key]: clampTo(key, Number(e.target.value)) })}
        className="h-8 w-full cursor-pointer rounded-full accent-[var(--accent)] disabled:cursor-default max-lg:h-11"
      />
    </label>
  );
  const choice = <K extends "align" | "font" | "line" | "countdown">(key: K, name: string, options: readonly PrompterSettings[K][], label: (o: PrompterSettings[K]) => string) => (
    <div role="group" aria-label={name} className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-ink2">{name}</span>
      <Segmented full size="sm" items={options.map((o) => ({ key: String(o), label: label(o), active: s[key] === o, onClick: () => set({ [key]: o }) }))} />
    </div>
  );
  const toggle = (key: "bold" | "labels" | "mirror", hint?: ReactNode) => (
    <button type="button" role="switch" aria-checked={s[key]} onClick={() => set({ [key]: !s[key] })} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 whitespace-normal rounded-sm text-left">
      <span className="flex flex-col">
        <span className="text-[14px] font-semibold text-ink">{t(key)}</span>
        {hint && <span className="text-[13px] leading-snug text-ink2">{hint}</span>}
      </span>
      <span aria-hidden className={`relative h-5 w-9 flex-none rounded-full transition-colors ${s[key] ? "bg-accent" : "bg-line2"}`}>
        <span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-offwhite transition-transform ${s[key] ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
  const where = s.position === 50 ? t("positionMiddle") : s.position < 50 ? t("positionLeft", { n: 100 - s.position * 2 }) : t("positionRight", { n: s.position * 2 - 100 });
  return (
    <div
      role="group"
      data-prompter-settings
      aria-label={t("settings")}
      className="menu menu-up flex max-h-[48dvh] w-full max-w-[400px] flex-col gap-4 overflow-y-auto overscroll-contain bg-pop p-5 [@media(max-height:500px)]:max-h-[calc(100dvh-160px)] [@media(max-height:500px)]:max-w-[300px] [@media(max-height:500px)]:self-end lg:mr-2 lg:max-h-[calc(100dvh-196px)] lg:self-end wide:absolute wide:bottom-0 wide:right-5 wide:mr-0 wide:max-h-[calc(100dvh-120px)]"
    >
      {slider("size", t("px", { n: s.size }))}
      {slider("width", t("percent", { n: s.width }))}
      {slider("position", s.width === 100 ? t("positionFull") : where, s.width === 100)}
      {choice("align", t("align"), ALIGNS, (o) => t(`aligns.${o}`))}
      {slider("leading", s.leading.toFixed(1))}
      {choice("font", t("font"), FONTS, (o) => t(`fonts.${o}`))}
      {choice("line", t("line"), READING_LINES, (o) => t(`lines.${o}`))}
      {choice("countdown", t("countdown"), COUNTDOWNS, (o) => (o ? t("seconds", { n: o }) : t("lines.off")))}
      <div className="flex flex-col">
        {toggle("bold")}
        {toggle("labels", t("labelsHint"))}
        {toggle("mirror", t("mirrorHint"))}
      </div>
      <dl className="hidden grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-line pt-4 text-[13px] [@media(pointer:fine)]:grid">
        {SHORTCUTS.map((k) => (
          <div key={k} className="contents">
            <dt className="font-semibold text-ink">{t(`keys.${k}`)}</dt>
            <dd className="text-ink2">{t(`keysDo.${k}`)}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onReset} className="h-10 flex-none cursor-pointer self-start rounded-full border border-line2 px-4 text-[13px] font-medium text-ink max-lg:h-11">
        {t("reset")}
      </button>
    </div>
  );
}
