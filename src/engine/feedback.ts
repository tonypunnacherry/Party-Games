let audioContext: AudioContext | undefined;

export async function prepareLocalFeedback(): Promise<void> {
  if (typeof window.AudioContext !== 'function') return;
  audioContext ??= new window.AudioContext();
  if (audioContext.state === 'suspended') await audioContext.resume();
}

export function playLocalFeedback(): void {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(45);
  if (typeof window.AudioContext !== 'function') return;

  audioContext ??= new window.AudioContext();
  if (audioContext.state !== 'running') return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.frequency.value = 660;
  gain.gain.setValueAtTime(0.06, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.14);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.14);
}
