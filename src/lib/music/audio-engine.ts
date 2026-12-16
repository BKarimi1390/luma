// Luma audio engine: single <audio> element wired through Web Audio graph:
// MediaElementSource -> EQ chain (10 peaking biquads) -> [compressor] -> masterGain -> analyser -> destination
// The AudioContext is created lazily on first user gesture (autoplay policy).
//
// Settings integration (all REAL):
//  - setNormalization(on, strength): volume normalization via DynamicsCompressor
//  - fadePrefs + fadeIn/fadeOutTo/fadeOutPause: smooth transitions between
//    tracks and on pause/resume, via the masterGain node
//  - setSinkId(deviceId): output device routing (Chromium only)

import { EQ_BANDS } from './types'

type EngineEvents = {
  onEnded?: () => void
  onLoadedMetadata?: (duration: number) => void
  onError?: (msg: string) => void
  onPlaying?: () => void
}

export type NormalizeStrength = 'light' | 'medium' | 'strong'

const NORMALIZE_PRESETS: Record<NormalizeStrength, { threshold: number; knee: number; ratio: number; attack: number; release: number }> = {
  light: { threshold: -18, knee: 30, ratio: 2.5, attack: 0.02, release: 0.3 },
  medium: { threshold: -24, knee: 24, ratio: 4, attack: 0.01, release: 0.25 },
  strong: { threshold: -30, knee: 20, ratio: 8, attack: 0.005, release: 0.2 },
}

class AudioEngine {
  el: HTMLAudioElement
  private ctx: AudioContext | null = null
  private srcNode: MediaElementAudioSourceNode | null = null
  private filters: BiquadFilterNode[] = []
  private compressor: DynamicsCompressorNode | null = null
  private masterGain: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private events: EngineEvents = {}
  private freqBuf: Uint8Array | null = null
  private waveBuf: Uint8Array | null = null
  private normOn = false
  private strength:NormalizeStrength = "medium"
  private initialEQ:number[]=[]
  private fade = { enabled: false, ms: 400 }
  private fadeToken = 0

