import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  BANGLADESH_INSTITUTIONS,
  type InstitutionalAuthority,
} from '../data/institutions';
import type { Lang } from '../lib/i18n';

interface InstitutionalSupportSectionProps {
  lang: Lang;
}

export const InstitutionalSupportSection: React.FC<InstitutionalSupportSectionProps> = ({
  lang,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const offsetRef = useRef(0);
  const pendingDeltaRef = useRef(0);
  const isPausedRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  // Duplicate list twice for seamless infinite loop with zero blank gaps
  const loopedInstitutions: InstitutionalAuthority[] = [
    ...BANGLADESH_INSTITUTIONS,
    ...BANGLADESH_INSTITUTIONS,
  ];

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onMqChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onMqChange);

    let rafId = 0;
    let lastTs = performance.now();
    const autoSpeedPxPerSec = 42; // Comfortable right-to-left speed

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const track = trackRef.current;
      if (track) {
        const halfWidth = track.scrollWidth / 2;
        if (halfWidth > 0) {
          // Smooth manual arrow scroll step interpolation
          if (Math.abs(pendingDeltaRef.current) > 0.25) {
            const step = pendingDeltaRef.current * Math.min(1, dt * 10);
            offsetRef.current += step;
            pendingDeltaRef.current -= step;
          } else if (pendingDeltaRef.current !== 0) {
            offsetRef.current += pendingDeltaRef.current;
            pendingDeltaRef.current = 0;
          }

          // Automatic right-to-left continuous motion when active
          if (!isPausedRef.current && !reducedMotionRef.current) {
            offsetRef.current += autoSpeedPxPerSec * dt;
          }

          // Wrap seamlessly modulo halfWidth in both directions
          if (offsetRef.current >= halfWidth) {
            offsetRef.current -= halfWidth;
          } else if (offsetRef.current < 0) {
            offsetRef.current += halfWidth;
          }

          track.style.transform = `translate3d(${-offsetRef.current}px, 0, 0)`;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      mq.removeEventListener('change', onMqChange);
    };
  }, []);

  const handleManualScroll = (direction: 'left' | 'right') => {
    // Scroll left arrow moves viewport backward (-320px), right arrow moves forward (+320px)
    const stepSize = 320;
    pendingDeltaRef.current += direction === 'right' ? stepSize : -stepSize;
  };

  return (
    <section
      aria-labelledby="institutional-support-heading"
      className="w-full bg-[#EAF7F1] dark:bg-[#081F18] border-t border-[#CBECE0] dark:border-[#164638] py-14 sm:py-16 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-8"
        >
          <div className="max-w-3xl space-y-2.5">
            <h2
              id="institutional-support-heading"
              className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight font-sans text-balance"
            >
              Our Institutional Support Network
            </h2>
            <p className="text-sm sm:text-base text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              Connecting citizens with Bangladesh&apos;s legal institutions, public authorities, and organizations working to protect justice, rights, and equal access to legal assistance.
            </p>
          </div>

          {/* Left & Right Arrow Controls Beside Title */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleManualScroll('left')}
              aria-label="Scroll institutions left"
              title="Scroll left"
              className="w-11 h-11 rounded-xl bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] hover:border-[#10B981] hover:bg-[#ECFDF5] dark:hover:bg-[#103228] text-[#0A2E23] dark:text-emerald-200 flex items-center justify-center transition-colors shadow-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => handleManualScroll('right')}
              aria-label="Scroll institutions right"
              title="Scroll right"
              className="w-11 h-11 rounded-xl bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] hover:border-[#10B981] hover:bg-[#ECFDF5] dark:hover:bg-[#103228] text-[#0A2E23] dark:text-emerald-200 flex items-center justify-center transition-colors shadow-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </motion.div>

        {/* Continuous Right-to-Left Infinite Carousel */}
        <div
          className="relative overflow-hidden py-2 -mx-2 px-2"
          onMouseEnter={() => {
            isPausedRef.current = true;
          }}
          onMouseLeave={() => {
            isPausedRef.current = false;
          }}
          onFocusCapture={() => {
            isPausedRef.current = true;
          }}
          onBlurCapture={() => {
            isPausedRef.current = false;
          }}
          onTouchStart={() => {
            isPausedRef.current = true;
          }}
          onTouchEnd={() => {
            setTimeout(() => {
              isPausedRef.current = false;
            }, 1400);
          }}
        >
          {/* Subtle Edge Gradients */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-16 bg-gradient-to-r from-[#EAF7F1] dark:from-[#081F18] to-transparent z-10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-16 bg-gradient-to-l from-[#EAF7F1] dark:from-[#081F18] to-transparent z-10"
          />

          <div
            ref={trackRef}
            className="flex items-stretch gap-4 sm:gap-5 will-change-transform w-max"
          >
            {loopedInstitutions.map((inst, idx) => {
              const hasFailed = Boolean(failedIds[inst.id]);
              return (
                <a
                  key={`${inst.id}-${idx}`}
                  href={inst.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${inst.name} official website (${inst.domain})`}
                  className="group w-[260px] sm:w-[290px] shrink-0 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] hover:border-[#10B981] dark:hover:border-[#34D399] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
                >
                  <div className="flex items-start justify-between gap-3">
                    {/* Crisp White Emblem Container Preserving Original Logo Proportions & Colors */}
                    <div className="w-16 h-16 rounded-xl bg-white border border-[#E2F3EC] p-2 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                      {!hasFailed ? (
                        <img
                          src={inst.logoPath}
                          alt={`${inst.name} official emblem`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={() =>
                            setFailedIds((prev) => ({ ...prev, [inst.id]: true }))
                          }
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] font-bold tracking-tight text-[#065F46] text-center leading-tight">
                          {inst.shortCode}
                        </span>
                      )}
                    </div>

                    <ArrowUpRight
                      aria-hidden="true"
                      className="w-4 h-4 text-[#6B8E80] dark:text-emerald-400/70 group-hover:text-[#059669] dark:group-hover:text-emerald-300 transition-colors shrink-0 mt-1"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-[#0A2E23] dark:text-white leading-snug font-sans">
                      {lang === 'bn' ? inst.nameBn : inst.name}
                    </h3>
                    {lang === 'bn' && (
                      <p className="text-[11px] text-[#426357] dark:text-emerald-200/70 leading-snug">
                        {inst.name}
                      </p>
                    )}
                    <p className="text-xs font-mono text-[#059669] dark:text-emerald-400 group-hover:underline">
                      {inst.domain}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </div>

        {/* Public Awareness Transparency Disclaimer */}
        <p className="mt-6 text-xs text-[#426357] dark:text-emerald-200/70 leading-relaxed max-w-4xl">
          These institutions are listed for public information and legal assistance awareness. Their appearance on JurisConnect does not imply an official partnership or endorsement.
        </p>
      </div>
    </section>
  );
};
