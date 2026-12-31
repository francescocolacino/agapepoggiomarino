"use client";

import { useEffect, useRef, useState } from "react";
import { AgapeFigures } from "./AgapeFigures";

/**
 * Busta che si apre una sola volta, quando entra nello schermo: ne esce la lettera
 * con le figure di Agape che ballano. Decorativa; con "riduci movimento" appare già aperta (globals.css).
 */
export function NewsletterEnvelope() {
  const ref = useRef<SVGSVGElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setOpen(true);
        observer.disconnect();
      },
      { threshold: 0.6 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <svg ref={ref} className={open ? "nl-envelope is-open" : "nl-envelope"} viewBox="0 0 240 196" aria-hidden="true" focusable="false">
      <rect x="30" y="84" width="180" height="104" rx="12" fill="#aebcf5" />
      <path className="nl-flap-back" d="M34 86 L113 24 Q120 19 127 24 L206 86 Z" fill="#aebcf5" />
      <g className="nl-letter">
        <rect x="48" y="28" width="144" height="100" rx="8" fill="#ffffff" />
        <g className="nl-figures" transform="translate(58 6) scale(0.13)">
          <AgapeFigures play={open ? "dance" : undefined} />
        </g>
      </g>
      <path d="M30 90 Q30 82 37 87 L113 143 Q120 148 127 143 L203 87 Q210 82 210 90 V176 Q210 188 198 188 H42 Q30 188 30 176 Z" fill="#e8edff" />
      <path className="nl-flap-front" d="M34 85 H206 L127 143 Q120 148 113 143 Z" fill="#cbd6ff" />
      <g className="nl-sparks" fill="none" stroke="#ffc94d" strokeWidth="5" strokeLinecap="round">
        <path d="M32 58 L18 48" />
        <path d="M44 34 L36 18" />
        <path d="M208 58 L222 48" />
        <path d="M196 34 L204 18" />
      </g>
    </svg>
  );
}