  constructor() {
    this.el = new Audio()
    this.el.preload = 'metadata'
    this.el.crossOrigin = 'anonymous'
    this.el.addEventListener('ended', () => this.events.onEnded?.())
    this.el.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(this.el.duration)) {
        this.events.onLoadedMetadata?.(this.el.duration)
      }
    })
    this.el.addEventListener('playing', () => {
      this.events.onPlaying?.()
    })
    this.el.addEventListener('error', () => {
      const code = this.el.error?.code
      this.events.onError?.(
        code === 4
          ? 'This audio format is not supported by your browser'
          : 'Audio playback error'
      )
    })
  }

  setEvents(e: EngineEvents) {
    this.events = e
  }

  /** Must be called from a user gesture. Idempotent. */
  ensureContext(): AnalyserNode | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      try {
        this.ctx = new AC()
        this.srcNode = this.ctx.createMediaElementSource(this.el)
        this.filters = EQ_BANDS.map((f, i) => {
          const bq = this.ctx!.createBiquadFilter()
          bq.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking'
          bq.frequency.value = f
          bq.Q.value = 1.0
          bq.gain.value = 0
          return bq
        })
        this.analyser = this.ctx.createAnalyser()
        this.analyser.fftSize = 2048
        this.analyser.smoothingTimeConstant = 0.82
        this.freqBuf = new Uint8Array(this.analyser.frequencyBinCount)
        this.waveBuf = new Uint8Array(this.analyser.fftSize)
        this.compressor = this.ctx.createDynamicsCompressor()
        this.masterGain = this.ctx.createGain()
        this.masterGain.gain.value = 1

        // chain: src -> f0..fN -> [compressor] -> masterGain -> analyser -> destination
        let node: AudioNode = this.srcNode
        for (const f of this.filters) {
          node.connect(f)
          node = f
        }
        this.connectTail(node)
        this.setEqGains(this.initialEQ)
        if(this.normOn)this.setNormalization(true,this.strength)
      } catch {
        this.ctx = null
        return null
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.analyser
  }

  /** Wire the tail of the chain honoring the normalization bypass. */
  private connectTail(head: AudioNode) {
    if (!this.ctx || !this.analyser || !this.masterGain) return
    head.disconnect()
    this.analyser.disconnect()
    this.masterGain.disconnect()
    this.compressor!.disconnect()
    if (this.normOn && this.compressor) {
      head.connect(this.compressor)
      this.compressor.connect(this.masterGain)
    } else {
      head.connect(this.masterGain)
    }
    this.masterGain.connect(this.analyser)
    this.analyser.connect(this.ctx.destination)
  }

  /** Volume normalization (compressor). Real DSP — audible immediately. */
  setNormalization(on: boolean, strength: NormalizeStrength = 'medium') {
    this.normOn = on
    this.strength=strength
    if (!this.ctx || !this.filters.length) return // applied lazily in ensureContext
    const p = NORMALIZE_PRESETS[strength] ?? NORMALIZE_PRESETS.medium
    const c = this.compressor!
    c.threshold.value = p.threshold
    c.knee.value = p.knee
    c.ratio.value = p.ratio
    c.attack.value = p.attack
    c.release.value = p.release
    this.connectTail(this.filters[this.filters.length - 1])
  }

  /** Current gain reduction of the compressor (0 dB = inactive). For UI/diagnostics. */
  get gainReduction(): number {
    if (!this.normOn || !this.compressor) return 0
    const r = (this.compressor as unknown as { reduction: number }).reduction
    return typeof r === 'number' ? Math.abs(r) : 0
  }

  // ---- fade transitions (masterGain ramps; user volume on el stays separate) ----

  setFadePrefs(enabled: boolean, ms: number) {
    this.fade = { enabled, ms: Math.min(2000, Math.max(80, ms)) }
  }

  private rampTo(v: number, ms: number): Promise<void> {
    const token = ++this.fadeToken
    return new Promise((resolve) => {
      if (!this.ctx || !this.masterGain) return resolve()
      const g = this.masterGain.gain
      const now = this.ctx.currentTime
      g.cancelScheduledValues(now)
      g.setValueAtTime(Math.max(0.0001, g.value), now)
      g.linearRampToValueAtTime(Math.max(0.0001, v), now + ms / 1000)
      const check = () => {
        if (token !== this.fadeToken) return resolve()
        if (Math.abs(g.value - v) < 0.01) resolve()
        else requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    })
  }

  /** Fade in from silence after a track starts (when transitions enabled). */
  async fadeIn() {
    if (!this.fade.enabled || !this.ctx || !this.masterGain) return
    this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime)
    await this.rampTo(1, this.fade.ms)
  }

  /** Fade out then pause (manual pause with transitions enabled). */
  async fadeOutPause() {
    if (!this.fade.enabled || !this.ctx || !this.masterGain) {
      this.el.pause()
      return
    }
    await this.rampTo(0.0001, Math.min(240, this.fade.ms))
    this.el.pause()
    this.masterGain.gain.setValueAtTime(1, this.ctx.currentTime)
  }

  /** Called near the end of a track when auto-advancing with fades enabled. */
  armOutroFade(remainingMs: number) {
    if (!this.fade.enabled || !this.ctx || !this.masterGain) return
    if (remainingMs <= 0 || remainingMs > this.fade.ms + 250) return
    void this.rampTo(0.0001, Math.max(60, remainingMs))
  }

  /** Instant restore (e.g. after seek) in case an outro fade was armed. */
  cancelFade() {
    this.fadeToken++
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime)
      this.masterGain.gain.setValueAtTime(1, this.ctx.currentTime)
    }
  }

  setEqGains(gains: number[]) {
    this.initialEQ = [...gains]
    if (!this.filters.length) return
    for (let i = 0; i < this.filters.length && i < gains.length; i++) {
      this.filters[i].gain.value = gains[i]
    }
  }

  getEqGains(): number[] {
    return this.filters.map((f) => f.gain.value)
  }

  /** Route audio to a specific output device (Chromium; returns 'ok' | 'unsupported' | error msg). */
  async setSink(deviceId: string): Promise<'ok' | 'unsupported' | string> {
    const anyEl = this.el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
    if (typeof anyEl.setSinkId !== 'function') return 'unsupported'
    try {
      if (deviceId === 'default') {
        // '' resets to the OS default
        await anyEl.setSinkId('')
      } else {
        await anyEl.setSinkId(deviceId)
      }
      return 'ok'
    } catch (e) {
      return e instanceof Error ? e.message : 'error'
    }
  }

  async load(url: string) {
    this.el.src = url
    this.el.load()
  }

  async play(): Promise<boolean> {
    this.ensureContext()
    try {
      await this.el.play()
      return true
    } catch {
      return false
    }
  }

  pause() {
    this.el.pause()
  }

  seek(t: number) {
    if (!Number.isFinite(t)) return
    const d = this.el.duration
    if (Number.isFinite(d)) {
      this.el.currentTime = Math.min(Math.max(0, t), d)
    }
    this.cancelFade()
  }

  get currentTime(): number {
    return this.el.currentTime
  }

  get duration(): number {
    return Number.isFinite(this.el.duration) ? this.el.duration : 0
  }

  get bufferedEnd(): number {
    try {
      const b = this.el.buffered
      return b.length ? b.end(b.length - 1) : 0
    } catch {
      return 0
    }
  }

  setVolume(v: number) {
    this.el.volume = Math.min(1, Math.max(0, v))
  }

  setRate(r: number) {
    this.el.playbackRate = Math.min(2, Math.max(0.5, r))
    // preserve pitch on supporting browsers
    const anyEl = this.el as HTMLAudioElement & { preservesPitch?: boolean }
    if ('preservesPitch' in anyEl) anyEl.preservesPitch = true
  }

  /** Frequency spectrum (0..255 per bin), downsampled to `bars` log-spaced buckets. */
  getSpectrum(bars: number): number[] {
    if (!this.analyser || !this.freqBuf) return new Array(bars).fill(0)
    this.analyser.getByteFrequencyData(this.freqBuf as Uint8Array<ArrayBuffer>)
    const n = this.freqBuf.length
    const nyquist = (this.ctx?.sampleRate ?? 44100) / 2
    const fMin = 40
    const fMax = Math.min(15000, nyquist)
    const out: number[] = []
    for (let i = 0; i < bars; i++) {
      const f0 = fMin * Math.pow(fMax / fMin, i / bars)
      const f1 = fMin * Math.pow(fMax / fMin, (i + 1) / bars)
      let i0 = Math.floor((f0 / nyquist) * n)
      let i1 = Math.ceil((f1 / nyquist) * n)
      i0 = Math.min(i0, n - 1)
      i1 = Math.max(i1, i0 + 1)
      let sum = 0
      for (let k = i0; k < i1 && k < n; k++) sum += this.freqBuf[k]
      out.push(sum / (i1 - i0) / 255)
    }
    return out
  }

  /** Raw waveform (time domain) normalized to 0..1, downsampled to `bars` peaks. */
  getWaveform(bars: number): number[] {
    if (!this.analyser || !this.waveBuf) return new Array(bars).fill(0)
    this.analyser.getByteTimeDomainData(this.waveBuf as Uint8Array<ArrayBuffer>)
    const step = Math.floor(this.waveBuf.length / bars)
    const out: number[] = []
    for (let i = 0; i < bars; i++) {
      let peak = 0
      for (let k = i * step; k < (i + 1) * step && k < this.waveBuf.length; k++) {
        const v = Math.abs(this.waveBuf[k] - 128) / 128
        if (v > peak) peak = v
      }
      out.push(peak)
    }
    return out
  }

  /** Signed oscilloscope (time domain) values in -1..1, averaged into `points` buckets. */
  getOscilloscope(points: number): number[] {
    if (!this.analyser || !this.waveBuf) return new Array(points).fill(0)
    this.analyser.getByteTimeDomainData(this.waveBuf as Uint8Array<ArrayBuffer>)
    const step = Math.max(1, Math.floor(this.waveBuf.length / points))
    const out: number[] = []
    for (let i = 0; i < points; i++) {
      let sum = 0
      let n = 0
      for (let k = i * step; k < (i + 1) * step && k < this.waveBuf.length; k++) {
        sum += (this.waveBuf[k] - 128) / 128
        n++
      }
      out.push(n ? sum / n : 0)
    }
    return out
  }
}

let engine: AudioEngine | null = null

export function getEngine(): AudioEngine {
  if (!engine) {
    engine = new AudioEngine()
    if (typeof window !== 'undefined') {
      // debug/testing handle
      ;(window as unknown as { __lumaEngine?: AudioEngine }).__lumaEngine = engine
    }
  }
  return engine
}
