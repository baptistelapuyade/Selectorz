// Synthetische Testtracks für den Automix (kein echtes Audio im Repo): Kick mit betonter Eins, Hi-Hat, Bass ab der Mitte.
export function wav(bpm: number, bars: number, seed = 1, rate = 22050): Buffer {
  const beat = 60 / bpm, n = Math.round(bars * 4 * beat * rate);
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate, b = t / beat, ph = b - Math.floor(b), tb = ph * beat;
    const one = Math.floor(b) % 4 === 0, bar = Math.floor(b / 4);
    let v = Math.sin(2 * Math.PI * (55 + 80 * Math.exp(-tb * 30)) * tb) * Math.exp(-tb * 9) * (one ? 1 : 0.55);
    if (one) v += Math.sin(2 * Math.PI * 330 * tb) * Math.exp(-tb * 14) * 0.35;
    if (one && bar % 8 === 0) v += ((Math.sin(i * 78.233) * 12345.678) % 1) * Math.exp(-tb * 4) * 0.4;
    const hp = ((b + 0.5) % 1) * beat;
    v += ((Math.sin(i * 12.9898 * seed) * 43758.5453) % 1) * Math.exp(-hp * 60) * 0.15;
    if (b > bars * 2) v += Math.sin(2 * Math.PI * (41 + seed) * t) * 0.25 * (ph > 0.5 ? 1 : 0.3);
    data[i] = Math.max(-1, Math.min(1, v * 0.7)) * 32767;
  }
  const buf = Buffer.alloc(44 + data.length * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + data.length * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(data.length * 2, 40);
  Buffer.from(data.buffer).copy(buf, 44);
  return buf;
}
