import React, {
  useEffect,
  useRef,
  useState,
  useMemo,
  createContext,
  useContext,
} from "react";
import { useShallow } from "zustand/react/shallow";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  House,
  LibraryBig,
  Heart,
  ListMusic,
  Settings2,
  Settings,
  Search,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Ellipsis,
  Volume2,
  VolumeX,
  SlidersVertical,
  MicVocal,
  ListEnd,
  X,
  Music2,
  FolderPlus,
  FileAudio2,
  HardDrive,
  Check,
  ArrowLeft,
  Trash2,
  ListPlus,
  ListStart,
  Maximize2,
  Minimize2,
  AudioLines,
  Info,
  Clock3,
  RefreshCw,
  Pencil,
  Disc3,
  Palette,
  type LucideIcon,
} from "lucide-react";
import {
  usePlayer,
  setStoreToast,
  type PlayerStore,
} from "./lib/music/player-store";
import { getEngine } from "./lib/music/audio-engine";
import {
  getCoverUrl,
  getLyrics,
  activeLrcIndex,
  type LyricsPayload,
} from "./lib/music/library";
import { type Track, type View, EQ_BANDS, EQ_PRESETS } from "./lib/music/types";
import { formatTime, formatBytes, staticWave } from "./lib/music/format";
import { sampler, included } from "./sampler";
import recordings from "./sessions.json";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/vazirmatn";
import "./styles.css";
import "./media.css";
import "./listening.css";
import { useSleeve } from "./Artwork";
import {
  Skin,
  Studio,
  Modes,
  Visualizer,
  useStudio,
  extraSkins,
} from "./Studio";
import { SquarePen, FileUp, Captions } from "lucide-react";
import { idbGet, idbPut, idbDelete, STORE_MISC } from "./lib/music/idb";
import { parseLrc, plainLyricsLines } from "./lib/music/lrc";

type Modal =
  | "add"
  | "settings"
  | "search"
  | "menu"
  | "eq"
  | "lyrics"
  | "queue"
  | "playlist"
  | "about"
  | "timer"
  | "rename"
  | "new"
  | "themes"
  | "waves"
  | "full"
  | "sources"
  | "info"
  | "sessions";
