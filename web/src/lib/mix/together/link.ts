"use client";
// Together: Verbindung zwischen den zwei Browsern.
// Anwesenheit und Vermittlung (Angebot, Antwort, Kandidaten) laufen über einen privaten Realtime-Kanal „mix:<id>“,
// den nur die zwei Beteiligten öffnen dürfen. Dateien und Audio laufen danach direkt und verschlüsselt (WebRTC).
// STUN von Cloudflare, kein TURN (PO 10.12.): ohne direkte Verbindung sagen wir das ehrlich (AM-24).
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { topicOf, type Msg, type Who } from "./protocol";

export type ConnState = "alone" | "connecting" | "open" | "lost" | "failed";
export type LinkState = { other: boolean; conn: ConnState; everOpen: boolean };

const ICE: RTCIceServer[] = [{ urls: "stun:stun.cloudflare.com:3478" }];
const CONNECT_TIMEOUT_MS = 15_000;
const LOST_AFTER_MS = 4_000;
const LOW_WATER = 1 << 20;

/** Fehlersuche: nur mit ?debug=together in der Adresse (keine personenbezogenen Daten) */
const dbg = (...a: unknown[]) => { if (typeof location !== "undefined" && location.search.includes("debug=together")) console.info("[together]", ...a); };

type Sig = { from: Who; sid: string; kind: "offer" | "answer" | "ice" | "hello"; data?: unknown };

export { dbg };

export class TogetherLink {
  state: LinkState = { other: false, conn: "alone", everOpen: false };
  stream: MediaStream | null = null;
  private listeners = new Set<() => void>();
  private onMsg = new Set<(m: Msg) => void>();
  private onBin = new Set<(b: ArrayBuffer) => void>();
  private channel: RealtimeChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private sid = "";
  private audio: RTCRtpSender | null = null;
  private track: MediaStreamTrack | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lostTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: RTCIceCandidateInit[] = [];
  private closed = false;
  private lastConnect = 0;

  constructor(readonly mixId: string, readonly me: Who) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  message(fn: (m: Msg) => void) { this.onMsg.add(fn); return () => { this.onMsg.delete(fn); }; }
  binary(fn: (b: ArrayBuffer) => void) { this.onBin.add(fn); return () => { this.onBin.delete(fn); }; }
  private set(p: Partial<LinkState>) {
    if (p.conn && p.conn !== this.state.conn) dbg(this.me, "conn", this.state.conn, "→", p.conn);
    this.state = { ...this.state, ...p };
    this.listeners.forEach((l) => l());
  }

