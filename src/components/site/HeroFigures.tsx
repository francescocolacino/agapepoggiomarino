"use client";

import { useState } from "react";
import { AgapeFigures } from "./AgapeFigures";

const CONFETTI = [
  "M470 205V150",
  "M350 222L328 172",
  "M590 222L612 172",
  "M232 282L194 244",
  "M708 280L746 242",
  "M140 372L88 356",
  "M800 372L852 356",
];

/** Home senza fotografia: le figure si disegnano, si prendono per mano e festeggiano. Ripassandoci sopra (o toccandole) ballano ancora. */
export function HeroFigures() {
  const [round, setRound] = useState(0);
  const play = round === 0 ? "intro" : "dance";
  return (
    <svg
      className="hero-figures"
      viewBox="40 140 900 640"
      aria-hidden="true"
      focusable="false"
      onPointerEnter={() => setRound((n) => n + 1)}
    >
      <ellipse className="hero-ground" cx="480" cy="766" rx="330" ry="12" />
      <g key={round}>
        <AgapeFigures play={play} />
        <g className={`ag-confetti ag-${play}`} fill="none" strokeWidth="18" strokeLinecap="round">
          {CONFETTI.map((d) => (
            <path key={d} d={d} pathLength={1} />
          ))}
        </g>
      </g>
    </svg>
  );
}
