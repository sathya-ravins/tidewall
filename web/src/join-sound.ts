let context: AudioContext | null = null;

/**
 * Plays a short rising two-note chirp. Browsers only allow audio after the
 * person has interacted with the page, so the first call may be silent.
 */
export function playJoinSound(): void {
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  const start = context.currentTime;
  for (const [offset, frequency] of [
    [0, 660],
    [0.09, 990],
  ] as const) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.06, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.12);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start + offset);
    oscillator.stop(start + offset + 0.13);
  }
}
