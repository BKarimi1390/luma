import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { safeStateStorage } from "./lib/music/safe-storage";
import { getEngine } from "./lib/music/audio-engine";
import { usePlayer } from "./lib/music/player-store";
import {
  AudioLines,
  Waves,
  Activity,
  AlignCenter,
  ScatterChart,
  Check,
  RotateCcw,
  Play,
  Pause,
  Palette,
  SlidersHorizontal,
} from "lucide-react";

export type L = (en: string, fa: string) => string;
export const modes = [
  ["Spectrum", "طیف", AudioLines],
  ["Flow", "موج", Waves],
  ["Scope", "نوسان", Activity],
  ["Mirror", "آینه", AlignCenter],
  ["Stars", "ستاره‌ها", ScatterChart],
] as const;
const defaults = {
  mode: 0,
  level: 100,
  glow: 100,
  blur: 32,
  accent: "",
  tint: "",
  live: true,
};
type Options = typeof defaults;
export const useStudio = create<
  Options & { change: (patch: Partial<Options>) => void }
>()(
  persist((set) => ({ ...defaults, change: (patch) => set(patch) }), {
    name: "luma-studio-v1",
    storage: createJSONStorage(() => safeStateStorage),
  }),
);
export const extraSkins = [
  ["Aurora", "شفق", "#85ffd4", "#2654a9", "#228377"],
  ["Orchid", "ارکیده", "#efacff", "#7524ba", "#e15299"],
  ["Honey", "عسل", "#ffdc87", "#965217", "#e79926"],
  ["Seoul", "سئول", "#ff8aee", "#3c39af", "#ee2080"],
  ["Dune", "کویر", "#ffcab0", "#9e5141", "#bd7938"],
  ["Sakura", "ساکورا", "#ffd9ed", "#9a4777", "#805dc7"],
  ["Jade", "یشم", "#97edbd", "#006659", "#b1a22c"],
  ["Cobalt", "کبالت", "#9fbaff", "#1b39bd", "#6936ef"],
  ["Berry", "توت", "#fe9eae", "#9f1842", "#541854"],
  ["Matcha", "ماچا", "#e6fb9d", "#4b7425", "#93a23e"],
  ["Storm", "طوفان", "#d4e4ff", "#3e546b", "#45608e"],
  ["Nebula", "سحابی", "#dfbaff", "#4c257e", "#4b9cde"],
  ["Coral", "مرجانی", "#ffb297", "#bf356a", "#ff7a47"],
  ["Baltic", "بالتیک", "#97faff", "#06375a", "#22b8d7"],
  ["Lilac", "یاسی", "#c6bdff", "#564096", "#aa81ef"],
  ["Espresso", "اسپرسو", "#edd6bd", "#704935", "#90543b"],
];
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function Skin({ id }: { id: string }) {
  const { accent, tint, blur, glow } = useStudio();
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.skin = id;
    const style = root.style;
    for (const key of [
      "--base",
      "--a",
      "--b",
      "--c",
      "--sheet",
      "--panel",
      "--on",
    ])
      style.removeProperty(key);
    const theme = extraSkins.find(([n]) => n === id);
    if (theme) {
      const [, , a, b, c] = theme;
      const shade = (scale: number) =>
        "rgb(" +
        rgb(b)
          .map((v) => Math.round(v * scale + 7))
          .join(",") +
        ")";
      style.setProperty("--base", shade(0.093));
      style.setProperty("--a", a);
      style.setProperty("--b", rgb(b).join(","));
      style.setProperty("--c", rgb(c).join(","));
      style.setProperty("--sheet", shade(0.24));
      style.setProperty("--panel", shade(0.2));
    }
    if (/^#[a-f0-9]{6}$/i.test(accent)) {
      const [r, g, b] = rgb(accent);
      const light = id === "Pearl";
      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const mix = light
        ? Math.min(1, 0.46 / Math.max(0.01, luminance))
        : Math.min(1, 0.35 / Math.max(0.01, 1 - luminance));
      const color = [r, g, b].map((n) =>
        Math.round(n * mix + (light ? 0 : 255) * (1 - mix)),
      );
      style.setProperty("--a", "rgb(" + color.join(",") + ")");
      style.setProperty("--on", light ? "white" : "#101014");
    }
    if (/^#[a-f0-9]{6}$/i.test(tint)) {
      style.setProperty("--c", rgb(tint).join(","));
      style.setProperty(
        "--b",
        rgb(tint)
          .map((x, i) =>
            Math.round(x * 0.66 + rgb(theme?.[3] || "#8263df")[i] * 0.34),
          )
          .join(","),
      );
    }
    style.setProperty("--blur", "blur(" + blur + "px) saturate(155%)");
    style.setProperty("--aura", String(glow / 100));
  }, [id, accent, tint, blur, glow]);
  return null;
}
export function Modes({ l }: { l: L }) {
  const { mode, change } = useStudio();
  return (
    <div
      className="modes"
      role="group"
      aria-label={l("Wave style", "حالت موج")}
    >
      {modes.map(([en, fa, Icon], i) => (
        <button
          key={en}
          aria-pressed={i === mode}
          title={l(en, fa)}
          onClick={() => change({ mode: i, live: true })}
        >
          <Icon size={20} />
          {l(en, fa)}
        </button>
      ))}
    </div>
  );
}
export function Studio({
  l,
  theme,
  setTheme,
  themes,
  wavesOnly,
  art,
  title,
  artist,
  play,
  playing,
}: {
  wavesOnly?: boolean;
  art: ReactNode;
  title: string;
  artist: string;
  play: () => void;
  playing: boolean;
  l: L;
  theme: string;
  setTheme: (id: string) => void;
  themes: string[][];
}) {
  const { accent, tint, glow, blur, level, live, change } = useStudio();
  const [page, setPage] = useState(0);
  const [id, label, primary, base, secondary] =
    themes.find((x) => x[0] === theme) || themes[0];
  const controls = [
    [l("Themes", "پوسته‌ها"), Palette],
    [l("Customize", "شخصی‌سازی"), SlidersHorizontal],
    [l("Waves", "موج‌ها"), AudioLines],
  ] as const;
  const reset = () => {
    setTheme("Liquid");
    change(defaults);
  };
  const custom = !!(accent || tint || glow !== 100 || blur !== 32);
  return (
    <section className="studio">
      {!wavesOnly && (
        <>
          <div className="skinHeader">
            <div className="skinSample">
              <div className="skinCloud" key={theme} />
              <div className="sampleName">
                <b>
                  {l(id, label)}
                  {custom ? " ⁕" : ""}
                </b>
                <button onClick={reset}>
                  <RotateCcw size={14} />
                  {l("Reset", "بازنشانی")}
                </button>
              </div>
              <div className="samplePlayer glass">
                {art}
                <div>
                  <b dir="auto" className="ellipsis">
                    {title}
                  </b>
                  <small className="ellipsis" dir="auto">
                    {artist}
                  </small>
                </div>
                <button
                  onClick={play}
                  aria-label={playing ? l("Pause", "توقف") : l("Play", "پخش")}
                >
                  {playing ? (
                    <Pause fill="currentColor" size={18} />
                  ) : (
                    <Play fill="currentColor" size={18} />
                  )}
                </button>
              </div>
            </div>
            <div className="skinTabs">
              {controls.map(([name, Icon], i) => (
                <button
                  key={i}
                  aria-pressed={page === i}
                  onClick={() => setPage(i)}
                >
                  <Icon size={15} />
                  {name}
                </button>
              ))}
            </div>
          </div>
          {page === 0 && (
            <div className="palettes" dir="ltr">
              {themes.map(([id, name, c, bg, second], i) => (
                <button
                  key={id}
                  onClick={() => {
                    setTheme(id);
                    change({ accent: "", tint: "" });
                  }}
                  aria-pressed={theme === id}
                  style={
                    {
                      "--sky": bg,
                      "--sun": c,
                      "--haze":
                        second ||
                        [
                          "#ff97ac",
                          "#4cabff",
                          "#ffbf75",
                          "#ffd055",
                          "#b4c554",
                          "#5effff",
                          "#aaa",
                          "#ffd2b8",
                        ][i],
                      "--x": 20 + ((i * 29) % 60) + "%",
                      "--angle":
                        (i % 2 ? "-" : "") + (8 + ((i * 3) % 17)) + "deg",
                    } as CSSProperties
                  }
                >
                  <span className="swatchArt" aria-hidden="true">
                    <i />
                  </span>
                  {l(id, name)}
                  {id === theme && <Check size={16} />}
                </button>
              ))}
            </div>
          )}
          {page === 1 && (
            <div className="customize">
              <label className="line toggle">
                {l("Background tint", "رنگ زمینه")}
                <input
                  type="color"
                  value={tint || secondary || base}
                  onChange={(e) => change({ tint: e.target.value })}
                />
              </label>
              <label className="line toggle">
                {l("Accent color", "رنگ اصلی")}
                <input
                  type="color"
                  value={accent || primary}
                  onChange={(e) => change({ accent: e.target.value })}
                />
              </label>
              <label className="line toggle">
                {l("Glass blur", "ماتی شیشه")}
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={blur}
                  onChange={(e) => change({ blur: +e.target.value })}
                />
                {blur}px
              </label>
              <label className="line toggle">
                {l("Background glow", "نور پس‌زمینه")}
                <input
                  type="range"
                  min={0}
                  max={140}
                  value={glow}
                  onChange={(e) => change({ glow: +e.target.value })}
                />
                {glow}%
              </label>
              <button
                className="clearSkin"
                onClick={() =>
                  change({ tint: "", accent: "", blur: 32, glow: 100 })
                }
              >
                <RotateCcw size={16} />
                {l("Restore theme colors", "بازنشانی رنگ‌های پوسته")}
              </button>
            </div>
          )}
        </>
      )}
      {(wavesOnly || page === 2) && (
        <div className="waveSettings">
          <Visualizer large preview />
          <Modes l={l} />
          <label className="line toggle">
            {l("React to audio", "حرکت با صدا")}
            <input
              type="checkbox"
              checked={live}
              onChange={() => change({ live: !live })}
            />
          </label>
          <label className="line toggle">
            {l("Sensitivity", "حساسیت")}
            <input
              type="range"
              min={25}
              max={200}
              value={level}
              onChange={(e) => change({ level: +e.target.value })}
            />
            {level}%
          </label>
        </div>
      )}
    </section>
  );
}

