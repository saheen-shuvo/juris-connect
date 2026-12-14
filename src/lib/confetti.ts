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
    colors: ['#059669', '#10B981', '#34D399', '#6EE7B7'],
  });
}

export function celebrateResolution() {
  if (prefersReducedMotion()) return;
  confetti({
    particleCount: 90,
    spread: 85,
    origin: { y: 0.55 },
    colors: ['#059669', '#10B981', '#34D399', '#6EE7B7', '#D97706'],
  });
  setTimeout(() => {
    confetti({
      particleCount: 45,
      angle: 60,
      spread: 55,
      origin: { x: 0.1, y: 0.7 },
      colors: ['#059669', '#10B981', '#6EE7B7'],
    });
    confetti({
      particleCount: 45,
      angle: 120,
      spread: 55,
      origin: { x: 0.9, y: 0.7 },
      colors: ['#059669', '#10B981', '#6EE7B7'],
    });
  }, 180);
}
