// Every cue is synthesized with Web Audio, so the game ships without sound files.
// The context starts on the first user gesture, as browsers require.
export type Cue =
  | "click"
  | "hover"
  | "card"
  | "deal"
  | "coin"
  | "coins"
  | "spend"
  | "worker"
  | "whoosh"
  | "turn"
  | "pass"
  | "clear"
  | "slash"
  | "revolution"
  | "magic"
  | "out"
  | "fanfare"
  | "victory"
  | "defeat"
  | "select";

const storageKey = "placement-tycoon:sound";
let context: AudioContext | null = null,
  master: GainNode | null = null,
  noiseBuffer: AudioBuffer | null = null;
let enabled = readSetting();
const lastPlayed = new Map<Cue, number>();

function readSetting() {
  try {
    return localStorage.getItem(storageKey) !== "off";
  } catch {
    return true;
  }
}
export function soundEnabled() {
  return enabled;
}
export function setSoundEnabled(value: boolean) {
  enabled = value;
  try {
    localStorage.setItem(storageKey, value ? "on" : "off");
  } catch {
    // Private browsing can refuse storage. The choice still applies to this visit.
  }
  if (master && context) master.gain.setTargetAtTime(value ? 0.55 : 0, context.currentTime, 0.02);
}
// Call from an input handler. Later cues reuse the running context.
export function unlockAudio() {
  if (!context) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      context = new Ctor();
    } catch {
      return;
    }
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    master = context.createGain();
    master.gain.value = enabled ? 0.55 : 0;
    master.connect(compressor).connect(context.destination);
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (context.state === "suspended") void context.resume().catch(() => {});
}
interface Tone {
  freq: number;
  to?: number;
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  decay?: number;
  at?: number;
  detune?: number;
  filter?: number;
}
function tone(t: Tone) {
  if (!context || !master) return;
  const start = context.currentTime + (t.at ?? 0),
    attack = t.attack ?? 0.004,
    decay = t.decay ?? 0.2;
  const osc = context.createOscillator(),
    amp = context.createGain();
  osc.type = t.type ?? "sine";
  osc.frequency.setValueAtTime(t.freq, start);
  if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to, start + attack + decay);
  if (t.detune) osc.detune.value = t.detune;
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(t.gain ?? 0.2, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  let node: AudioNode = osc;
  if (t.filter) {
    const lp = context.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = t.filter;
    node = node.connect(lp);
  }
  node.connect(amp).connect(master);
  osc.start(start);
  osc.stop(start + attack + decay + 0.05);
}
interface Noise {
  type?: BiquadFilterType;
  freq: number;
  to?: number;
  q?: number;
  gain?: number;
  attack?: number;
  decay?: number;
  at?: number;
}
function noise(n: Noise) {
  if (!context || !master || !noiseBuffer) return;
  const start = context.currentTime + (n.at ?? 0),
    attack = n.attack ?? 0.003,
    decay = n.decay ?? 0.1;
  const src = context.createBufferSource(),
    filter = context.createBiquadFilter(),
    amp = context.createGain();
  src.buffer = noiseBuffer;
  src.loop = true;
  filter.type = n.type ?? "bandpass";
  filter.frequency.setValueAtTime(n.freq, start);
  if (n.to) filter.frequency.exponentialRampToValueAtTime(n.to, start + attack + decay);
  filter.Q.value = n.q ?? 1;
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(n.gain ?? 0.3, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  src.connect(filter).connect(amp).connect(master);
  src.start(start, Math.random() * 0.5);
  src.stop(start + attack + decay + 0.05);
}
const notes = (root: number, steps: number[]) => steps.map((s) => root * 2 ** (s / 12));

// Repeated cues inside the same frame merge, so a burst of events does not clip.
export function play(cue: Cue, delay = 0) {
  if (!enabled || !context || context.state !== "running") return;
  const now = performance.now() + delay * 1000;
  const spacing = cue === "coin" || cue === "card" || cue === "deal" ? 28 : 60;
  if (Math.abs(now - (lastPlayed.get(cue) ?? -1e9)) < spacing) return;
  lastPlayed.set(cue, now);
  const at = delay;
  switch (cue) {
    case "click":
      tone({ freq: 1320, to: 880, decay: 0.05, gain: 0.12, at });
      noise({ freq: 4200, q: 2, decay: 0.02, gain: 0.05, at });
      break;
    case "hover":
      tone({ freq: 2100, decay: 0.03, gain: 0.025, at });
      break;
    case "select":
      tone({ freq: 660, to: 990, decay: 0.07, gain: 0.08, type: "triangle", at });
      noise({ freq: 3000, q: 1.4, decay: 0.03, gain: 0.08, at });
      break;
    case "card":
      noise({ freq: 2400, q: 0.9, decay: 0.07, gain: 0.32, at });
      tone({ freq: 150, to: 70, decay: 0.08, gain: 0.22, at });
      break;
    case "deal":
      noise({ type: "highpass", freq: 2600, to: 5200, decay: 0.05, gain: 0.16, at });
      break;
    case "coin":
      for (const [f, g] of [
        [1960, 0.09],
        [2950, 0.05],
        [4300, 0.025],
      ])
        tone({ freq: f, decay: 0.32, gain: g, at });
      tone({ freq: 2320, decay: 0.2, gain: 0.05, at: at + 0.045 });
      break;
    case "coins":
      for (let i = 0; i < 6; i++) {
        const f = 1800 + Math.random() * 900;
        tone({ freq: f, decay: 0.25, gain: 0.06, at: at + i * 0.055 + Math.random() * 0.02 });
        tone({ freq: f * 1.51, decay: 0.18, gain: 0.03, at: at + i * 0.055 });
      }
      break;
    case "spend":
      tone({ freq: 1400, to: 900, decay: 0.12, gain: 0.05, at });
      tone({ freq: 2100, to: 1300, decay: 0.1, gain: 0.03, at: at + 0.04 });
      break;
    case "worker":
      tone({ freq: 240, to: 110, decay: 0.09, gain: 0.3, type: "triangle", at });
      noise({ freq: 900, q: 3, decay: 0.05, gain: 0.18, at });
      tone({ freq: 520, to: 300, decay: 0.05, gain: 0.08, at: at + 0.09 });
      break;
    case "whoosh":
      noise({ freq: 280, to: 2400, q: 1.2, attack: 0.18, decay: 0.32, gain: 0.22, at });
      tone({ freq: 196, decay: 0.7, gain: 0.05, attack: 0.08, type: "triangle", at: at + 0.12 });
      tone({ freq: 294, decay: 0.7, gain: 0.04, attack: 0.08, type: "triangle", at: at + 0.12 });
      break;
    case "turn":
      notes(784, [0, 7, 12]).forEach((f, i) =>
        tone({ freq: f, decay: 0.45, gain: 0.07, at: at + i * 0.07 }),
      );
      break;
    case "pass":
      tone({ freq: 392, decay: 0.12, gain: 0.07, type: "triangle", at });
      tone({ freq: 294, decay: 0.2, gain: 0.07, type: "triangle", at: at + 0.09 });
      break;
    case "clear":
      noise({ freq: 3600, to: 500, q: 0.8, attack: 0.02, decay: 0.38, gain: 0.2, at });
      break;
    case "slash":
      noise({ type: "highpass", freq: 7000, to: 900, attack: 0.01, decay: 0.22, gain: 0.35, at });
      notes(523, [0, 4, 7, 12, 16]).forEach((f, i) =>
        tone({ freq: f, decay: 0.5, gain: 0.06, type: "triangle", at: at + 0.12 + i * 0.03 }),
      );
      break;
    case "revolution":
      tone({ freq: 90, to: 38, decay: 1.2, gain: 0.5, at });
      noise({ type: "lowpass", freq: 600, to: 120, attack: 0.01, decay: 0.9, gain: 0.35, at });
      noise({ freq: 300, to: 4000, q: 1, attack: 0.4, decay: 0.3, gain: 0.18, at: at + 0.15 });
      notes(220, [0, 3, 7, 12]).forEach((f, i) =>
        tone({
          freq: f,
          decay: 0.9,
          gain: 0.07,
          type: "sawtooth",
          filter: 1400,
          at: at + 0.5 + i * 0.08,
        }),
      );
      break;
    case "magic":
      notes(880, [0, 4, 7, 11, 14]).forEach((f, i) =>
        tone({ freq: f, decay: 0.35, gain: 0.05, at: at + i * 0.045 }),
      );
      noise({ type: "highpass", freq: 6000, decay: 0.3, gain: 0.06, at });
      break;
    case "out":
      notes(523, [0, 4, 7, 12]).forEach((f, i) =>
        tone({ freq: f, decay: 0.4, gain: 0.08, type: "triangle", at: at + i * 0.09 }),
      );
      break;
    case "fanfare":
      notes(392, [0, 4, 7]).forEach((f, i) =>
        tone({
          freq: f,
          decay: 0.18,
          gain: 0.09,
          type: "sawtooth",
          filter: 2200,
          at: at + i * 0.11,
        }),
      );
      notes(392, [12, 16, 19]).forEach((f) =>
        tone({
          freq: f,
          attack: 0.02,
          decay: 1.1,
          gain: 0.06,
          type: "sawtooth",
          filter: 2600,
          at: at + 0.36,
        }),
      );
      break;
    case "victory":
      notes(523, [0, 4, 7, 12, 7, 12, 16]).forEach((f, i) =>
        tone({
          freq: f,
          decay: 0.24,
          gain: 0.08,
          type: "sawtooth",
          filter: 2400,
          at: at + i * 0.1,
        }),
      );
      notes(523, [0, 7, 12, 16, 19]).forEach((f) =>
        tone({
          freq: f,
          attack: 0.03,
          decay: 1.8,
          gain: 0.05,
          type: "sawtooth",
          filter: 3000,
          at: at + 0.72,
        }),
      );
      break;
    case "defeat":
      notes(392, [0, -2, -5, -9]).forEach((f, i) =>
        tone({ freq: f, decay: 0.5, gain: 0.07, type: "triangle", at: at + i * 0.16 }),
      );
      break;
  }
}
