"use client";

import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ScriptLabel } from "@/components/tasks/ScriptLabel";
import { Button } from "@/components/ui/Button";
import { Glyph } from "@/components/ui/Glyph";
import { clock, RANGES, spokenParts } from "@/lib/prompter";
import { NO_LINK, type PrompterCommand, type PrompterLink, type PrompterState } from "@/lib/prompter-link";
import type { Task } from "@/lib/tasks";
import { useWakeLock } from "@/lib/use-wake-lock";
import { RoundButton } from "./ShootTools";

const ASK_EVERY = 2500;
const LOST_AFTER = 7000;

/**
 * The phone as a remote for the teleprompter open on the same account's laptop or tablet. It shows only what that
 * screen says about itself, so both always agree. Closing the remote leaves the screen as it is.
 */
export function PrompterRemote({ videos, link, onClose }: { videos: Task[]; link: PrompterLink; onClose: () => void }) {
  const t = useTranslations("prompter");
  const [state, setState] = useState<PrompterState | null>(null);
  const [lost, setLost] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const heard = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const read = useRef<HTMLDivElement>(null);
  const { online, steering } = useSyncExternalStore(link.subscribe, link.get, () => NO_LINK);
  const device = steering ?? "laptop";
  useWakeLock();

  useEffect(() => {
    heard.current = performance.now();
    const stop = link.onState((s) => {
      heard.current = performance.now();
      setLost(false);
      setState(s);
      if (s.open) setLast(s.video);
      if (s.open && s.running) setStarted(true);
    });
    // Asking is also how the screen knows someone is listening. The first one leaves time for it to open.
    const ask = () => {
      link.send({ do: "ping" });
      setLost(performance.now() - heard.current > LOST_AFTER);
    };
    const first = window.setTimeout(ask, 500);
    const timer = window.setInterval(ask, ASK_EVERY);
    return () => {
      stop();
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [link]);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") return onClose();
    if (e.key !== "Tab") return;
    const items = [...(root.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey ? i <= 0 : i === items.length - 1) {
      e.preventDefault();
      items.at(e.shiftKey ? -1 : 0)?.focus();
    }
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    const down = (e: KeyboardEvent) => onKey(e);
    document.addEventListener("keydown", down);
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", down);
      html.style.overflow = was;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  const send = (command: PrompterCommand) => () => link.send(command);
  const now = state?.open ? state : null;
  const video = videos.find((v) => v.id === (now?.video ?? last));
  const part = spokenParts(video?.script ?? [])[now?.part ?? 0];
  const again = last ?? videos.find((v) => spokenParts(v.script).length > 0)?.id;
  const off = !now || lost || !online;
  const problem = lost ? t("remote.lost", { device }) : now?.hidden ? t("remote.hidden", { device }) : null;
  // Only before the first start: after that it's known, and the space is for the text.
  const tip = !problem && now && !now.full && !started ? t("remote.full", { device }) : null;

  // The words on the phone follow the reading.
  const into = now?.into ?? 0;
  useEffect(() => {
    const el = read.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollTo({ top: into * (el.scrollHeight - el.clientHeight), behavior: still ? "auto" : "smooth" });
  }, [into, now?.part, now?.video]);

  const stepper = (key: "speed" | "size", less: string, more: string) => (
    <div role="group" aria-label={t(key)} className="glass flex flex-1 items-center justify-between rounded-full p-1">
      <RoundButton icon="minus" label={less} disabled={off || now[key] <= RANGES[key].min} onClick={send({ do: key, by: -1 })} />
      <span aria-live="polite" className="flex flex-col items-center leading-none">
        <span className="text-[18px] font-semibold">{now?.[key] ?? "–"}</span>
        <span className="mt-1 text-[11px] text-ink2">{t(key)}</span>
      </span>
      <RoundButton icon="plus" label={more} disabled={off || now[key] >= RANGES[key].max} onClick={send({ do: key, by: 1 })} />
    </div>
  );

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t("remote.title", { device })}
      tabIndex={-1}
      className="always-dark snf-fade fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-prompter text-ink outline-none focus-visible:shadow-none"
    >
      {/* The controls keep their place at the bottom, whatever is said above them: they're used without looking.
          The text in the middle gives way. On its side, the phone has the two next to each other. */}
      <div className="mx-auto flex h-full max-w-[520px] flex-col gap-3 px-5 pb-[calc(var(--nav-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+12px)] [@media(max-height:480px)]:h-auto [@media(max-height:480px)]:min-h-full [@media(max-height:480px)]:max-w-[860px]">
        <div className="flex flex-none items-center justify-between gap-3">
          <span className="text-[14px] font-medium text-ink2">{t("remote.title", { device })}</span>
          <RoundButton glass icon="close" label={t("remote.close")} onClick={onClose} />
        </div>

        {state?.open === false && !lost ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
            <p role="status" className="max-w-[30ch] text-[18px] leading-snug text-ink2">
              {t("remote.closed", { device })}
            </p>
            {again && (
              <Button size="touch" disabled={!online} onClick={send({ do: "open", video: again })}>
                {t("remote.reopen")}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-5 [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-8">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
              {/* Another script is a different kind of step (it stops the text): far from the thumb. */}
              <div className="flex flex-none items-center gap-3">
                <RoundButton glass icon="left" label={t("prev")} disabled={off || now.place <= 1} onClick={send({ do: "script", by: -1 })} />
                <div className="flex min-w-0 flex-1 flex-col items-center gap-0.5 text-center">
                  <h2 className="line-clamp-2 text-[18px] font-semibold leading-tight">{video?.title ?? (lost ? "" : t("remote.connecting"))}</h2>
                  {now && now.total > 1 && <span className="text-[13px] text-ink2">{t("place", { n: now.place, total: now.total })}</span>}
                </div>
                <RoundButton glass icon="right" label={t("next")} disabled={off || now.place >= now.total} onClick={send({ do: "script", by: 1 })} />
              </div>
              <div className="flex flex-none flex-col gap-2">
                <span className="min-h-[30px] text-center text-[24px] font-semibold leading-tight">
                  {now && (now.count !== null ? t("remote.counting", { n: now.count }) : t("left", { time: clock(now.left) }))}
                </span>
                <span aria-hidden className="h-1 overflow-hidden rounded-full bg-chip">
                  <span className="block h-full origin-left bg-accent transition-transform duration-1000 ease-linear motion-reduce:transition-none" style={{ transform: `scaleX(${now?.progress ?? 0})` }} />
                </span>
                <p role="status" className={`text-[14px] leading-snug empty:hidden ${problem ? "text-rust-ink" : "text-ink2"}`}>
                  {problem ?? tip}
                </p>
              </div>
              {/* The part being read, to follow along away from the screen. */}
              {part && (
                <div className="flex min-h-0 flex-1 flex-col gap-1.5 [@media(max-height:480px)]:hidden">
                  <ScriptLabel label={part.label} tight />
                  <div ref={read} className="no-scrollbar min-h-0 overflow-y-auto overscroll-contain whitespace-pre-wrap text-[16px] leading-relaxed text-ink2 [overflow-wrap:anywhere]">
                    {part.text.trim()}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-none flex-col gap-4 [@media(max-height:480px)]:w-[52%] [@media(max-height:480px)]:gap-3">
              <div className="flex items-center justify-evenly">
                <RoundButton glass big icon="arrowUp" label={t("remote.back")} disabled={off} onClick={send({ do: "lines", by: -1 })} />
                <button
                  type="button"
                  aria-label={t(now?.running ? "pause" : "play")}
                  disabled={off || !part}
                  onClick={send({ do: now?.running ? "pause" : "play" })}
                  className="grid size-24 cursor-pointer place-items-center rounded-full bg-accent shadow-[var(--shadow-accent)] enabled:active:brightness-90 disabled:cursor-default disabled:opacity-45"
                >
                  <Glyph name={now?.running ? "pause" : "play"} size={40} strokeWidth={2} />
                </button>
                <RoundButton glass big icon="arrowDown" label={t("remote.ahead")} disabled={off} onClick={send({ do: "lines", by: 1 })} />
              </div>
              <div className="flex gap-3">
                {stepper("speed", t("slower"), t("faster"))}
                {stepper("size", t("remote.smaller"), t("remote.bigger"))}
              </div>
              <div className="flex justify-between">
                <button type="button" disabled={off} onClick={send({ do: "start" })} className="flex min-h-11 cursor-pointer items-center gap-2 text-[14px] font-medium text-ink disabled:cursor-default disabled:opacity-45">
                  <Glyph name="toTop" size={16} />
                  {t("toStart")}
                </button>
                <button type="button" disabled={off} onClick={send({ do: "close" })} className="min-h-11 cursor-pointer text-[14px] font-medium text-ink2 disabled:cursor-default disabled:opacity-45">
                  {t("remote.closeThere", { device })}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
