// Vorschau im Browser: derselbe Graph wie beim Export, nur in einem AudioContext.
// Optional mit Mitschnitt (AudioWorklet), um Live gegen Offline zu vergleichen.
import type { Timeline } from '../types';
import { alignDown, buildMixGraph, dbToGain, QUANTUM, type MixGraph, type StretchedTrack } from './mixGraph';

/** Überblendung beim nahtlosen Neustart (Sekunden). */
const SWAP_FADE_S = 0.012;

const TAP_SOURCE = `
class SelectorzTap extends AudioWorkletProcessor {
  process(inputs) {
    const i = inputs[0];
    if (i && i.length) this.port.postMessage([currentFrame, i[0].slice(), (i[1] || i[0]).slice()]);
    return true;
  }
}
registerProcessor('selectorz-tap', SelectorzTap);
`;

export class LivePlayer {
  readonly ctx: AudioContext;
  private graph: MixGraph | null = null;
  private ctxStart = 0;
  private mixFrom = 0;
  private tapReady: Promise<void> | null = null;

  constructor(readonly sampleRate: number) {
    // gleiche Rate wie die Puffer: kein Resampling im Graphen, gleiche Rechnung wie offline
    this.ctx = new AudioContext({ sampleRate, latencyHint: 'playback' });
  }

  get playing() {
    return !!this.graph;
  }

  /** Aktuelle Mix-Position in Sekunden. */
  get position() {
    return this.graph ? this.mixFrom + Math.max(0, this.ctx.currentTime - this.ctxStart) : this.mixFrom;
  }

  /**
   * Spielt ab `fromSec`. Mit `seamless` läuft ein laufender Mix weiter, bis der neue Graph
   * übernimmt; `fromSec` ist dann die Position jetzt, der neue Graph setzt an derselben
   * Stelle fort (kurze Überblendung statt Pause).
   */
  async play(tl: Timeline, media: Map<string, StretchedTrack>, fromSec: number, tap?: AudioNode, opts: { seamless?: boolean } = {}): Promise<{ startFrame: number }> {
    const old = opts.seamless ? this.graph : null;
    if (old) this.graph = null;
    else this.stop();
    await this.ctx.resume();
    const sr = this.sampleRate;
    const now = this.ctx.currentTime;
    const startFrame = Math.ceil(((now + (old ? 0.06 : 0.25)) * sr) / QUANTUM) * QUANTUM;
    const at = startFrame / sr;
    // gleiche Ausrichtung wie beim Export: Fensteranfang auf ein Render-Quantum.
    // Beim nahtlosen Wechsel setzt der neue Graph dort an, wo der Mix bei `at` sein wird.
    this.mixFrom = alignDown(Math.max(0, Math.round((old ? fromSec + (at - now) : fromSec) * sr))) / sr;
    this.ctxStart = at;
    this.graph = buildMixGraph(this.ctx, tl, media, { mixFrom: this.mixFrom, mixTo: tl.duration, ctxStart: this.ctxStart });
    this.graph.output.connect(this.ctx.destination);
    if (tap) this.graph.output.connect(tap);
    if (old) {
      const g = this.graph.output.gain, v = g.value;
      g.setValueAtTime(0, at);
      g.linearRampToValueAtTime(v, at + SWAP_FADE_S);
      const og = old.output.gain;
      og.setValueAtTime(og.value, at);
      og.linearRampToValueAtTime(0, at + SWAP_FADE_S);
      setTimeout(() => old.disconnect(), (at - now + SWAP_FADE_S) * 1000 + 100);
    }
    return { startFrame };
  }

  /** Pegel eines Tracks ändern, während der Mix läuft (kein Neustart). */
  setTrackGain(id: string, db: number) {
    const trim = this.graph?.trims.get(id);
    if (!trim) return;
    trim.gain.setTargetAtTime(dbToGain(db), this.ctx.currentTime, 0.02);
  }

  stop() {
    if (this.graph) {
      this.mixFrom = this.position;
      this.graph.disconnect();
      this.graph = null;
    }
  }

  /** Spielt `seconds` ab `fromSec` und schneidet die Ausgabe sample-genau mit. */
  async record(tl: Timeline, media: Map<string, StretchedTrack>, fromSec: number, seconds: number): Promise<Float32Array[]> {
    this.tapReady ??= this.ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP_SOURCE], { type: 'text/javascript' })));
    await this.tapReady;
    const tap = new AudioWorkletNode(this.ctx, 'selectorz-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const mute = new GainNode(this.ctx, { gain: 0 });
    tap.connect(mute).connect(this.ctx.destination);
    const frames = Math.round(seconds * this.sampleRate);
    const out = [new Float32Array(frames), new Float32Array(frames)];
    let startFrame = Infinity;
    let filledTo = 0;
    const done = new Promise<void>((resolve) => {
      tap.port.onmessage = (e: MessageEvent<[number, Float32Array, Float32Array]>) => {
        const [frame, l, r] = e.data;
        const off = frame - startFrame;
        if (!Number.isFinite(off)) return;
        for (let i = 0; i < l.length; i++) {
          const j = off + i;
          if (j >= 0 && j < frames) { out[0][j] = l[i]; out[1][j] = r[i]; filledTo = Math.max(filledTo, j + 1); }
        }
        if (filledTo >= frames) resolve();
      };
    });
    const res = await this.play(tl, media, fromSec, tap);
    startFrame = res.startFrame;
    await done;
    this.stop();
    tap.disconnect();
    mute.disconnect();
    return out;
  }
}
