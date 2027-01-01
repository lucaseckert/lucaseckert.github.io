// Quiet underwater sound, made in the browser: a low rush of water, a few bubbles and soft notes
const NOTES = [0, 3, 5, 7, 10, 12, 15, 17];

export const makeSound = () => {
  let audio, out, rush, echo, on = true, next = { bubble: 0, note: 0 };

  const start = () => {
    audio = new AudioContext();
    out = audio.createGain();
    out.gain.value = 0;
    out.connect(audio.destination);

    const noise = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate), d = noise.getChannelData(0);
    for (let i = 0, v = 0; i < d.length; i++) { v = (v + (Math.random() * 2 - 1) * 0.02) / 1.02; d[i] = v * 3.5 * Math.min(1, i / 4000, (d.length - i) / 4000); }
    const water = (cutoff, level) => {
      const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
      Object.assign(source, { buffer: noise, loop: true });
      source.playbackRate.value = cutoff > 300 ? 1.3 : 0.7;
      filter.type = "lowpass";
      filter.frequency.value = cutoff;
      gain.gain.value = level;
      source.connect(filter).connect(gain).connect(out);
      source.start();
      return gain;
    };
    water(170, 0.5);
    rush = water(620, 0);

    // A fading echo that makes the notes sound far away
    echo = audio.createDelay(2);
    const back = audio.createGain(), soft = audio.createBiquadFilter();
    echo.delayTime.value = 0.47;
    back.gain.value = 0.55;
    soft.frequency.value = 1100;
    echo.connect(soft).connect(back).connect(echo);
    soft.connect(out);
    next = { bubble: audio.currentTime + 1, note: audio.currentTime + 3 };
  };

  const tone = (at, from, to, long, level, far) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + Math.min(0.04, long / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(out);
    if (far) g.connect(echo);
    o.start(at);
    o.stop(at + long + 0.05);
  };
  const level = () => out?.gain.setTargetAtTime(on && !document.hidden ? 0.7 : 0, audio.currentTime, 0.3);
  document.addEventListener("visibilitychange", level);

  return {
    // Browsers only allow sound after a key press or click
    wake() { if (!audio && on) { start(); level(); } if (audio?.state === "suspended") audio.resume(); },
    toggle() { on = !on; if (on) this.wake(); level(); return on; },
    eat() { if (audio && on) { const f = 440 * 2 ** (NOTES[Math.floor(Math.random() * NOTES.length)] / 12); tone(audio.currentTime, f, f, 1.2, 0.07, true); } },
    update(speed) {
      if (!audio || !on) return;
      const now = audio.currentTime;
      rush.gain.setTargetAtTime(Math.min(1, speed / 7) ** 1.5 * 0.5, now, 0.2);
      if (now > next.bubble) {
        for (let i = 0, t = now; i < 1 + Math.random() * 4; i++, t += 0.07 + Math.random() * 0.12) { const f = 400 + Math.random() * 700; tone(t, f, f * 1.8, 0.07, 0.035); }
        next.bubble = now + 2 + Math.random() * 7;
      }
      if (now > next.note) {
        const f = 220 * 2 ** (NOTES[Math.floor(Math.random() * NOTES.length)] / 12);
        tone(now, f, f, 4, 0.045, true);
        if (Math.random() < 0.5) tone(now + 0.3, f * 1.5, f * 1.5, 4, 0.025, true);
        next.note = now + 3 + Math.random() * 6;
      }
    },
  };
};
