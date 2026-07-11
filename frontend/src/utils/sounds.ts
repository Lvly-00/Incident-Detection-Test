let audioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  return audioCtx;
}

function beep(frequency: number, duration: number, volume: number, startTime: number) {
  const ctx = getAudioCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(volume, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

export function playAlertSound(severity: string) {
  const ctx = getAudioCtx();
  if (ctx.state === "suspended") {
    ctx.resume();
  }
  const now = ctx.currentTime;

  switch (severity) {
    case "Critical":
      beep(880, 0.15, 0.3, now);
      beep(880, 0.15, 0.3, now + 0.25);
      beep(880, 0.15, 0.3, now + 0.5);
      beep(660, 0.3, 0.25, now + 0.8);
      break;
    case "High":
      beep(660, 0.15, 0.25, now);
      beep(660, 0.15, 0.25, now + 0.3);
      break;
    case "Medium":
      beep(440, 0.2, 0.2, now);
      break;
    default:
      beep(330, 0.15, 0.12, now);
      break;
  }
}
