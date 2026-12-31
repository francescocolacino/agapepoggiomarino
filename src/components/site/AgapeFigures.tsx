/**
 * Le tre figure dell'emblema, ricalcate da public/brand/emblema.png (1024 × 1024) per
 * poterle animare. Il logo ufficiale resta il file originale: questo è solo illustrazione.
 * `play`: "intro" disegna le figure e poi le fa ballare, "dance" le fa solo ballare.
 */
export function AgapeFigures({ play }: { play?: "intro" | "dance" }) {
  return (
    <g className={play ? `ag ag-${play}` : "ag"} fill="none" stroke="currentColor" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round">
      <g className="ag-group">
        <g className="ag-left">
          <circle className="ag-head" cx="253" cy="392" r="59" />
          <path pathLength={1} d="M236 468C214 560 220 610 238 645C290 705 335 728 385 728C420 728 445 718 462 703" />
          <path pathLength={1} d="M232 642C175 630 138 650 120 690" />
          <path pathLength={1} d="M262 474C290 520 318 547 352 568" />
          <path pathLength={1} className="ag-arm-left" d="M218 468C172 508 135 536 90 555" />
        </g>
        <g className="ag-child">
          <circle className="ag-head" cx="469" cy="437" r="56" />
          <path pathLength={1} d="M463 512C458 575 460 640 460 700" />
          <path pathLength={1} d="M442 508C410 538 385 560 352 576" />
          <path pathLength={1} className="ag-arm-child" d="M492 508C520 545 545 565 578 576" />
        </g>
        <g className="ag-right">
          <circle className="ag-head" cx="686" cy="387" r="58" />
          <path pathLength={1} d="M708 468C690 560 645 640 590 688C545 725 498 722 464 703" />
          <path pathLength={1} d="M718 476C738 530 748 580 754 634C745 680 722 715 692 740" />
          <path pathLength={1} d="M758 634C815 612 858 635 864 686" />
          <path pathLength={1} className="ag-arm-right" d="M735 462C780 502 830 532 887 548" />
        </g>
        <path pathLength={1} className="ag-arc" d="M312 336C355 295 410 273 470 273C530 273 590 292 636 336" />
      </g>
    </g>
  );
}