  async start() {
    const supabase = createClient();
    await supabase.realtime.setAuth();
    const ch = supabase.channel(topicOf(this.mixId), { config: { private: true, broadcast: { self: false }, presence: { key: this.me } } });
    this.channel = ch;
    ch.on("presence", { event: "sync" }, () => this.presence());
    ch.on("broadcast", { event: "sig" }, ({ payload }) => void this.signal(payload as Sig));
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") void ch.track({ who: this.me, at: Date.now() });
    });
  }

  private presence() {
    if (!this.channel) return;
    const st = this.channel.presenceState() as Record<string, unknown[]>;
    const other = (st[this.me === "host" ? "guest" : "host"]?.length ?? 0) > 0;
    const was = this.state.other;
    this.set({ other });
    if (other && !was) {
      if (this.lostTimer) { clearTimeout(this.lostTimer); this.lostTimer = null; }
      if (this.me === "host" && this.state.conn !== "open") void this.connect();
      if (this.me === "guest" && this.state.conn !== "open") this.send0({ kind: "hello" });
    }
    if (!other && was && this.state.conn === "open") {
      // kurz weg (Neuladen, Netzwechsel) ist noch kein Abbruch
      this.lostTimer = setTimeout(() => { if (!this.state.other) this.drop("lost"); }, LOST_AFTER_MS);
    }
  }

  private send0(s: Omit<Sig, "from" | "sid">) {
    void this.channel?.send({ type: "broadcast", event: "sig", payload: { ...s, from: this.me, sid: this.sid } satisfies Sig });
  }

  private newPc(): RTCPeerConnection {
    this.pc?.close();
    this.pending = [];
    const pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc = pc;
    pc.onicecandidate = (e) => { if (e.candidate) this.send0({ kind: "ice", data: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      if (pc.connectionState === "failed") this.drop(this.state.everOpen ? "lost" : "failed");
      if (pc.connectionState === "disconnected") {
        setTimeout(() => { if (pc === this.pc && pc.connectionState === "disconnected") this.drop("lost"); }, LOST_AFTER_MS);
      }
    };
    pc.ontrack = (e) => { this.stream = e.streams[0] ?? new MediaStream([e.track]); this.listeners.forEach((l) => l()); };
    pc.ondatachannel = (e) => this.useDc(e.channel);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (pc === this.pc && this.state.conn === "connecting") this.drop(this.state.everOpen ? "lost" : "failed"); }, CONNECT_TIMEOUT_MS);
    this.set({ conn: "connecting" });
    return pc;
  }

  private useDc(dc: RTCDataChannel) {
    dc.binaryType = "arraybuffer";
    dc.bufferedAmountLowThreshold = LOW_WATER;
    this.dc = dc;
    dc.onopen = () => { if (this.timer) clearTimeout(this.timer); this.set({ conn: "open", everOpen: true }); };
    dc.onclose = () => { if (dc === this.dc && !this.closed && this.state.conn === "open") this.drop("lost"); };
    dc.onmessage = (e) => {
      if (typeof e.data === "string") {
        try { const m = JSON.parse(e.data) as Msg; if (m.t !== "pos" && m.t !== "state") dbg(this.me, "msg", m.t); this.onMsg.forEach((f) => f(m)); } catch { /* fremde Nachricht ignorieren */ }
      } else this.onBin.forEach((f) => f(e.data as ArrayBuffer));
    };
  }

  /** Host: Verbindung aufbauen (auch für „Reconnect“) */
  async connect() {
    if (this.me !== "host" || this.closed) return;
    // Anwesenheit und „hello“ kommen oft gleichzeitig: nicht zweimal hintereinander neu anfangen
    if (this.state.conn === "connecting" && Date.now() - this.lastConnect < 2000) return;
    this.lastConnect = Date.now();
    this.sid = crypto.randomUUID();
    const pc = this.newPc();
    this.useDc(pc.createDataChannel("mix", { ordered: true }));
    this.audio = pc.addTransceiver("audio", { direction: "sendonly" }).sender;
    if (this.track) await this.audio.replaceTrack(this.track);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.send0({ kind: "offer", data: pc.localDescription?.toJSON() });
  }

  /** „Reconnect“ / „Try again“ von beiden Seiten */
  retry() {
    this.lastConnect = 0;
    if (this.me === "host") void this.connect();
    else { this.set({ conn: "connecting" }); this.send0({ kind: "hello" }); }
  }

  private async signal(s: Sig) {
    if (s.from === this.me || this.closed) return;
    dbg(this.me, "sig", s.kind, s.sid === this.sid ? "same" : "other");
    if (s.kind === "hello") { if (this.me === "host" && this.state.conn !== "open") await this.connect(); return; }
    if (s.kind === "offer" && this.me === "guest") {
      this.sid = s.sid;
      const pc = this.newPc();
      await pc.setRemoteDescription(s.data as RTCSessionDescriptionInit);
      for (const c of this.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.send0({ kind: "answer", data: pc.localDescription?.toJSON() });
      return;
    }
    if (s.sid !== this.sid || !this.pc) return;
    if (s.kind === "answer" && this.me === "host") {
      await this.pc.setRemoteDescription(s.data as RTCSessionDescriptionInit);
      for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
    }
    if (s.kind === "ice") {
      if (!this.pc.remoteDescription) this.pending.push(s.data as RTCIceCandidateInit);
      else await this.pc.addIceCandidate(s.data as RTCIceCandidateInit).catch(() => {});
    }
  }

  private drop(conn: "lost" | "failed") {
    if (this.timer) clearTimeout(this.timer);
    this.dc = null;
    this.pc?.close();
    this.pc = null;
    this.stream = null;
    this.set({ conn });
  }

  /** Host: laufenden Mix als Audiostrom zum Gast (Variante A, PO 10.12.) */
  async setAudio(track: MediaStreamTrack | null) {
    this.track = track;
    if (this.audio) await this.audio.replaceTrack(track);
  }

  get open() { return this.state.conn === "open" && this.dc?.readyState === "open"; }

  send(m: Msg) {
    if (m.t !== "pos" && m.t !== "state") dbg(this.me, "send", m.t, this.open ? "" : "(closed, dropped)");
    if (this.open) this.dc!.send(JSON.stringify(m));
  }

  /** Binärdaten mit Gegendruck (der Kanal puffert sonst unbegrenzt) */
  async sendBinary(buf: ArrayBuffer) {
    const dc = this.dc;
    if (!dc || dc.readyState !== "open") throw new Error("closed");
    if (dc.bufferedAmount > LOW_WATER * 4) await new Promise<void>((r) => { dc.onbufferedamountlow = () => { dc.onbufferedamountlow = null; r(); }; });
    dc.send(buf);
  }

  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.lostTimer) clearTimeout(this.lostTimer);
    this.pc?.close();
    void this.channel?.unsubscribe();
  }
}
