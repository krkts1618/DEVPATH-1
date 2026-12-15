/**
 * Zero-dependency Web Audio API procedural soundscape synthesizer for DevPath v2.
 * Supports: 'off' | 'brown_noise' | 'soft_rain' | 'forest_breeze'
 */

export const AMBIENT_MODES = [
  { id: 'off', label: 'Off' },
  { id: 'brown_noise', label: 'Brown Noise' },
  { id: 'soft_rain', label: 'Soft Rain' },
  { id: 'forest_breeze', label: 'Forest Breeze' },
];

export class AmbientSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeNodes = [];
    this.mode = 'off';
    this.volume = 0.45;
    this.cleanupTimer = null;
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => null);
    }

    return this.ctx;
  }

  clearPendingCleanup() {
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  teardownNodes() {
    for (const node of this.activeNodes) {
      try {
        if (typeof node.stop === 'function') {
          node.stop();
        }
      } catch {
        // Ignore already-stopped nodes
      }
      try {
        if (typeof node.disconnect === 'function') {
          node.disconnect();
        }
      } catch {
        // Ignore disconnect errors
      }
    }
    this.activeNodes = [];
  }

  createPinkNoiseBuffer(ctx, seconds = 6) {
    const bufferSize = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;

      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
        b6 = white * 0.115926;
        data[i] = Math.max(-1, Math.min(1, pink));
      }
    }
    return buffer;
  }

  buildBrownNoiseGraph(ctx) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);

    const trimGain = ctx.createGain();
    trimGain.gain.setValueAtTime(0.85, ctx.currentTime);

    if (typeof ctx.createScriptProcessor === 'function') {
      const processor = ctx.createScriptProcessor(4096, 1, 2);
      let lastOutL = 0;
      let lastOutR = 0;

      processor.onaudioprocess = (event) => {
        const outL = event.outputBuffer.getChannelData(0);
        const outR = event.outputBuffer.getChannelData(1);
        for (let i = 0; i < outL.length; i += 1) {
          const whiteL = Math.random() * 2 - 1;
          const whiteR = Math.random() * 2 - 1;
          lastOutL = (lastOutL + 0.02 * whiteL) / 1.02;
          lastOutR = (lastOutR + 0.02 * whiteR) / 1.02;
          outL[i] = Math.max(-1, Math.min(1, lastOutL * 3.2));
          outR[i] = Math.max(-1, Math.min(1, lastOutR * 3.2));
        }
      };

      processor.connect(filter);
      filter.connect(trimGain);
      trimGain.connect(this.masterGain);
      this.activeNodes.push(processor, filter, trimGain);
      return;
    }

    // Fallback looping Brownian buffer if ScriptProcessor is unavailable
    const bufferSize = ctx.sampleRate * 6;
    const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(filter);
    filter.connect(trimGain);
    trimGain.connect(this.masterGain);
    source.start();
    this.activeNodes.push(source, filter, trimGain);
  }

  buildSoftRainGraph(ctx) {
    const source = ctx.createBufferSource();
    source.buffer = this.createPinkNoiseBuffer(ctx, 8);
    source.loop = true;

    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(180, ctx.currentTime);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(650, ctx.currentTime);
    lowpass.Q.setValueAtTime(0.65, ctx.currentTime);

    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.75, ctx.currentTime);

    // Gentle 0.15Hz rain density LFO
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.15, ctx.currentTime);

    const lfoDepth = ctx.createGain();
    lfoDepth.gain.setValueAtTime(0.14, ctx.currentTime);

    const filterLfoDepth = ctx.createGain();
    filterLfoDepth.gain.setValueAtTime(110, ctx.currentTime);

    lfo.connect(lfoDepth);
    lfoDepth.connect(rainGain.gain);

    lfo.connect(filterLfoDepth);
    filterLfoDepth.connect(lowpass.frequency);

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(rainGain);
    rainGain.connect(this.masterGain);

    source.start();
    lfo.start();
    this.activeNodes.push(
      source,
      highpass,
      lowpass,
      rainGain,
      lfo,
      lfoDepth,
      filterLfoDepth
    );
  }

  buildForestBreezeGraph(ctx) {
    const source = ctx.createBufferSource();
    source.buffer = this.createPinkNoiseBuffer(ctx, 10);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(350, ctx.currentTime); // Swept 220Hz - 480Hz
    filter.Q.setValueAtTime(1.15, ctx.currentTime);

    const breezeGain = ctx.createGain();
    breezeGain.gain.setValueAtTime(0.85, ctx.currentTime);

    // Slow wind swell LFO modulating filter cutoff (350 ± 130 => 220Hz..480Hz)
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.11, ctx.currentTime);

    const lfoCutoffGain = ctx.createGain();
    lfoCutoffGain.gain.setValueAtTime(130, ctx.currentTime);

    const lfoAmpGain = ctx.createGain();
    lfoAmpGain.gain.setValueAtTime(0.18, ctx.currentTime);

    lfo.connect(lfoCutoffGain);
    lfoCutoffGain.connect(filter.frequency);

    lfo.connect(lfoAmpGain);
    lfoAmpGain.connect(breezeGain.gain);

    source.connect(filter);
    filter.connect(breezeGain);
    breezeGain.connect(this.masterGain);

    source.start();
    lfo.start();
    this.activeNodes.push(
      source,
      filter,
      breezeGain,
      lfo,
      lfoCutoffGain,
      lfoAmpGain
    );
  }

  setMode(nextMode) {
    const normalized = AMBIENT_MODES.some((m) => m.id === nextMode)
      ? nextMode
      : 'off';

    if (normalized === 'off') {
      this.stop();
      return;
    }

    if (this.mode === normalized && this.activeNodes.length > 0) {
      const ctx = this.ensureContext();
      if (ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(
          Math.max(0.0001, this.volume * 0.45),
          ctx.currentTime,
          0.12
        );
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.clearPendingCleanup();
    this.teardownNodes();
    this.mode = normalized;

    this.masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    if (normalized === 'brown_noise') {
      this.buildBrownNoiseGraph(ctx);
    } else if (normalized === 'soft_rain') {
      this.buildSoftRainGraph(ctx);
    } else if (normalized === 'forest_breeze') {
      this.buildForestBreezeGraph(ctx);
    }

    this.masterGain.gain.setTargetAtTime(
      Math.max(0.0001, this.volume * 0.45),
      ctx.currentTime,
      0.16
    );
  }

  setVolume(nextVolume) {
    const clamped = Math.max(0, Math.min(1, Number(nextVolume) || 0));
    this.volume = clamped;

    if (this.ctx && this.masterGain && this.mode !== 'off') {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0.0001, clamped * 0.45),
        this.ctx.currentTime,
        0.08
      );
    }
  }

  stop() {
    this.mode = 'off';
    if (!this.ctx || !this.masterGain) {
      this.teardownNodes();
      return;
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    this.clearPendingCleanup();
    this.cleanupTimer = setTimeout(() => {
      this.teardownNodes();
      this.cleanupTimer = null;
    }, 320);
  }

  getState() {
    return {
      mode: this.mode,
      volume: this.volume,
    };
  }
}

export const ambientAudio = new AmbientSoundEngine();
export default ambientAudio;