export function Visualizer({
  large = false,
  progress = 0,
  preview = false,
}: {
  large?: boolean;
  progress?: number;
  preview?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { mode, level } = useStudio();
  const playing = usePlayer((s) => s.isPlaying);
  const pct = useRef(progress);
  pct.current = progress;
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    if (!ctx) return;
    const engine = getEngine(),
      stage = canvas.closest<HTMLElement>(".immersive");
    const spectrum = new Float32Array(72),
      peaks = new Float32Array(72),
      trace = new Float32Array(128);
    const gain = level / 100,
      pi = Math.PI;
    let frame = 0,
      prev = 0,
      phase = 0,
      energy = 0,
      visible = true,
      w = 0,
      h = 0,
      beat = 0;
    let ink: CanvasGradient,
      light: CanvasGradient,
      tone = "",
      bright = "";
    function palette() {
      const style = getComputedStyle(canvas);
      tone = style.getPropertyValue("--a").trim() || "#cdaaff";
      const pale = document.documentElement.dataset.skin === "Pearl";
      bright = pale ? "#51249c" : "#fff7ff";
      const tint = "rgb(" + style.getPropertyValue("--c").trim() + ")";
      ink = ctx.createLinearGradient(0, 0, w, h * 0.48);
      ink.addColorStop(0, tone);
      ink.addColorStop(0.28, bright);
      ink.addColorStop(0.53, tone);
      ink.addColorStop(0.8, tint);
      ink.addColorStop(1, tone);
      light = ctx.createLinearGradient(0, 0, 0, h);
      light.addColorStop(0, bright);
      light.addColorStop(0.48, tone);
      light.addColorStop(1, "transparent");
    }
    function size() {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineCap = ctx.lineJoin = "round";
      palette();
      if (!playing) draw(0);
    }
    function sample(u: number) {
      const x = Math.min(70.999, Math.max(0, u * 71)),
        k = x | 0;
      return spectrum[k] + (spectrum[k + 1] - spectrum[k]) * (x - k);
    }
    function path(n: number, point: (u: number, i: number) => number) {
      ctx.beginPath();
      let y = point(0, 0),
        x = 0;
      ctx.moveTo(x, y);
      for (let j = 1; j <= n; j++) {
        const a = (w * j) / n,
          b = point(j / n, j);
        ctx.quadraticCurveTo(x, y, (x + a) / 2, (y + b) / 2);
        x = a;
        y = b;
      }
      ctx.lineTo(x, y);
    }
    function stroke(
      width: number,
      opacity: number,
      fill: CanvasGradient | string = ink,
    ) {
      ctx.lineWidth = width;
      ctx.globalAlpha = opacity;
      ctx.strokeStyle = fill;
      ctx.stroke();
    }
    function draw(ts: number) {
      frame = 0;
      if (!w || !h || !visible || document.hidden) return;
      if (playing) frame = requestAnimationFrame(draw);
      const dt = prev ? Math.min(0.066, (ts - prev) / 1000) : 0.016;
      if (dt < 0.012) return;
      prev = ts;
      const bins = engine.getSpectrum(72);
      let total = 0,
        bass = 0;
      for (let i = 0; i < 72; i++) {
        const target = playing
          ? Math.min(
              1,
              Math.max(0, bins[i] - 0.07) * gain * (1.14 + (0.62 * i) / 72),
            )
          : 0.16 + 0.12 * Math.cos(i * 0.33);
        const a =
          spectrum[i] +
          (target - spectrum[i]) *
            (1 - Math.exp(-dt * (target > spectrum[i] ? 32 : 7)));
        spectrum[i] = playing ? a : target;
        peaks[i] = Math.max(spectrum[i], peaks[i] - dt * 0.46);
        total += a;
        if (i < 20) bass += a;
      }
      energy = Math.min(1, total / 38);
      beat += (bass / 20 - beat) * (1 - Math.exp(-dt * 9));
      phase += dt * (0.28 + energy * 2.7 + beat * 2);
      if (stage) {
        const art = stage.querySelector<HTMLElement>(".showpiece");
        if (art) art.style.setProperty("--energy", beat.toFixed(2));
      }
      ctx.clearRect(0, 0, w, h);
      const mid = h / 2;
      if (mode === 0) {
        // A rounded equalizer with independently decaying peak markers.
        const n = Math.min(72, Math.floor(w / 5)),
          dx = w / n;
        ctx.fillStyle = ink;
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n,
            x = w * u;
          const a = sample(u),
            y = h - 3 - Math.max(1, (h - 9) * a);
          ctx.beginPath();
          ctx.moveTo(x, h - 3);
          ctx.lineTo(x, y);
          stroke(
            Math.min(5, dx * 0.62),
            large || u < pct.current ? 0.96 : 0.69,
          );
          const cap = h - 7 - (h - 9) * peaks[Math.round(u * 71)];
          if (cap < y - 3) {
            ctx.globalAlpha = 0.7;
            ctx.fillRect(x - dx * 0.23, cap, dx * 0.46, 1.4);
          }
        }
      } else if (mode === 1) {
        // Three overlapping, tapered ribbons driven by bass, body and treble.
        const magnitude = playing
          ? Math.min(1, 1.17 * energy + 0.54 * beat)
          : 0.48;
        for (let j = 0; j < 3; j++) {
          const dir = j === 1 ? -1 : 1;
          const y = (u: number, k: number) => {
            const t = phase * dir + j * 2.09;
            const shape = Math.sin(u * pi) ** 0.83;
            return (
              mid +
              mid *
                shape *
                magnitude *
                (0.64 * Math.sin(u * (9 + j * 2.2) + t + k) +
                  0.25 * Math.sin(u * 19 - t * 0.69 + k * 1.6) +
                  0.11 * sample(u) * Math.cos(29 * u + t))
            );
          };
          path(88, (u) => y(u, 0));
          stroke(
            large ? 2.1 : 1.55,
            j === 0 ? 0.97 : 0.72,
            j === 1 ? tone : ink,
          );
          for (let i = 88; i >= 0; i--)
            ctx.lineTo((w * i) / 88, y(i / 88, 0.62));
          ctx.closePath();
          ctx.globalAlpha = 0.18;
          ctx.fillStyle = ink;
          ctx.fill();
          for (let k = 1; k <= 3; k++) {
            path(88, (u) => y(u, k * 0.155));
            stroke(0.78, 0.28 - k * 0.046);
          }
        }
      } else if (mode === 2) {
        // Align the trace to a rising zero crossing and damp high-frequency jitter.
        const raw = engine.getOscilloscope(256);
        let st = 1;
        for (let i = 1; i < 110; i++)
          if (raw[i - 1] <= 0 && raw[i] > 0.003) {
            st = i;
            break;
          }
        for (let i = 0; i < 128; i++) {
          const v =
            (raw[st + i - 1] + raw[st + i] * 2 + raw[st + i + 1]) * 0.25;
          const target = playing
            ? Math.tanh(v * gain * 4.8)
            : Math.sin(i * 0.27) * 0.35;
          trace[i] +=
            (target - trace[i]) * (playing ? 1 - Math.exp(-dt * 23) : 1);
        }
        path(
          127,
          (u, i) =>
            mid + trace[i] * (mid - 2) * (0.55 + 0.45 * Math.sin(pi * u)),
        );
        stroke(10, 0.07);
        stroke(5, 0.18);
        stroke(large ? 2.2 : 1.65, 0.98);
      } else if (mode === 3) {
        // A mirrored, layered frequency landscape.
        for (const sign of [-1, 1]) {
          for (let k = 2; k >= 0; k--) {
            path(88, (u) => {
              const a = Math.abs(2 * u - 1);
              const v = sample(Math.min(1, a * 0.82 + k * 0.08));
              return (
                mid +
                sign *
                  (1 +
                    (mid - 3) *
                      v *
                      (1 - 0.18 * k) *
                      (1 - a * a) *
                      (0.85 + 0.15 * Math.sin(20 * u + phase + k)))
              );
            });
            stroke(k ? 0.9 : 1.8, k ? 0.44 : 0.97);
            ctx.lineTo(w, mid);
            ctx.lineTo(0, mid);
            ctx.closePath();
            ctx.globalAlpha = k ? 0.11 : 0.26;
            ctx.fillStyle = k === 0 ? ink : light;
            ctx.fill();
          }
        }
      } else {
        // Five strands of particles with an audio-dependent spread.
        const n = Math.max(40, Math.min(96, Math.floor(w / 5)));
        ctx.fillStyle = ink;
        for (let j = -2; j <= 2; j++) {
          const core = j === 0;
          for (let i = 0; i < n; i++) {
            const u = (i + 0.5) / n,
              mag = sample(u);
            const f = phase + u * 13 + j * 0.34;
            const swing =
              Math.sin(f) * 0.51 + Math.sin(23 * u - phase * 0.8) * 0.21;
            const y =
              mid +
              (mid - 3) *
                Math.sin(pi * u) ** 0.52 *
                (swing * energy +
                  j * 0.22 * mag +
                  0.14 * mag * Math.sin(i * 17 + j * 35 + phase * 2));
            const r = (core ? 1.12 : 0.64) + mag * (core ? 1.12 : 0.66);
            ctx.globalAlpha = core ? 0.96 : 0.16 + 0.52 * mag;
            ctx.beginPath();
            ctx.arc(w * u, y, r, 0, 2 * pi);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = 0;
      prev = 0;
      if (visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(() => {
      size();
      schedule();
    });
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    const theme = new MutationObserver(() => {
      palette();
      schedule();
    });
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-skin"],
    });
    observer.observe(canvas);
    io.observe(canvas);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      io.disconnect();
      observer.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      cancelAnimationFrame(frame);
      stage
        ?.querySelector<HTMLElement>(".showpiece")
        ?.style.removeProperty("--energy");
    };
  }, [mode, level, playing, large]);
  return (
    <canvas
      aria-hidden
      className={
        "visualizer " + (large ? "large " : "") + (preview ? "wavePreview" : "")
      }
      ref={ref}
    />
  );
}