type Ui = {
  modal?: Modal;
  s: Omit<PlayerStore, "resumePos" | "stats" | "scan">;
  t: Track;
  local: Track[];
  fa: boolean;
  l: (en: string, fa: string) => string;
  show: (m?: Modal, t?: Track) => void;
  go: (v: View) => void;
  play: () => void;
  step: (i: number) => void;
  select: (t: Track, items: Track[]) => void;
  theme: string;
  setTheme: (theme: string) => void;
};
const context = createContext<Ui>(null!);
const ui = () => useContext(context);
const ids = (items: Track[]) => items.map((t) => t.id);
const themes = [
  ["Liquid", "لیکوئید", "#c9afff", "#473368"],
  ["Lagoon", "تالاب", "#6ce5de", "#124657"],
  ["Rose", "رز", "#ffadc6", "#71273d"],
  ["Solar", "خورشیدی", "#ffc07e", "#623621"],
  ["Forest", "جنگل", "#a5efab", "#225137"],
  ["Glacier", "یخچال", "#a4ccff", "#163c83"],
  ["Onyx", "عقیق", "#eeeeee", "#181818"],
  ["Pearl", "مروارید", "#6239ae", "#e1caff"],
  ...extraSkins,
];
function Button({
  icon: Icon,
  label,
  action,
  cls = "",
  size = 21,
  fill = false,
  pressed,
}: {
  icon: LucideIcon;
  label: string;
  action: () => void;
  cls?: string;
  size?: number;
  fill?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      className={"icon " + cls}
      title={label}
      aria-label={label}
      onClick={action}
      aria-pressed={pressed}
    >
      <Icon size={size} fill={fill ? "currentColor" : "none"} />
    </button>
  );
}
function Logo() {
  return (
    <span className="logo" dir="ltr">
      <img src="/favicon.svg" alt="" />
      Luma
    </span>
  );
}
// Keep the fixed controls outside WebKit's momentum-scrolling container.
const bottomNavigation = window.matchMedia(
  "(max-width: 1100px), (pointer: coarse), (hover: none) and (max-height: 540px)",
);
function watchNavigation(update: () => void) {
  bottomNavigation.addEventListener("change", update);
  return () => bottomNavigation.removeEventListener("change", update);
}
function Dock() {
  const { s, go, l, fa } = ui();
  const tabs: [View, LucideIcon, string][] = [
    ["home", House, l("Home", "خانه")],
    ["library", LibraryBig, l("Library", "کتابخانه")],
    ["playlists", ListMusic, l("Playlists", "پلی‌لیست‌ها")],
    ["favorites", Heart, l("Favorites", "محبوب‌ها")],
  ];
  const active = Math.max(
    0,
    tabs.findIndex(([v]) => v === s.view),
  );
  const nav = useRef<HTMLElement>(null);
  const contact = useRef<{
    id: number;
    start: number;
    left: number;
    cell: number;
    pos: number;
    drag: boolean;
    frame: number;
  } | null>(null);
  const slot = (x: number, g: NonNullable<typeof contact.current>) => {
    const physical = (x - g.left) / g.cell - 0.5;
    return Math.max(0, Math.min(3, fa ? 3 - physical : physical));
  };
  function reset() {
    const g = contact.current,
      n = nav.current;
    if (!g) return;
    contact.current = null;
    cancelAnimationFrame(g.frame);
    if (!n) return;
    n.classList.remove("dragging", "held");
    n.style.removeProperty("--finger");
    n.querySelector("[data-over]")?.removeAttribute("data-over");
    if (n.hasPointerCapture(g.id)) n.releasePointerCapture(g.id);
  }
  React.useLayoutEffect(() => {
    window.addEventListener("blur", reset);
    window.addEventListener("orientationchange", reset);
    window.addEventListener("resize", reset);
    return () => {
      reset();
      window.removeEventListener("blur", reset);
      window.removeEventListener("orientationchange", reset);
      window.removeEventListener("resize", reset);
    };
  }, [fa, s.view]);
  return (
    <nav
      ref={nav}
      className="glass dock"
      style={
        { "--slot": (fa ? -1 : 1) * active * 100 + "%" } as React.CSSProperties
      }
      aria-label={l("Main", "بخش‌ها")}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary || contact.current) return;
        const n = e.currentTarget,
          r = n.getBoundingClientRect();
        n.setPointerCapture(e.pointerId);
        contact.current = {
          id: e.pointerId,
          start: e.clientX,
          left: r.left + 6,
          cell: (r.width - 12) / 4,
          pos: active,
          drag: false,
          frame: 0,
        };
        n.classList.add("held");
      }}
      onPointerMove={(e) => {
        const g = contact.current;
        if (!g || g.id !== e.pointerId) return;
        if (!g.drag && Math.abs(e.clientX - g.start) < 4) return;
        g.drag = true;
        g.pos = slot(e.clientX, g);
        if (g.frame) return;
        const n = e.currentTarget;
        g.frame = requestAnimationFrame(() => {
          g.frame = 0;
          if (contact.current !== g) return;
          n.classList.add("dragging");
          n.style.setProperty("--finger", (fa ? -1 : 1) * g.pos * 100 + "%");
          const button = n.children[1 + Math.round(g.pos)];
          if (!button?.hasAttribute("data-over")) {
            n.querySelector("[data-over]")?.removeAttribute("data-over");
            button?.setAttribute("data-over", "");
          }
        });
      }}
      onPointerUp={(e) => {
        const g = contact.current;
        if (!g || g.id !== e.pointerId) return;
        const target = Math.round(slot(g.drag ? e.clientX : g.start, g));
        reset();
        go(tabs[target][0]);
      }}
      onPointerCancel={(e) => {
        if (contact.current?.id === e.pointerId) reset();
      }}
      onLostPointerCapture={(e) => {
        if (contact.current?.id === e.pointerId) reset();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="lens" aria-hidden="true">
        <span />
      </div>
      {tabs.map(([v, I, name], i) => (
        <button
          key={v}
          type="button"
          onClick={(e) => {
            if (e.detail === 0) go(v);
          }}
          aria-current={v === s.view ? "page" : undefined}
          className={active === i ? "chosen" : ""}
        >
          <I
            size={19}
            fill={i === 0 && active === 0 ? "currentColor" : "none"}
          />
          {name}
        </button>
      ))}
    </nav>
  );
}
function Art({ track: t }: { track: Track }) {
  const [img, set] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    set(null);
    if (t.albumKey)
      getCoverUrl(t.albumKey).then((url) => {
        if (mounted) set(url);
      });
    return () => {
      mounted = false;
    };
  }, [t.albumKey]);
  const i = +t.id.slice(-1) - 1;
  if (included(t))
    return (
      <div
        className={"art " + (i < 0 ? "sun" : "sleeve")}
        style={
          i < 0
            ? {}
            : {
                backgroundPosition:
                  (i % 3) * 50 + "% " + Math.floor(i / 3) * 50 + "%",
              }
        }
      />
    );
  return img ? (
    <img alt="" className="art" src={img} />
  ) : (
    <div
      className="art blank"
      style={{ filter: "hue-rotate(" + t.title.charCodeAt(0) * 18 + "deg)" }}
    >
      <Disc3 size="48%" />
    </div>
  );
}
function Favorite({ track }: { track: Track }) {
  const { s, l } = ui(),
    on = s.favorites.includes(track.id);
  return (
    <Button
      icon={Heart}
      action={() => s.toggleFavorite(track.id)}
      fill={on}
      pressed={on}
      label={on ? l("Unfavorite", "حذف از محبوب‌ها") : l("Favorite", "محبوب")}
      cls={on ? "accent" : ""}
    />
  );
}
function useTime() {
  const [time, set] = useState(0);
  useEffect(() => {
    const a = getEngine().el;
    const update = () => set(a.currentTime || 0);
    update();
    a.addEventListener("timeupdate", update);
    return () => a.removeEventListener("timeupdate", update);
  }, []);
  return time;
}
function Wave({ large = false }: { large?: boolean }) {
  const { live } = useStudio();
  const { modal } = ui();
  const reactive =
    usePlayer(
      (s) =>
        s.isPlaying &&
        (large || !modal) &&
        live &&
        s.prefs.appearance.motion !== "reduced",
    ) && document.documentElement.dataset.motion !== "reduced";
  const { s, t, l, play } = ui(),
    time = useTime(),
    engine = getEngine();
  const duration = (s.hasPlaybackSession && engine.duration) || t.duration || 1;
  const [preview, setPreview] = useState<number | null>(null);
  const scrubbing = useRef<number | null>(null);
  const seconds =
    preview ?? (s.hasPlaybackSession ? Math.min(duration, time) : 0);
  const progress = (seconds / duration) * 100;
  const cancel = () => {
    scrubbing.current = null;
    setPreview(null);
  };
  useEffect(() => {
    cancel();
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [t.id]);
  const bars = useMemo(
    () =>
      included(t) ? recordings[+t.id.slice(-1)].wave : staticWave(t.id, 112),
    [t.id],
  );
  const max = Math.max(...bars);
  function seek(n: number) {
    if (!s.hasPlaybackSession) {
      const el = engine.el;
      const target = t.id;
      el.addEventListener(
        "playing",
        () => {
          const st = usePlayer.getState();
          if (st.queue[st.currentIndex] === target) st.seek(n);
        },
        { once: true },
      );
      play();
    } else s.seek(n);
  }
  return (
    <div dir="ltr" className="scrubber">
      <div className={"wave " + (large ? "grand" : "")}>
        {reactive ? (
          <Visualizer large={large} progress={seconds / duration} />
        ) : (
          bars.map((v, i) => (
            <i
              key={i}
              style={{
                height: Math.max(7, (v / max) ** 1.55 * 96) + "%",
                opacity: i / bars.length <= seconds / duration ? 1 : 0.6,
              }}
            />
          ))
        )}
        <div className="position" aria-hidden="true">
          <div style={{ width: progress + "%" }} />
        </div>
        {preview !== null && (
          <span
            className="timeBubble"
            aria-hidden="true"
            style={{ left: "clamp(32px, " + progress + "%, 100% - 32px)" }}
          >
            {formatTime(seconds)}
          </span>
        )}
        <input
          aria-label={l("Seek", "زمان پخش")}
          type="range"
          min="0"
          max={duration}
          step=".1"
          value={seconds}
          aria-valuetext={formatTime(seconds) + " / " + formatTime(duration)}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            scrubbing.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            setPreview(seconds);
          }}
          onPointerUp={(e) => {
            if (scrubbing.current !== e.pointerId) return;
            const target = e.currentTarget.valueAsNumber;
            cancel();
            seek(target);
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
          onChange={(e) =>
            scrubbing.current !== null
              ? setPreview(e.target.valueAsNumber)
              : seek(e.target.valueAsNumber)
          }
        />
      </div>
      <div className="line">
        <small>{formatTime(seconds)}</small>
        <small>{formatTime(duration)}</small>
      </div>
    </div>
  );
}
function Transport({ mini = false }: { mini?: boolean }) {
  const { s, play, step, l } = ui();
  return (
    <div className={"transport " + (mini ? "small" : "")} dir="ltr">
      {!mini && (
        <Button
          icon={Shuffle}
          label={l("Shuffle", "تصادفی")}
          action={s.toggleShuffle}
          pressed={s.shuffle}
        />
      )}
      <Button
        icon={SkipBack}
        label={l("Previous", "قبلی")}
        action={() => step(-1)}
        fill
        size={mini ? 19 : 26}
      />
      <Button
        icon={s.isPlaying ? Pause : Play}
        label={s.isPlaying ? l("Pause", "مکث") : l("Play", "پخش")}
        action={play}
        fill
        cls="play"
        size={mini ? 20 : 30}
      />
      <Button
        icon={SkipForward}
        label={l("Next", "بعدی")}
        action={() => step(1)}
        fill
        size={mini ? 19 : 26}
      />
      {!mini && (
        <Button
          icon={s.repeat === "one" ? Repeat1 : Repeat}
          label={l("Repeat", "تکرار") + " · " + s.repeat}
          action={s.cycleRepeat}
          pressed={s.repeat !== "off"}
        />
      )}
    </div>
  );
}
// A backward swipe always selects the preceding track, even after 3s.
function useSwipeTrack() {
  const { s, step } = ui();
  return (direction: number) => {
    if (direction < 0 && s.queue.length && s.currentIndex >= 0) {
      getEngine().ensureContext();
      s.jumpTo((s.currentIndex + s.queue.length - 1) % s.queue.length);
    } else step(direction);
  };
}
function Hero({ full = false }: { full?: boolean }) {
  const { s, t, show, l, modal } = ui();
  const swipeTrack = useSwipeTrack();
  const sleeve = useSleeve(t.id, swipeTrack);
  return (
    <section className="hero">
      <button
        className="record"
        {...sleeve.handlers}
        aria-description={l(
          "Swipe left or right to change tracks",
          "برای تغییر آهنگ کاور را به چپ یا راست بکش",
        )}
        aria-label={
          full ? l("Minimize", "کوچک کردن") : l("Full screen", "تمام‌صفحه")
        }
        onClick={() => show(full ? undefined : "full")}
      >
        <div className="sleeveLight" aria-hidden="true">
          <Art track={t} />
        </div>
        <div className={"disc " + (s.isPlaying && !modal ? "spinning" : "")}>
          <div>
            <Art track={t} />
          </div>
        </div>
        <div className="cover" key={t.id} ref={sleeve.ref}>
          <Art track={t} />
          <span>
            <Maximize2 />
          </span>
        </div>
      </button>
      <div className="player">
        <div className="line titleline">
          <span className="over">
            <span
              className={
                "equalMark" + (s.isPlaying && !modal ? " sounding" : "")
              }
              aria-hidden="true"
            >
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            {l("Now playing", "در حال پخش")}
          </span>
          <div className="flex">
            <Favorite track={t} />
            <Button
              icon={Ellipsis}
              label={l("Track options", "گزینه‌های آهنگ")}
              action={() => show("menu", t)}
            />
          </div>
        </div>
        <h1
          className={t.title.length > 15 ? "long" : ""}
          dir="auto"
          title={t.title}
        >
          {t.title}
        </h1>
        <div className="sub ellipsis">
          <bdi>{t.artist}</bdi>
          <span>•</span>
          <bdi>{t.album}</bdi>
        </div>
        <Wave />
        <Transport />
        <div className="line utilities">
          <div className="flex" dir="ltr">
            <Button
              icon={s.muted || !s.volume ? VolumeX : Volume2}
              label={l("Mute", "بی‌صدا")}
              action={s.toggleMute}
              size={19}
            />
            <input
              aria-label={l("Volume", "بلندی صدا")}
              type="range"
              min="0"
              max="1"
              step=".01"
              value={s.muted ? 0 : s.volume}
              onChange={(e) => s.setVolume(+e.target.value)}
            />
          </div>
          <div className="flex tools">
            <Button
              icon={AudioLines}
              label={l("Wave style", "حالت موج")}
              action={() => show("waves")}
            />
            <Button
              icon={MicVocal}
              label={l("Lyrics", "متن آهنگ")}
              action={() => show("lyrics")}
            />
            <Button
              icon={SlidersVertical}
              label={l("Equalizer", "اکولایزر")}
              action={() => show("eq")}
            />
            <Button
              icon={ListMusic}
              label={l("Queue", "صف پخش")}
              action={() => show("queue")}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
function Shelf({ items, title }: { items: Track[]; title: string }) {
  const { select, t, s, l, fa, play } = ui(),
    row = useRef<HTMLDivElement>(null);
  function slide(dir: number) {
    const el = row.current!;
    el.scrollBy({
      left: (fa ? -1 : 1) * dir * el.clientWidth * 0.8,
      behavior:
        document.documentElement.dataset.motion === "reduced"
          ? "instant"
          : "smooth",
    });
  }
  return (
    <section className="shelf">
      <div className="line">
        <h2>{title}</h2>
        <div className="flex">
          <Button
            icon={fa ? ChevronRight : ChevronLeft}
            cls="glass"
            size={18}
            label={l("Scroll back", "قبلی")}
            action={() => slide(-1)}
          />
          <Button
            icon={fa ? ChevronLeft : ChevronRight}
            cls="glass"
            size={18}
            label={l("Scroll forward", "بعدی")}
            action={() => slide(1)}
          />
        </div>
      </div>
      <div className="rail" ref={row}>
        {items.map((a) => (
          <button
            key={a.id}
            onClick={() => (a.id === t.id ? play() : select(a, items))}
            className="tile"
          >
            <div className="square">
              <Art track={a} />
              <span className="hoverPlay">
                {a.id === t.id && s.isPlaying ? (
                  <Pause fill="currentColor" />
                ) : (
                  <Play fill="currentColor" />
                )}
              </span>
            </div>
            <b className="ellipsis" dir="auto">
              {a.title}
            </b>
            <small className="ellipsis">
              {included(a) ? a.album : a.artist}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}
function List({ items, queue = false }: { items: Track[]; queue?: boolean }) {
  const { s, t, l, show, select, play } = ui();
  const [count, more] = useState(80);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) more((n) => n + 80);
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [count, items.length]);
  if (!items.length)
    return (
      <p className="muted">
        {l("No tracks here yet.", "هنوز آهنگی اینجا نیست.")}
      </p>
    );
  return (
    <>
      {items.slice(0, count).map((a, i) => {
        const active = queue ? s.currentIndex === i : t.id === a.id;
        return (
          <div className={"track " + (active ? "active" : "")} key={a.id + i}>
            <button
              onClick={() =>
                active ? play() : queue ? s.jumpTo(i) : select(a, items)
              }
              className="trackmain"
            >
              <Art track={a} />
              <div>
                <b className="ellipsis" dir="auto">
                  {a.title}
                </b>
                <small className="ellipsis">
                  {a.missing ? l("File missing", "فایل پیدا نشد") : a.artist}
                </small>
              </div>
              {active && s.isPlaying ? (
                <AudioLines />
              ) : (
                <small>{formatTime(a.duration)}</small>
              )}
            </button>
            {queue ? (
              <>
                <Button
                  icon={ChevronUp}
                  label={l("Move up", "بالاتر")}
                  action={() => s.reorderQueue(i, i - 1)}
                />
                <Button
                  icon={ChevronDown}
                  label={l("Move down", "پایین‌تر")}
                  action={() => s.reorderQueue(i, i + 1)}
                />
                {!active && (
                  <Button
                    icon={X}
                    label={l("Remove", "حذف")}
                    action={() => s.removeFromQueue(i)}
                  />
                )}
              </>
            ) : (
              <>
                <Favorite track={a} />
                <Button
                  icon={Ellipsis}
                  label={l("Options", "گزینه‌ها")}
                  action={() => show("menu", a)}
                />
              </>
            )}
          </div>
        );
      })}
      {items.length > count && <div ref={end} style={{ height: 1 }} />}
    </>
  );
}
function Option({
  icon: I,
  text,
  action,
  sub,
}: {
  icon: LucideIcon;
  text: string;
  action: () => void;
  sub?: string;
}) {
  return (
    <button className="option" onClick={action}>
      <I />
      <div>
        <b>{text}</b>
        {sub && <small>{sub}</small>}
      </div>
      <ChevronRight size={17} />
    </button>
  );
}
function Collection() {
  const { s, local, show, l, go } = ui();
  const pl = s.playlists.find((p) => p.id === s.openPlaylistId);
  const list = s.view === "playlists",
    lib = s.view === "library",
    tab = s.libraryTab;
  const [group, pick] = useState("");
  const groups = new Map<string, Track[]>();
  if (lib && tab !== "songs")
    for (const a of local) {
      const k = tab === "albums" ? a.album : a.artist;
      const tracks = groups.get(k) ?? [];
      tracks.push(a);
      groups.set(k, tracks);
    }
  const items = lib
    ? (groups.get(group) ?? local)
    : fromIds(s, pl && list ? pl.trackIds : s.favorites);
  const [query, filter] = useState("");
  useEffect(() => filter(""), [group, pl?.id]);
  const filtered = query ? match(items, query) : items;
  const title = lib
    ? group || l("Library", "کتابخانه")
    : list
      ? pl?.name || l("Playlists", "پلی‌لیست‌ها")
      : l("Favorites", "محبوب‌ها");
  return (
    <section className="collection">
      <div className="line">
        <h2 className="flex">
          {(group || (pl && list)) && (
            <Button
              label={l("Back", "بازگشت")}
              icon={ArrowLeft}
              action={() => {
                s.openPlaylist(null);
                pick("");
              }}
            />
          )}
          <span className="ellipsis">{title}</span>
        </h2>
        {list ? (
          pl ? (
            <div className="flex">
              <Button
                icon={Pencil}
                label={l("Rename", "تغییر نام")}
                action={() => show("rename")}
              />
              <Button
                icon={Trash2}
                label={l("Delete", "حذف")}
                action={() => {
                  if (confirm(l("Delete playlist?", "پلی‌لیست حذف شود؟")))
                    s.deletePlaylist(pl.id);
                }}
              />
            </div>
          ) : (
            <button className="cta" onClick={() => show("new")}>
              <Plus />
              {l("New playlist", "ساخت پلی‌لیست")}
            </button>
          )
        ) : lib ? (
          <Button
            icon={Settings2}
            label={l("Sources", "منابع")}
            action={() => show("sources")}
          />
        ) : null}
      </div>
      {list && !pl ? (
        <>
          {!s.playlists.length && (
            <p>
              {l(
                "Create a playlist, then add tracks from their ••• menu.",
                "پلی‌لیست بسازید و از منوی ••• هر آهنگ، آن را اضافه کنید.",
              )}
            </p>
          )}
          {s.playlists.map((p) => (
            <Option
              key={p.id}
              icon={ListMusic}
              text={p.name}
              sub={String(p.trackIds.length) + " " + l("tracks", "آهنگ")}
              action={() => s.openPlaylist(p.id)}
            />
          ))}
        </>
      ) : (
        <>
          {lib && (
            <div className="flex tabs">
              {(["songs", "albums", "artists"] as const).map((a, i) => (
                <button
                  key={a}
                  aria-pressed={tab === a}
                  className={tab === a ? "cta" : "glass"}
                  onClick={() => {
                    s.setLibraryTab(a);
                    pick("");
                    filter("");
                  }}
                >
                  {
                    [
                      l("Songs", "آهنگ‌ها"),
                      l("Albums", "آلبوم‌ها"),
                      l("Artists", "هنرمندان"),
                    ][i]
                  }
                </button>
              ))}
            </div>
          )}
          {lib && !local.length ? (
            <div className="emptyCollection">
              <div className="sleeveStack" aria-hidden="true" dir="ltr">
                {[1, 4, 0].map((i) => (
                  <Art key={i} track={sampler[i]} />
                ))}
              </div>
              <h3>{l("Start your library", "کتابخانه‌ات را بساز")}</h3>
              <p>
                {l(
                  "Choose songs or a folder. Your music stays on this device.",
                  "آهنگ یا پوشه را انتخاب کن. موسیقی‌ات روی همین دستگاه می‌ماند.",
                )}
              </p>
              <button className="cta" onClick={() => show("add")}>
                <FolderPlus size={19} />
                {l("Choose music", "انتخاب موسیقی")}
              </button>
            </div>
          ) : lib && tab !== "songs" && !group ? (
            Array.from(groups).map(([name, arr]) => (
              <Option
                key={name}
                icon={Disc3}
                text={name}
                sub={String(arr.length)}
                action={() => pick(name)}
              />
            ))
          ) : (
            <>
              {items.length > 0 && (
                <div className="flex find">
                  <input
                    className="field"
                    placeholder={l("Filter tracks", "جستجوی آهنگ")}
                    value={query}
                    onChange={(e) => filter(e.target.value)}
                  />
                  <Button
                    label={l("Play all", "پخش همه")}
                    cls="cta"
                    icon={Play}
                    action={() => {
                      if (filtered.length) s.playContext(ids(filtered));
                    }}
                  />
                </div>
              )}
              {items.length === 0 && !lib ? (
                <div className="emptyCollection">
                  {list ? <ListMusic size={44} /> : <Heart size={43} />}
                  <h3>
                    {list
                      ? l("Add the first track", "اولین آهنگ را اضافه کن")
                      : l("Save your favorites", "آهنگ‌های محبوبت را ذخیره کن")}
                  </h3>
                  <p>
                    {list
                      ? l(
                          "Use the track menu to add a song to this playlist.",
                          "از منوی کنار آهنگ، آن را به این پلی‌لیست اضافه کن.",
                        )
                      : l(
                          "Tap the heart beside a song to find it here.",
                          "قلب کنار آهنگ را بزن تا اینجا پیدایش کنی.",
                        )}
                  </p>
                  <button className="cta" onClick={() => go("home")}>
                    <House size={18} />
                    {l("Go to player", "رفتن به پخش‌کننده")}
                  </button>
                </div>
              ) : query && !filtered.length ? (
                <p role="status">
                  {l(
                    "No songs match your search.",
                    "آهنگی با این نام پیدا نشد.",
                  )}
                </p>
              ) : (
                <List items={filtered} />
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
function match(items: Track[], q: string) {
  return items.filter((a) =>
    [a.title, a.album, a.artist]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
}
function fromIds(s: Pick<PlayerStore, "tracks">, keys: string[]) {
  const map = new Map(s.tracks.map((a) => [a.id, a]));
  return keys.map((k) => map.get(k)).filter((a): a is Track => !!a);
}
function Lyrics() {
  const { t, s, l, play } = ui();
  const [data, setData] = useState<LyricsPayload | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const [issue, warn] = useState("");
  const [offset, setOffset] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const time = useTime();
  const key = "words:" + t.id;
  useEffect(() => {
    let ok = true;
    Promise.all([
      idbGet<string>(STORE_MISC, key).catch(() => null),
      getLyrics(t),
      idbGet<number>(STORE_MISC, key + ":offset").catch(() => 0),
    ]).then(([text, payload, ms]) => {
      if (ok) {
        setData(payload);
        setCustom(text ?? null);
        setOffset(ms || 0);
      }
    });
    return () => {
      ok = false;
    };
  }, [t.id]);
  const lyrics = useMemo(() => {
    if (!custom) return data;
    const lines = parseLrc(custom);
    return lines.length
      ? { synced: true, lines }
      : {
          synced: false,
          lines: plainLyricsLines(custom).map((text) => ({ text, time: -1 })),
        };
  }, [custom, data]);
  const idx = lyrics?.synced
    ? activeLrcIndex(
        lyrics.lines,
        (s.hasPlaybackSession ? time : 0) + offset / 1000,
      )
    : -1;
  useEffect(() => {
    const a = active.current,
      p = pane.current;
    if (p && a)
      p.scrollTo({
        top: a.offsetTop - (p.clientHeight - a.clientHeight) / 2,
        behavior:
          document.documentElement.dataset.motion === "reduced"
            ? "auto"
            : "smooth",
      });
  }, [idx, edit]);
  async function save(text: string) {
    try {
      if (text.length > 512000) throw Error();
      if (text.trim()) await idbPut(STORE_MISC, key, text);
      else await idbDelete(STORE_MISC, key);
      setCustom(text.trim() ? text : null);
      setEdit(false);
      warn("");
    } catch {
      warn(
        l(
          "Could not save. Check free space and keep lyrics under 500 KB.",
          "ذخیره نشد. فضای آزاد و حجم متن زیر ۵۰۰ کیلوبایت را بررسی کنید.",
        ),
      );
    }
  }
  const move = (ms: number) => {
    const v = Math.max(-30000, Math.min(30000, ms));
    setOffset(v);
    void idbPut(STORE_MISC, key + ":offset", v).catch(() =>
      warn(l("Offset not saved", "زمان ذخیره نشد")),
    );
  };
  function seek(n: number) {
    const pos = Math.max(0, n - offset / 1000);
    if (!s.hasPlaybackSession) {
      getEngine().el.addEventListener(
        "playing",
        () => {
          const q = usePlayer.getState();
          if (q.queue[q.currentIndex] === t.id) q.seek(pos);
        },
        { once: true },
      );
      play();
    } else s.seek(pos);
  }
  const editText = () => {
    setDraft(
      custom ??
        lyrics?.lines
          .map((x) =>
            x.time < 0
              ? x.text
              : "[" +
                formatTime(x.time) +
                "." +
                String(Math.round((x.time % 1) * 100)).padStart(2, "0") +
                "]" +
                x.text,
          )
          .join("\n") ??
        "",
    );
    setEdit(true);
  };
  return (
    <div className="lyricBox">
      {!edit ? (
        <>
          <div className="lyrics" ref={pane}>
            {lyrics ? (
              lyrics.lines.map((a, n) => (
                <button
                  type="button"
                  key={n}
                  dir="auto"
                  ref={idx === n ? active : null}
                  className={idx === n ? "accent" : ""}
                  disabled={!lyrics.synced}
                  onClick={() => seek(a.time)}
                >
                  {a.text || "♪"}
                </button>
              ))
            ) : (
              <div className="noText">
                <Captions size={40} />
                <strong>
                  {included(t)
                    ? l("Instrumental", "بی‌کلام")
                    : l("Add lyrics", "افزودن متن آهنگ")}
                </strong>
                <p>
                  {l(
                    "Open an LRC or TXT file, or paste your own lyrics.",
                    "فایل LRC یا TXT باز کن یا متن آهنگ را بنویس.",
                  )}
                </p>
              </div>
            )}
          </div>
          {lyrics?.synced && (
            <div className="flex sync" dir="ltr">
              <button onClick={() => move(offset - 250)}>−0.25s</button>
              <button onClick={() => move(0)}>
                {l("Sync", "همگامی")} {(offset / 1000).toFixed(2)}s
              </button>
              <button onClick={() => move(offset + 250)}>+0.25s</button>
            </div>
          )}
          <div className="flex wordsTools">
            <button onClick={() => file.current?.click()}>
              <FileUp size={17} />
              {l("Open lyrics", "باز کردن متن")}
            </button>
            <button onClick={editText}>
              <SquarePen size={17} />
              {l("Edit", "ویرایش")}
            </button>
            {custom && (
              <button
                aria-label={l("Remove saved lyrics", "حذف متن ذخیره‌شده")}
                onClick={() => {
                  if (
                    confirm(l("Remove saved lyrics?", "متن ذخیره‌شده حذف شود؟"))
                  )
                    save("");
                }}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
          <input
            hidden
            ref={file}
            type="file"
            accept=".lrc,.txt,text/plain"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                if (f.size > 512000) throw Error();
                const v = await f.text();
                if (!v.trim()) throw Error();
                await save(v);
              } catch {
                warn(
                  l(
                    "Choose a readable text file under 500 KB.",
                    "فایل متنی خوانا و زیر ۵۰۰ کیلوبایت انتخاب کنید.",
                  ),
                );
              }
            }}
          />
        </>
      ) : (
        <>
          <textarea
            ref={editor}
            className="field words"
            aria-label={l("Lyrics text", "متن آهنگ")}
            maxLength={512000}
            dir="auto"
            placeholder={l(
              "Lyrics or [00:01.00] synced lines",
              "متن ساده یا سطرهای زمان‌دار [00:01.00]",
            )}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex wordsTools">
            <button
              type="button"
              onClick={() => {
                const field = editor.current;
                if (!field) return;
                const ms = Math.round(
                  (s.hasPlaybackSession ? getEngine().currentTime : 0) * 100,
                );
                const tag =
                  "[" +
                  String(Math.floor(ms / 6000)).padStart(2, "0") +
                  ":" +
                  String(Math.floor(ms / 100) % 60).padStart(2, "0") +
                  "." +
                  String(ms % 100).padStart(2, "0") +
                  "]";
                const start =
                  draft.slice(0, field.selectionStart).lastIndexOf("\n") + 1;
                const rest = draft
                  .slice(start)
                  .replace(/^\[\d+:\d+(?:[.:]\d+)?\]/, "");
                const next = rest.indexOf("\n");
                setDraft(draft.slice(0, start) + tag + rest);
                const cursor =
                  start + tag.length + (next < 0 ? rest.length : next + 1);
                requestAnimationFrame(() =>
                  field.setSelectionRange(cursor, cursor),
                );
              }}
            >
              {l("Stamp line", "زمان سطر")}
            </button>
            <button onClick={() => setEdit(false)}>
              {l("Cancel", "انصراف")}
            </button>
            <button className="cta" onClick={() => save(draft)}>
              {l("Save lyrics", "ذخیرهٔ متن")}
            </button>
          </div>
        </>
      )}
      {issue && <small role="alert">{issue}</small>}
    </div>
  );
}
function Immersive() {
  const { s, t, l, show } = ui();
  const [words, toggle] = useState(false);
  const [wave, pick] = useState(false);
  const swipeTrack = useSwipeTrack();
  const sleeve = useSleeve(t.id, swipeTrack, !words);
  return (
    <section className={"immersive " + (s.isPlaying ? "activeMusic" : "")}>
      <div className="backArt" key={t.id}>
        <Art track={t} />
      </div>
      <div className="line topStage">
        <Logo />
        <span className="over">
          <AudioLines size={17} />
          {l("Now playing", "در حال پخش")}
        </span>
        <Button
          icon={ChevronDown}
          label={l("Close", "بستن")}
          cls="glass"
          action={() => show()}
        />
      </div>
      <div className="stageGrid">
        <div className="showpiece" key={t.id + (words ? "words" : "art")}>
          {words ? (
            <Lyrics key={t.id} />
          ) : (
            <>
              <div className="orbitGlow" />
              <div className="portrait" {...sleeve.handlers}>
                <div className="portraitImage" ref={sleeve.ref}>
                  <Art track={t} />
                </div>
              </div>
            </>
          )}
        </div>
        <div className="console">
          <div className="line">
            <small className="over ellipsis">{t.album}</small>
            <Favorite track={t} />
          </div>
          <h1 className={t.title.length > 15 ? "long" : ""} dir="auto">
            {t.title}
          </h1>
          <div className="sub ellipsis" dir="auto">
            {t.artist}
          </div>
          <Wave large />
          <Transport />
          <div className="line stageTools">
            <button
              aria-pressed={words}
              onClick={() => {
                pick(false);
                toggle(!words);
              }}
            >
              <MicVocal size={18} />
              {words ? l("Artwork", "کاور") : l("Lyrics", "متن آهنگ")}
            </button>
            <button aria-pressed={wave} onClick={() => pick(!wave)}>
              <AudioLines size={18} />
              {l("Waves", "موج‌ها")}
            </button>
            <Button
              icon={SlidersVertical}
              label={l("Equalizer", "اکولایزر")}
              action={() => show("eq")}
            />
            <Button
              icon={ListMusic}
              label={l("Queue", "صف پخش")}
              action={() => show("queue")}
            />
          </div>
          {wave && <Modes l={l} />}
        </div>
      </div>
    </section>
  );
}

function Toggle({
  label,
  on,
  action,
}: {
  label: string;
  on: boolean;
  action: () => void;
}) {
  return (
    <label className="line toggle">
      {label}
      <input type="checkbox" checked={on} onChange={action} />
    </label>
  );
}
function Advanced() {
  const { s, l } = ui(),
    p = s.prefs;
  return (
    <details className="advanced">
      <summary>
        {l("Playback & library options", "گزینه‌های پخش و کتابخانه")}
      </summary>
      {(["rememberPlayback", "restoreLastView"] as const).map((k, i) => (
        <Toggle
          key={k}
          label={
            [
              l("Keep queue on restart", "حفظ صف پخش"),
              l("Remember last screen", "حفظ آخرین صفحه"),
            ][i]
          }
          on={p.general[k]}
          action={() => s.setPrefs({ general: { [k]: !p.general[k] } })}
        />
      ))}
      {(
        [
          "scanOnStartup",
          "scanOnFocus",
          "scanPeriodic",
          "detectRemoved",
          "updateMetadata",
        ] as const
      ).map((k, i) => (
        <Toggle
          key={k}
          label={
            [
              l("Scan on start", "اسکن هنگام شروع"),
              l("Scan on return", "اسکن هنگام بازگشت"),
              l("Scan every 3 minutes", "اسکن هر ۳ دقیقه"),
              l("Detect missing files", "تشخیص فایل‌های حذف‌شده"),
              l("Update tags on rescan", "به‌روزرسانی برچسب‌ها"),
            ][i]
          }
          on={p.library[k]}
          action={() => s.setPrefs({ library: { [k]: !p.library[k] } })}
        />
      ))}
      <Toggle
        label={l("Keyboard shortcuts", "میانبرهای صفحه‌کلید")}
        on={p.advanced.shortcutsEnabled}
        action={() =>
          s.setPrefs({
            advanced: { shortcutsEnabled: !p.advanced.shortcutsEnabled },
          })
        }
      />
      <Toggle
        label={l("Show notifications", "نمایش اعلان‌ها")}
        on={p.notifications.toasts}
        action={() =>
          s.setPrefs({ notifications: { toasts: !p.notifications.toasts } })
        }
      />
      <label className="line toggle">
        {l("Fade duration", "زمان محو صدا")}
        <input
          type="range"
          min="150"
          max="1500"
          step="50"
          value={p.playback.fadeMs}
          onChange={(e) =>
            s.setPrefs({ playback: { fadeMs: +e.target.value } })
          }
        />
        {p.playback.fadeMs} ms
      </label>
      <Option
        icon={RefreshCw}
        text={l("Repair library index", "بازسازی فهرست کتابخانه")}
        action={s.repairLibrary}
      />
      <Option
        icon={Trash2}
        text={l("Clear queue and listening history", "پاک کردن صف و سابقهٔ پخش")}
        action={() => {
          if (
            confirm(
              l("Clear play history and queue?", "سابقه و صف پخش پاک شوند؟"),
            )
          )
            s.resetPlayerState();
        }}
      />
    </details>
  );
}
function Panel({ mode, a }: { mode: Modal; a: Track }) {
  const { s, t, show, l, fa, theme, setTheme, local, play } = ui(),
    [query, set] = useState("");
  const d = useRef<HTMLDialogElement>(null),
    files = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null);
  const pl = s.playlists.find((p) => p.id === s.openPlaylistId),
    p = s.prefs;
  const close = () => show();
  const titles: Record<Modal, string> = {
    add: l("Add music", "افزودن موسیقی"),
    search: l("Search", "جستجو"),
    menu: a.title,
    eq: l("Equalizer", "اکولایزر"),
    lyrics: l("Lyrics", "متن آهنگ"),
    playlist: l("Add to playlist", "افزودن به پلی‌لیست"),
    new: l("New playlist", "ساخت پلی‌لیست"),
    rename: l("Rename", "تغییر نام"),
    settings: l("Settings", "تنظیمات"),
    queue: l("Play queue", "صف پخش"),
    about: l("About Luma", "درباره لوما"),
    waves: l("Audio visualizer", "نمایش موج صدا"),
    themes: l("Themes", "پوسته‌ها"),
    sources: l("Music sources", "منابع موسیقی"),
    timer: l("Sleep timer", "زمان‌سنج خواب"),
    full: "Luma",
    info: l("Track info", "اطلاعات آهنگ"),
    sessions: "Luma Sessions",
  };
  useEffect(() => {
    const el = d.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>(".field")?.focus();
    return () => el.close();
  }, []);
  const finish = (fn: () => unknown) => () => {
    fn();
    close();
  };
  const [picking, setPicking] = useState(false);
  const [pickerError, setPickerError] = useState(false);
  async function importTree() {
    if (picking || usePlayer.getState().scan) return;
    if (!window.LumaFolders) {
      folder.current?.click();
      return;
    }
    setPicking(true);
    setPickerError(false);
    try {
      const entries = await chooseTree();
      if (entries) {
        close();
        await s.importEntries(entries);
      }
    } catch {
      setPickerError(true);
    } finally {
      window.LumaFolders.release();
      setPicking(false);
    }
  }
  function read(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) {
      void s.addFiles(Array.from(e.target.files));
      close();
    }
  }
  const content = () => {
    switch (mode) {
      case "full":
        return <Immersive />;
      case "search":
        return (
          <>
            <input
              className="field"
              placeholder={l(
                "Songs, artists or albums",
                "آهنگ، هنرمند یا آلبوم",
              )}
              value={query}
              onChange={(e) => set(e.target.value)}
            />
            <List items={match(local.length ? local : sampler, query)} />
          </>
        );
      case "sessions":
        return (
          <>
            <p>
              {l(
                "Ten instrumentals included with Luma, stored separately from your library.",
                "ده قطعهٔ بی‌کلام همراه لوما، جدا از کتابخانهٔ شما.",
              )}
            </p>
            <List items={sampler} />
          </>
        );
      case "add":
        return (
          <>
            <p>
              {l(
                "Only the files you choose are read. Your music stays on this device.",
                "فقط فایل‌های انتخابی شما خوانده می‌شوند. موسیقی روی همین دستگاه می‌ماند.",
              )}
            </p>
            <input
              hidden
              ref={files}
              type="file"
              accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg,.opus,.aac,.lrc,.jpg,.png"
              multiple
              onChange={read}
            />
            <input
              hidden
              ref={(node) => {
                folder.current = node;
                if (node) node.webkitdirectory = true;
              }}
              type="file"
              multiple
              onChange={read}
            />
            <Option
              icon={FileAudio2}
              text={l("Choose files", "انتخاب فایل‌ها")}
              sub={l(
                "Save local copies for offline listening",
                "ذخیرهٔ نسخهٔ محلی برای پخش آفلاین",
              )}
              action={() => {
                if (!picking) files.current?.click();
              }}
            />
            {!window.LumaFolders && "showDirectoryPicker" in window && (
              <Option
                icon={FolderPlus}
                text={l("Link a folder", "اتصال پوشه")}
                sub={l(
                  "Read directly from disk and scan for changes",
                  "خواندن مستقیم از دیسک و بررسی تغییرات",
                )}
                action={finish(s.addFsaFolder)}
              />
            )}
            {window.LumaFolders ||
            "webkitdirectory" in document.createElement("input") ? (
              <Option
                icon={HardDrive}
                text={
                  picking
                    ? l("Reading folder…", "در حال خواندن پوشه…")
                    : l("Import a folder", "وارد کردن پوشه")
                }
                sub={l(
                  "Copy songs, lyrics and covers, including subfolders",
                  "آهنگ‌ها، متن و کاور از پوشه و زیرپوشه‌ها کپی می‌شوند",
                )}
                action={importTree}
              />
            ) : (
              <p>
                {l(
                  "This browser only supports file selection. Use Choose files and select multiple songs.",
                  "این مرورگر انتخاب پوشه ندارد. از «انتخاب فایل‌ها» چند آهنگ را با هم انتخاب کن.",
                )}
              </p>
            )}
            {pickerError && (
              <p role="alert">
                {l(
                  "Folder unavailable. Try a local folder or choose files.",
                  "پوشه در دسترس نیست. پوشه‌ای روی دستگاه یا چند فایل را انتخاب کن.",
                )}
              </p>
            )}
            <small>MP3 · M4A · FLAC · OGG · WAV · AAC · LRC</small>
          </>
        );
      case "menu":
        return (
          <>
            <Option
              icon={Info}
              text={titles.info}
              sub={a.artist + " · " + a.album}
              action={() => show("info", a)}
            />
            <Option
              icon={ListStart}
              text={l("Play next", "پخش بعدی")}
              action={finish(() => {
                if (!s.queue.length)
                  usePlayer.setState({ queue: [t.id], currentIndex: 0 });
                s.enqueueNext(a.id);
              })}
            />
            <Option
              icon={ListEnd}
              text={l("Add to queue", "افزودن به صف")}
              action={finish(() => {
                if (!s.queue.length)
                  usePlayer.setState({ queue: [t.id], currentIndex: 0 });
                s.enqueue([a.id]);
              })}
            />
            <Option
              icon={ListPlus}
              text={titles.playlist}
              action={() => show("playlist", a)}
            />
            {pl?.trackIds.includes(a.id) && (
              <Option
                icon={Trash2}
                text={l("Remove from playlist", "حذف از پلی‌لیست")}
                action={finish(() => s.removeFromPlaylist(pl.id, a.id))}
              />
            )}
            <Option
              icon={Clock3}
              text={titles.timer}
              action={() => show("timer")}
            />
            {!included(a) && (
              <Option
                icon={Trash2}
                text={l("Remove from library", "حذف از کتابخانه")}
                action={finish(() => {
                  if (
                    confirm(
                      l(
                        "Remove from Luma? The original file is untouched.",
                        "از لوما حذف شود؟ فایل اصلی حفظ می‌شود.",
                      ),
                    )
                  )
                    s.removeTrack(a.id);
                })}
              />
            )}
          </>
        );
      case "info":
        return (
          <>
            <div className="tile detail">
              <Art track={a} />
            </div>
            <h2>{a.title}</h2>
            <p>
              {a.artist} · {a.album}
            </p>
            <p>
              {formatTime(a.duration)} · {formatBytes(a.size)} · {a.mime}
            </p>
            <small dir="auto">{a.path}</small>
          </>
        );
      case "playlist":
      case "new":
      case "rename":
        return (
          <>
            <form
              className="flex"
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (!name) return;
                if (mode === "rename" && pl) s.renamePlaylist(pl.id, name);
                else s.createPlaylist(name, mode === "playlist" ? [a.id] : []);
                close();
              }}
            >
              <input
                name="name"
                className="field"
                maxLength={70}
                defaultValue={mode === "rename" ? pl?.name : ""}
                required
                placeholder={titles.new}
              />
              <button className="cta">{l("Save", "ذخیره")}</button>
            </form>
            {mode === "playlist" &&
              s.playlists.map((x) => (
                <Option
                  key={x.id}
                  icon={x.trackIds.includes(a.id) ? Check : ListPlus}
                  text={x.name}
                  action={finish(() => s.addToPlaylist(x.id, a.id))}
                />
              ))}
          </>
        );
      case "lyrics":
        return (
          <>
            <Lyrics key={t.id} />
            <Transport mini />
          </>
        );
      case "queue":
        return (
          <>
            <div className="line">
              <small>
                {s.queue.length} {l("tracks", "آهنگ")}
              </small>
              <button onClick={finish(s.clearQueue)}>
                {l("Clear queue", "پاک کردن صف")}
              </button>
            </div>
            <List queue items={fromIds(s, s.queue)} />
          </>
        );
      case "eq":
        return (
          <>
            <Toggle
              label={l("Enabled", "فعال")}
              on={s.eq.enabled}
              action={s.toggleEq}
            />
            <select
              aria-label={titles.eq}
              value={s.eq.preset}
              onChange={(e) => {
                if (!s.eq.enabled) s.toggleEq();
                s.setEqPreset(e.target.value);
              }}
            >
              {Object.keys(EQ_PRESETS).map((k) => (
                <option key={k}>{k}</option>
              ))}
              <option disabled>Custom</option>
            </select>
            <div className="bands" dir="ltr">
              {EQ_BANDS.map((f, i) => (
                <label key={f}>
                  {s.eq.gains[i]}
                  <input
                    aria-label={f + " Hz"}
                    type="range"
                    min={-12}
                    max={12}
                    step=".5"
                    value={s.eq.gains[i]}
                    onChange={(e) => {
                      if (!s.eq.enabled) s.toggleEq();
                      s.setEqGains(
                        s.eq.gains.map((x, j) =>
                          j === i ? +e.target.value : x,
                        ),
                      );
                    }}
                  />
                  {f >= 1000 ? f / 1000 + "k" : f}
                </label>
              ))}
            </div>
          </>
        );
      case "timer":
        return (
          <>
            {s.sleepUntil && (
              <p>{new Date(s.sleepUntil).toLocaleTimeString()}</p>
            )}
            {[15, 30, 45, 60].map((n) => (
              <Option
                key={n}
                icon={Clock3}
                text={n + " " + l("minutes", "دقیقه")}
                action={finish(() => s.setSleepTimer(n))}
              />
            ))}
            <Option
              icon={s.sleepAtTrackEnd ? Check : Music2}
              text={l("End of track", "پایان آهنگ")}
              action={finish(() => s.setSleepAtTrackEnd(true))}
            />
            <Option
              icon={X}
              text={l("Turn off", "خاموش")}
              action={finish(() => s.setSleepTimer(null))}
            />
          </>
        );
      case "waves":
      case "themes":
        return (
          <Studio
            l={l}
            theme={theme}
            setTheme={setTheme}
            themes={themes}
            art={<Art track={t} />}
            title={t.title}
            artist={t.artist}
            playing={s.isPlaying}
            play={play}
            wavesOnly={mode === "waves"}
          />
        );
      case "sources":
        return (
          <>
            <Option icon={Plus} text={titles.add} action={() => show("add")} />
            {s.folders.map((f) => (
              <div className="line source" key={f.id}>
                <div>
                  {f.name}
                  <small>
                    {f.trackCount} ·{" "}
                    {f.kind === "blob"
                      ? l("Local copy", "نسخه محلی")
                      : l("Linked", "متصل")}
                  </small>
                </div>
                {f.kind === "fsa" && (
                  <Button
                    icon={RefreshCw}
                    label={l("Rescan", "اسکن دوباره")}
                    action={() => s.rescanFolder(f.id)}
                  />
                )}
                <Button
                  icon={Trash2}
                  label={l("Remove", "حذف")}
                  action={() => {
                    if (
                      confirm(
                        l(
                          "Remove this source and its tracks from Luma?",
                          "منبع و آهنگ‌هایش از لوما حذف شوند؟",
                        ),
                      )
                    )
                      s.removeFolder(f.id);
                  }}
                />
              </div>
            ))}
          </>
        );
      case "settings":
        return (
          <>
            <Option
              icon={Palette}
              text={titles.themes}
              sub={theme}
              action={() => show("themes")}
            />
            <label className="line toggle">
              {l("Language", "زبان")}
              <select
                value={fa ? "fa" : "en"}
                onChange={() =>
                  s.setPrefs({ language: { lang: fa ? "en" : "fa" } })
                }
              >
                <option value="en">English</option>
                <option value="fa">فارسی</option>
              </select>
            </label>
            <Option
              icon={HardDrive}
              text={titles.sources}
              sub={local.length + " " + l("tracks", "آهنگ")}
              action={() => show("sources")}
            />
            <Option
              icon={SlidersVertical}
              text={titles.eq}
              action={() => show("eq")}
            />
            <Option
              icon={Clock3}
              text={titles.timer}
              action={() => show("timer")}
            />
            <label className="line toggle">
              {l("Playback speed", "سرعت پخش")}
              <select
                value={s.rate}
                onChange={(e) => s.setRate(+e.target.value)}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                  <option value={n} key={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
            {(["autoAdvance", "fadeInOut", "normalize"] as const).map(
              (k, i) => (
                <Toggle
                  key={k}
                  label={
                    [
                      l("Play next automatically", "پخش خودکار بعدی"),
                      l("Fade in and out", "شروع و پایان تدریجی"),
                      l("Normalize volume", "یکنواخت‌سازی حجم صدا"),
                    ][i]
                  }
                  on={p.playback[k]}
                  action={() =>
                    s.setPrefs({ playback: { [k]: !p.playback[k] } })
                  }
                />
              ),
            )}
            <Toggle
              label={l("Resume playback position", "ادامه از زمان توقف")}
              on={p.general.rememberPosition}
              action={() =>
                s.setPrefs({
                  general: { rememberPosition: !p.general.rememberPosition },
                })
              }
            />
            <Toggle
              label={l("Reduce motion", "کاهش حرکت")}
              on={p.appearance.motion === "reduced"}
              action={() =>
                s.setPrefs({
                  appearance: {
                    motion:
                      p.appearance.motion === "reduced" ? "system" : "reduced",
                  },
                })
              }
            />
            <Advanced />
            <Option
              icon={Disc3}
              text="Luma Sessions"
              action={() => show("sessions")}
            />
            <Option
              icon={Info}
              text={titles.about}
              action={() => show("about")}
            />
          </>
        );
      case "about":
        return (
          <div className="about">
            <Logo />
            <p>2.3.0</p>
            <p dir="ltr">Made By Benyamin Karimi</p>
            <p>
              {l(
                "Your music, playlists and listening history stay on this device.",
                "آهنگ‌ها، پلی‌لیست‌ها و سابقهٔ شنیدن شما روی همین دستگاه می‌مانند.",
              )}
            </p>
            <small dir="ltr">Made with ❤️ By Benyamin Karimi</small>
          </div>
        );
    }
  };
  return (
    <dialog
      className={mode === "full" ? "full" : ""}
      ref={d}
      onCancel={close}
      onClick={(e) => {
        if (e.target === d.current) close();
      }}
    >
      <div className="inside">
        {mode !== "full" && (
          <div className="line dialogtitle">
            <h2 className="ellipsis">{titles[mode]}</h2>
            <Button icon={X} label={l("Close", "بستن")} action={close} />
          </div>
        )}
        {content()}
      </div>
    </dialog>
  );
}

import { chooseTree } from "./lib/music/mobile-folder";
import { safeStateStorage } from "./lib/music/safe-storage";
const siteRoot = document.documentElement.dataset.lumaBase;
const packaged =
  location.protocol === "file:" ||
  document.documentElement.hasAttribute("data-portable") ||
  location.hostname === "appassets.androidplatform.net" ||
  location.host === "127.0.0.1:48937" ||
  !!(window as any).Capacitor;
function OfflineStatus() {
  const { l } = ui();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!packaged && "serviceWorker" in navigator)
      navigator.serviceWorker.ready.then(() => setReady(true)).catch(() => {});
  }, []);
  if (packaged || !import.meta.env.PROD) return null;
  return (
    <div className="offline">
      <a href={siteRoot ? siteRoot + "index.html?site=1" : "/site/"}>
        {l("Website & downloads", "سایت و دانلود")}
      </a>
      <span role="status">
        {ready
          ? "✓ " + l("Ready offline", "آمادهٔ پخش آفلاین")
          : l("Offline cache not ready", "ذخیرهٔ آفلاین کامل نشده است")}
      </span>
    </div>
  );
}
function ScanNotice({ toast }: { toast: string }) {
  const { l, s } = ui();
  const scan = usePlayer((s) => s.scan);
  return (
    ((toast || scan) && (
      <div className="toast" role="status">
        {scan ? (
          <>
            {scan.processed} / {scan.total}
            <Button label={l("Cancel", "لغو")} icon={X} action={s.cancelScan} />
          </>
        ) : (
          toast
        )}
      </div>
    )) ||
    null
  );
}
function App() {
  const s = usePlayer(
      useShallow(({ resumePos, stats, scan, ...screen }) => screen),
    ),
    fa = s.prefs.language.lang === "fa",
    l = (en: string, faText: string) => (fa ? faText : en);
  const [panel, setPanel] = useState<{ mode?: Modal; a?: Track }>({}),
    [toast, notify] = useState(""),
    [drag, dragging] = useState(false);
  const [theme, paint] = useState(
    () => safeStateStorage.getItem("luma-skin") || "Liquid",
  );
  const show = (mode?: Modal, a?: Track) => setPanel({ mode, a });
  const go = (v: View) => {
    if (v === s.view && s.openPlaylistId) s.openPlaylist(null);
    if (v !== s.view) s.setView(v);
    const root = document.getElementById("root");
    if (root) root.scrollTop = 0;
  };
  const local = useMemo(
    () =>
      s.tracks
        .filter((x) => !included(x))
        .sort((a, b) => b.addedAt - a.addedAt),
    [s.tracks],
  );
  const base = local.length ? local : sampler;
  const current = s.tracks.find((a) => a.id === s.queue[s.currentIndex]);
  const t = current || base[0];
  const select = (a: Track, items: Track[]) => {
    getEngine().ensureContext();
    s.playContext(
      ids(items),
      Math.max(
        0,
        items.findIndex((item) => item.id === a.id),
      ),
    );
  };
  const play = () => {
    getEngine().ensureContext();
    if (current) s.toggle();
    else select(t, base);
  };
  const step = (i: number) => {
    getEngine().ensureContext();
    if (current) i > 0 ? s.next() : s.prev();
    else select(base[(i + base.length) % base.length], base);
  };
  const setTheme = (id: string) => {
    safeStateStorage.setItem("luma-skin", id);
    paint(id);
  };
  useEffect(() => {
    document.documentElement.dataset.skin = theme;
  }, [theme]);
  useEffect(() => {
    let timer: number;
    setStoreToast(({ title, description }) => {
      clearTimeout(timer);
      notify([title, description].filter(Boolean).join(" · "));
      timer = window.setTimeout(() => notify(""), 3400);
    });
    const interval = setInterval(() => {
      s.tickStats();
      s.tickSleep();
    }, 1000);
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (s.view === "settings") {
      go("home");
      show("settings");
    }
  }, [s.view]);
  useEffect(() => {
    if (!("mediaSession" in navigator) || !s.prefs.notifications.mediaSession)
      return;
    try {
      const ms = navigator.mediaSession;
      ms.metadata = new MediaMetadata({
        title: t.title,
        album: t.album,
        artist: t.artist,
      });
      ms.playbackState = s.isPlaying ? "playing" : "paused";
      ms.setActionHandler("play", () => {
        if (!s.isPlaying) play();
      });
      ms.setActionHandler("pause", () => {
        if (s.isPlaying) play();
      });
      ms.setActionHandler("nexttrack", () => step(1));
      ms.setActionHandler("previoustrack", () => step(-1));
      ms.setActionHandler("seekto", (e) => s.seek(e.seekTime || 0));
    } catch {}
  }, [t.id, s.isPlaying, s.prefs.notifications.mediaSession]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        panel.mode ||
        !s.prefs.advanced.shortcutsEnabled ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLButtonElement ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        play();
      }
      if (e.key === "ArrowRight") s.seek(getEngine().currentTime + 10);
      if (e.key === "ArrowLeft") s.seek(getEngine().currentTime - 10);
      if (e.key === "/") {
        e.preventDefault();
        show("search");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const home = s.view === "home";
  const mobile = React.useSyncExternalStore(
    watchNavigation,
    () => bottomNavigation.matches,
  );
  const mini = !home && (
    <div className="mini glass">
      <button className="trackmain" onClick={() => go("home")}>
        <Art track={t} />
        <div>
          <b className="ellipsis">{t.title}</b>
          <small className="ellipsis">{t.artist}</small>
        </div>
      </button>
      <Transport mini />
      <Button
        icon={ListMusic}
        label={l("Queue", "صف پخش")}
        action={() => show("queue")}
      />
    </div>
  );
  return (
    <context.Provider
      value={{
        modal: panel.mode,
        s,
        t,
        local,
        fa,
        l,
        show,
        go,
        play,
        step,
        select,
        theme,
        setTheme,
      }}
    >
      <Skin id={theme} />
      <main
        className={home ? "home" : "withMini"}
        onDragOver={(e) => {
          e.preventDefault();
          dragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) dragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragging(false);
          if (!usePlayer.getState().scan) s.addDrop(e.dataTransfer);
        }}
      >
        <header>
          <button onClick={() => go("home")}>
            <Logo />
          </button>
          {!mobile && <Dock />}
          <div className="flex actions">
            <Button
              icon={Search}
              label={l("Search", "جستجو")}
              action={() => show("search")}
              cls="glass"
            />
            <Button
              icon={Settings}
              label={l("Settings", "تنظیمات")}
              action={() => show("settings")}
              cls="glass"
            />
            <button
              className="cta"
              aria-label={l("Add music", "افزودن موسیقی")}
              onClick={() => show("add")}
            >
              <Plus size={19} />
              <span>{l("Add music", "افزودن موسیقی")}</span>
            </button>
          </div>
        </header>
        {s.needsReconnect && (
          <button className="cta" onClick={s.reconnectPermissions}>
            {l("Reconnect music folders", "اتصال مجدد پوشه‌ها")}
          </button>
        )}
        {home ? (
          <>
            <Hero />
            <Shelf
              title={
                local.length
                  ? l("Recently added", "تازه اضافه‌شده")
                  : l("Luma Sessions", "قطعه‌های لوما")
              }
              items={
                local.length
                  ? local.slice(0, 24)
                  : sampler.filter((x) => x.id !== t.id)
              }
            />
            {local.length > 0 && (
              <section>
                <h2>{l("Recently played", "پخش‌شده‌های اخیر")}</h2>
                <List
                  items={fromIds(s, s.recents).filter((x) => !included(x))}
                />
              </section>
            )}
          </>
        ) : (
          <Collection key={s.view} />
        )}
        {!mobile && mini}
        <footer>
          <button onClick={() => show("about")}>
            {l("About Luma", "درباره لوما")}
          </button>
          <span dir="ltr">Made with ❤️ By Benyamin Karimi</span>
        </footer>
        <OfflineStatus />
      </main>
      {mobile &&
        createPortal(
          <div className="bottomBar">
            {mini}
            <Dock />
          </div>,
          document.body,
        )}
      {panel.mode && (
        <Panel key={panel.mode} mode={panel.mode} a={panel.a || t} />
      )}
      {drag && (
        <div className="drop">
          {l("Drop music here", "موسیقی را اینجا رها کنید")}
        </div>
      )}
      <ScanNotice toast={toast} />
    </context.Provider>
  );
}
async function start() {
  try {
    await usePlayer.persist.rehydrate();
    await usePlayer.getState().init();
  } catch (e) {
    console.warn(e);
  }
  createRoot(document.getElementById("root")!).render(<App />);
  if (
    import.meta.env.PROD &&
    "serviceWorker" in navigator &&
    /^https?:$/.test(location.protocol) &&
    !packaged
  )
    navigator.serviceWorker
      .register((siteRoot || "/") + "sw.js", { updateViaCache: "none" })
      .catch(console.warn);
}
start();
