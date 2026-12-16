import confetti from 'canvas-confetti';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function celebrateApplicationSubmit() {
  if (prefersReducedMotion()) return;
  confetti({
    particleCount: 65,
    spread: 68,
    origin: { y: 0.65 },
    colors: ['#146B47', '#1C7C54', '#E5B022', '#F4C44E'],
  });
}

export function celebrateResolution() {
  if (prefersReducedMotion()) return;
  confetti({
    particleCount: 90,
    spread: 85,
    origin: { y: 0.55 },
    colors: ['#146B47', '#1C7C54', '#E5B022', '#F4C44E', '#FDE68A'],
  });
  setTimeout(() => {
    confetti({
      particleCount: 45,
      angle: 60,
      spread: 55,
      origin: { x: 0.1, y: 0.7 },
      colors: ['#146B47', '#E5B022', '#F4C44E'],
    });
    confetti({
      particleCount: 45,
      angle: 120,
      spread: 55,
      origin: { x: 0.9, y: 0.7 },
      colors: ['#146B47', '#E5B022', '#F4C44E'],
    });
  }, 180);
}
