(function (global) {
  'use strict';

  const TIME_SIGNATURES = {
    '2/4': { beatsPerBar: 2, secondaryAccentBeat: -1, label: '2/4' },
    '3/4': { beatsPerBar: 3, secondaryAccentBeat: -1, label: '3/4' },
    '4/4': { beatsPerBar: 4, secondaryAccentBeat: -1, label: '4/4' },
    '6/8': { beatsPerBar: 6, secondaryAccentBeat: 3, label: '6/8' }
  };

  const TIMBRE_LABELS = {
    clave: '清脆响棒',
    cowbell: '明亮牛铃',
    bell: '高穿透铃音',
    woodblock: '木鱼',
    click: '电子滴答',
    rimshot: '军鼓边击',
    hihat: '踩镲',
    sub: '低音闷拍'
  };

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  class BassAudioEngine {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
      this.metroBus = null;

      // Metronome state
      this.isRunning = false;
      this.bpm = 80;
      this.timeSignature = '4/4';
      this.timbre = 'clave';
      this.accentFirst = true;
      this.volume = 0.85;

      // Lookahead scheduler parameters (Chris Wilson pattern)
      this.lookaheadMs = 25;
      this.scheduleAheadSec = 0.1;
      this.timerId = null;
      this.nextNoteTime = 0;
      this.currentBeatInBar = 0;
      this.totalBeatCount = 0;

      // Listeners for beat events (UI + Fretboard sync)
      this.onBeatCallback = null;

      // Active preview bass pluck voice (for smooth voice-stealing on rapid taps)
      this.activePluck = null;

      // Active tuner sustain node
      this.sustainNodes = null;
      this.sustainMidi = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this._createNoiseBuffer(this.ctx);
        this.metroBus = this._createMetroLoudnessBus(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return this.ctx;
    }

    /**
     * Soft-saturation loudness bus so crisp high-volume metronome clicks
     * cut clearly through bass guitar frequencies without digital clipping.
     */
    _createMetroLoudnessBus(ctx) {
      const preGain = ctx.createGain();
      preGain.gain.value = 1.35;

      const shaper = ctx.createWaveShaper();
      const samples = 1024;
      const curve = new Float32Array(samples);
      const drive = 1.55;
      const norm = Math.tanh(drive);
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / (samples - 1) - 1;
        curve[i] = Math.tanh(x * drive) / norm;
      }
      shaper.curve = curve;
      shaper.oversample = '2x';

      preGain.connect(shaper);
      shaper.connect(ctx.destination);
      return preGain;
    }

    unlock() {
      const ctx = this.ensureContext();
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      } catch (_) {
        // Ignore unlock errors on desktop browsers
      }
    }

    _createNoiseBuffer(ctx) {
      const length = Math.floor(ctx.sampleRate * 0.25);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    getTimeSigInfo() {
      return TIME_SIGNATURES[this.timeSignature] || TIME_SIGNATURES['4/4'];
    }

    setBpm(bpm) {
      const clamped = Math.max(30, Math.min(240, Math.round(bpm)));
      this.bpm = clamped;
      return clamped;
    }

    setTimeSignature(ts) {
      if (TIME_SIGNATURES[ts]) {
        this.timeSignature = ts;
        if (this.currentBeatInBar >= TIME_SIGNATURES[ts].beatsPerBar) {
          this.currentBeatInBar = 0;
        }
      }
    }

    setTimbre(timbre) {
      if (TIMBRE_LABELS[timbre]) {
        this.timbre = timbre;
      }
    }

    setAccentFirst(enabled) {
      this.accentFirst = Boolean(enabled);
    }

    setVolume(vol0to1) {
      this.volume = Math.max(0, Math.min(1, vol0to1));
    }

    startMetronome() {
      if (this.isRunning) return;
      const ctx = this.ensureContext();
      this.isRunning = true;
      this.currentBeatInBar = 0;
      this.totalBeatCount = 0;
      this.nextNoteTime = ctx.currentTime + 0.04;

      this.timerId = global.setInterval(() => this._scheduler(), this.lookaheadMs);
    }

    stopMetronome() {
      if (!this.isRunning) return;
      this.isRunning = false;
      if (this.timerId !== null) {
        global.clearInterval(this.timerId);
        this.timerId = null;
      }
      this.currentBeatInBar = 0;
      this.totalBeatCount = 0;
    }

    _scheduler() {
      if (!this.isRunning || !this.ctx) return;
      while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadSec) {
        const beatInBar = this.currentBeatInBar;
        const beatTotal = this.totalBeatCount;
        const time = this.nextNoteTime;
        const tsInfo = this.getTimeSigInfo();

        let accentLevel = 0; // 0 = normal, 1 = secondary, 2 = strong beat 1
        if (beatInBar === 0 && this.accentFirst) {
          accentLevel = 2;
        } else if (beatInBar === tsInfo.secondaryAccentBeat && this.accentFirst) {
          accentLevel = 1;
        }

        this._scheduleClickSound(time, accentLevel);

        // Schedule UI / fretboard callback synced closely to actual audio time
        const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
        if (typeof this.onBeatCallback === 'function') {
          global.setTimeout(() => {
            if (!this.isRunning) return;
            this.onBeatCallback({
              beatInBar,
              beatsPerBar: tsInfo.beatsPerBar,
              totalBeatCount: beatTotal,
              accentLevel
            });
          }, delayMs);
        }

        // Advance beat clock
        const secondsPerBeat = 60.0 / this.bpm;
        this.nextNoteTime += secondsPerBeat;
        this.currentBeatInBar = (this.currentBeatInBar + 1) % tsInfo.beatsPerBar;
        this.totalBeatCount += 1;
      }
    }

    previewClick() {
      const ctx = this.ensureContext();
      this._scheduleClickSound(ctx.currentTime + 0.01, 2);
    }

    _scheduleClickSound(time, accentLevel) {
      const ctx = this.ctx;
      if (!ctx || this.volume <= 0.001) return;
      const out = this.metroBus || ctx.destination;

      const gainScale = this.volume * (accentLevel === 2 ? 1.0 : accentLevel === 1 ? 0.8 : 0.66);

      switch (this.timbre) {
        case 'clave':
          this._synthClave(ctx, out, time, accentLevel, gainScale);
          break;
        case 'cowbell':
          this._synthCowbell(ctx, out, time, accentLevel, gainScale);
          break;
        case 'bell':
          this._synthCrystalBell(ctx, out, time, accentLevel, gainScale);
          break;
        case 'woodblock':
          this._synthWoodblock(ctx, out, time, accentLevel, gainScale);
          break;
        case 'click':
          this._synthDigitalClick(ctx, out, time, accentLevel, gainScale);
          break;
        case 'rimshot':
          this._synthRimshot(ctx, out, time, accentLevel, gainScale);
          break;
        case 'hihat':
          this._synthHiHat(ctx, out, time, accentLevel, gainScale);
          break;
        case 'sub':
          this._synthSubThump(ctx, out, time, accentLevel, gainScale);
          break;
        default:
          this._synthClave(ctx, out, time, accentLevel, gainScale);
      }
    }

    /**
     * Bright, high-volume rosewood clave with crisp 2.4kHz projection
     * that cuts effortlessly through low-end bass frequencies.
     */
    _synthClave(ctx, out, time, accentLevel, vol) {
      const mainFreq = accentLevel === 2 ? 2520 : accentLevel === 1 ? 2220 : 1980;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const peak = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(mainFreq * 1.12, time);
      osc1.frequency.exponentialRampToValueAtTime(mainFreq, time + 0.008);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(mainFreq * 2.15, time);

      peak.type = 'peaking';
      peak.frequency.setValueAtTime(mainFreq, time);
      peak.Q.setValueAtTime(3.5, time);
      peak.gain.setValueAtTime(6.0, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol * 1.15, time + 0.0018);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

      osc1.connect(peak);
      osc2.connect(peak);
      peak.connect(gain);
      gain.connect(out);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + 0.06);
      osc2.stop(time + 0.06);
    }

    /**
     * Classic bright studio cowbell (dual metallic partials + sharp stick attack).
     */
    _synthCowbell(ctx, out, time, accentLevel, vol) {
      const f1 = accentLevel === 2 ? 650 : accentLevel === 1 ? 595 : 555;
      const f2 = f1 * 1.49;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'square';
      osc2.type = 'square';
      osc1.frequency.setValueAtTime(f1, time);
      osc2.frequency.setValueAtTime(f2, time);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f2 * 1.18, time);
      bp.Q.setValueAtTime(2.2, time);

      const decay = accentLevel === 2 ? 0.115 : 0.075;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol * 1.1, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(vol * 0.35, time + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

      osc1.connect(bp);
      osc2.connect(bp);
      bp.connect(gain);
      gain.connect(out);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + decay + 0.01);
      osc2.stop(time + decay + 0.01);
    }

    /**
     * High-penetration crystal bell / triangle ping (2.1kHz - 3.9kHz ear sensitivity peak).
     */
    _synthCrystalBell(ctx, out, time, accentLevel, vol) {
      const base = accentLevel === 2 ? 2637 : accentLevel === 1 ? 2349 : 2093;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      const master = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(base, time);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(base * 1.5, time);

      g1.gain.value = 0.85;
      g2.gain.value = 0.45;

      const decay = accentLevel === 2 ? 0.12 : 0.08;
      master.gain.setValueAtTime(0.0001, time);
      master.gain.linearRampToValueAtTime(vol * 1.05, time + 0.0015);
      master.gain.exponentialRampToValueAtTime(0.0001, time + decay);

      osc1.connect(g1);
      osc2.connect(g2);
      g1.connect(master);
      g2.connect(master);
      master.connect(out);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + decay + 0.01);
      osc2.stop(time + decay + 0.01);
    }

    _synthWoodblock(ctx, out, time, accentLevel, vol) {
      const baseFreq = accentLevel === 2 ? 1050 : accentLevel === 1 ? 860 : 720;

      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, time);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, time + 0.045);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(baseFreq * 2.4, time);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(baseFreq * 1.15, time);
      filter.Q.setValueAtTime(3.2, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol * 0.98, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(out);

      osc.start(time);
      osc2.start(time);
      osc.stop(time + 0.06);
      osc2.stop(time + 0.06);
    }

    _synthDigitalClick(ctx, out, time, accentLevel, vol) {
      const freq = accentLevel === 2 ? 1860 : accentLevel === 1 ? 1420 : 1140;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol * 0.92, time + 0.0018);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

      osc.connect(gain);
      gain.connect(out);

      osc.start(time);
      osc.stop(time + 0.05);
    }

    _synthRimshot(ctx, out, time, accentLevel, vol) {
      // Short resonant body + crisp noise transient
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      const bodyFreq = accentLevel === 2 ? 520 : 370;
      osc.frequency.setValueAtTime(bodyFreq, time);
      osc.frequency.exponentialRampToValueAtTime(bodyFreq * 0.48, time + 0.035);

      oscGain.gain.setValueAtTime(vol * 0.78, time);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

      osc.connect(oscGain);
      oscGain.connect(out);
      osc.start(time);
      osc.stop(time + 0.05);

      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(accentLevel === 2 ? 2750 : 2050, time);
        hp.Q.setValueAtTime(1.8, time);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(vol * 0.9, time);
        nGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);

        noise.connect(hp);
        hp.connect(nGain);
        nGain.connect(out);
        noise.start(time);
        noise.stop(time + 0.042);
      }
    }

    _synthHiHat(ctx, out, time, accentLevel, vol) {
      if (!this.noiseBuffer) return;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(accentLevel === 2 ? 5800 : 7400, time);

      const gain = ctx.createGain();
      const decay = accentLevel === 2 ? 0.1 : 0.05;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol * 0.82, time + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

      noise.connect(hp);
      hp.connect(gain);
      gain.connect(out);

      noise.start(time);
      noise.stop(time + decay + 0.01);
    }

    _synthSubThump(ctx, out, time, accentLevel, vol) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const startF = accentLevel === 2 ? 190 : 135;
      const endF = accentLevel === 2 ? 62 : 52;

      osc.frequency.setValueAtTime(startF, time);
      osc.frequency.exponentialRampToValueAtTime(endF, time + 0.07);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(vol * 0.98, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.095);

      osc.connect(gain);
      gain.connect(out);

      osc.start(time);
      osc.stop(time + 0.1);
    }

    /**
     * Warm electric bass pluck synth with natural long sustain and harmonics
     * so low E1 (41.2Hz) remains full and clearly audible for ear-matching.
     */
    playBassNote(midi, durationSec = 2.8) {
      const ctx = this.ensureContext();
      const now = ctx.currentTime + 0.005;
      const freq = midiToFreq(midi);
      const dur = Math.max(0.8, durationSec);

      // Gently release any previous preview pluck so rapid taps never get muddy
      if (this.activePluck) {
        const prev = this.activePluck;
        this.activePluck = null;
        try {
          prev.masterGain.gain.cancelScheduledValues(now);
          prev.masterGain.gain.setValueAtTime(Math.max(0.0001, prev.masterGain.gain.value), now);
          prev.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
          const killAt = now + 0.065;
          prev.oscFund.stop(killAt);
          prev.oscHarm.stop(killAt);
          prev.oscOct.stop(killAt);
        } catch (_) {
          // Ignore already stopped oscillators
        }
      }

      const masterGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      // Warm low-pass filter envelope: crisp initial pluck settling into rich harmonic body
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(1.6, now);
      filter.frequency.setValueAtTime(Math.min(2100, freq * 9), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 3.8), now + 0.55);

      // Fundamental + warm sawtooth + octave harmonics
      const oscFund = ctx.createOscillator();
      oscFund.type = 'triangle';
      oscFund.frequency.setValueAtTime(freq, now);

      const oscHarm = ctx.createOscillator();
      oscHarm.type = 'sawtooth';
      oscHarm.frequency.setValueAtTime(freq, now);

      const oscOct = ctx.createOscillator();
      oscOct.type = 'sine';
      oscOct.frequency.setValueAtTime(freq * 2, now);

      const fundGain = ctx.createGain();
      fundGain.gain.value = 0.62;
      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.3;
      const octGain = ctx.createGain();
      octGain.gain.value = 0.28;

      // Realistic electric bass envelope: pluck transient -> long singing sustain plateau -> smooth decay
      const sustainEnd = now + dur * 0.76;
      masterGain.gain.setValueAtTime(0.0001, now);
      masterGain.gain.linearRampToValueAtTime(0.64, now + 0.014);
      masterGain.gain.exponentialRampToValueAtTime(0.46, now + 0.28);
      masterGain.gain.linearRampToValueAtTime(0.26, sustainEnd);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      oscFund.connect(fundGain);
      oscHarm.connect(harmGain);
      oscOct.connect(octGain);

      fundGain.connect(filter);
      harmGain.connect(filter);
      octGain.connect(filter);

      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      oscFund.start(now);
      oscHarm.start(now);
      oscOct.start(now);

      const stopAt = now + dur + 0.05;
      oscFund.stop(stopAt);
      oscHarm.stop(stopAt);
      oscOct.stop(stopAt);

      const voice = { oscFund, oscHarm, oscOct, masterGain };
      this.activePluck = voice;
      oscFund.onended = () => {
        if (this.activePluck === voice) {
          this.activePluck = null;
        }
      };
    }

    /**
     * Continuous reference tone for open-string bass tuning.
     */
    toggleTunerTone(midi, sustain = true) {
      if (!sustain) {
        this.stopTunerTone();
        this.playBassNote(midi, 3.2);
        return null;
      }

      if (this.sustainMidi === midi) {
        this.stopTunerTone();
        return null;
      }

      this.stopTunerTone();
      const ctx = this.ensureContext();
      const now = ctx.currentTime + 0.01;
      const freq = midiToFreq(midi);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, now);
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(freq * 2, now);

      const g1 = ctx.createGain(); g1.gain.value = 0.55;
      const g2 = ctx.createGain(); g2.gain.value = 0.22;
      const g3 = ctx.createGain(); g3.gain.value = 0.28;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(320, freq * 4.5), now);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(0.36, now + 0.08);

      osc1.connect(g1); osc2.connect(g2); osc3.connect(g3);
      g1.connect(filter); g2.connect(filter); g3.connect(filter);
      filter.connect(master);
      master.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc3.start(now);

      this.sustainNodes = { osc1, osc2, osc3, master };
      this.sustainMidi = midi;
      return midi;
    }

    stopTunerTone() {
      if (!this.sustainNodes || !this.ctx) {
        this.sustainNodes = null;
        this.sustainMidi = null;
        return;
      }
      const now = this.ctx.currentTime;
      const { osc1, osc2, osc3, master } = this.sustainNodes;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        osc1.stop(now + 0.1);
        osc2.stop(now + 0.1);
        osc3.stop(now + 0.1);
      } catch (_) {
        // Ignore already stopped oscillators
      }
      this.sustainNodes = null;
      this.sustainMidi = null;
    }

    /**
     * Play a short cheerful major-triad bass-chime when completing a daily check-in.
     */
    playCheckinFanfare() {
      const ctx = this.ensureContext();
      const now = ctx.currentTime + 0.02;
      // C4 - E4 - G4 - C5 bright pluck arpeggio
      const notes = [60, 64, 67, 72];
      notes.forEach((midi, idx) => {
        const start = now + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midi), start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.24, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.4);
      });
    }
  }

  global.BassAudio = {
    BassAudioEngine,
    TIME_SIGNATURES,
    TIMBRE_LABELS,
    midiToFreq
  };
})(window);
