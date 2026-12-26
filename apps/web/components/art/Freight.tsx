import { useId } from "react";

export type SceneProps = {
  className?: string;
  state?: "idle" | "hold" | "ship";
};

export function useInks() {
  const id = useId();
  return {
    dots: `url(#${id}-dots)`,
    stripes: `url(#${id}-stripes)`,
    slats: `url(#${id}-slats)`,
    patterns: (
      <defs>
        <pattern id={`${id}-dots`} width="4" height="4" patternUnits="userSpaceOnUse">
          <path fill="#0B212C" d="M0 1h1v1H0zm2 2h1v1H2z" />
        </pattern>
        <pattern id={`${id}-stripes`} width="16" height="16" patternUnits="userSpaceOnUse">
          <path fill="#0B212C" d="M0 0h16v16H0z" />
          <path fill="#D2F675" d="M0 0h8L0 8zm0 16L16 0v8l-8 8z" />
        </pattern>
        <pattern id={`${id}-slats`} width="8" height="12" patternUnits="userSpaceOnUse">
          <path fill="#234653" d="M0 0h8v12H0z" />
          <path fill="#45656B" d="M0 0h8v1H0z" />
          <path fill="#0B212C" d="M0 10h8v2H0z" />
        </pattern>
      </defs>
    ),
  };
}

export function Crane({ transform, color }: { transform: string; color: string }) {
  return (
    <g transform={transform} fill={color} stroke={color}>
      <path d="M-27 0l17-78h12L-18 0zm54 0L8-78H-2L17 0zM-6-80v-56h6v56z" />
      <path
        fill="none"
        strokeWidth="2"
        d="M-40-87l37-47 49 47m-49-47 109 47M-17-30h33L-10-57h21L-17-30z"
      />
      <path d="M-45-87h166v2H-45zm8 8h157v4H-37zm-3 4h20v11h-20zm26 15h26v5h-26zm-17 54h17v6h-17zm45 0h17v6H14z" />
      <path
        strokeWidth="1.5"
        fill="none"
        d="M-39-79l7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7 7 7 7-7M77-76v36m19-36v36"
      />
      <path d="M71-41h31v12H71zm4-35h23v6H75z" />
    </g>
  );
}

// Local coordinates: the tyres touch down at y=176.
export function Truck() {
  const ribs = useId();
  return (
    <g fill="#0B212C">
      <defs>
        <pattern id={ribs} width="9" height="4" patternUnits="userSpaceOnUse">
          <path fill="#89B0A6" d="M0 0h1.5v4H0z" />
          <path fill="white" d="M2 0h2v4H2z" />
        </pattern>
      </defs>
      <path d="M0 131h276v27H6v-9H0zm6-121h10v15H6zm0 44h10v15H6zm0 44h10v15H6z" />
      <path fill="#F6F5ED" stroke="#0B212C" strokeWidth="4" d="M12 2h238v131H12z" />
      <path fill="#CBD9CC" d="M18 91L244 41v85H18z" />
      <path fill={`url(#${ribs})`} opacity=".48" d="M19 9h224v109H19z" />
      <path fill="#185952" d="M18 115h226v12H18z" />
      <path stroke="#D2F675" strokeWidth="4" strokeDasharray="21 15" d="M25 121h217" />
      <path d="M37 24h112v76H37z" />
      {/* Painted fleet numerals and waybill bars */}
      <g fill="none" stroke="#D2F675">
        <rect x="52" y="41" width="30" height="42" rx="14" strokeWidth="10" />
        <path strokeWidth="10" d="M98 54c0-19 29-18 29-2 0 13-27 17-29 31h35" />
        <path d="M138 33v58m4-58v58" />
      </g>
      <path
        fill="#185952"
        d="M200 94h3v13h-3zm5 0h1v13h-1zm4 0h4v13h-4zm6 0h2v13h-2zm4 0h1v13h-1zm3 0h5v13h-5zm7 0h2v13h-2z"
      />
      <path fill="#F28C5A" d="M1 136h11v8H1zM19 5h9v3h-9zm105 0h9v3h-9zm108 0h9v3h-9z" />
      <path fill="#365660" d="M19 136h227v4H19z" />
      <path fill="#89B0A6" stroke="#0B212C" strokeWidth="3" d="M137 143h84v19h-84z" />
      <path d="M148 142h5v21h-5zm57 0h5v21h-5zm42-89h31v104h-31z" />
      <g stroke="#0B212C" strokeWidth="3.5" strokeLinejoin="round" fill="#D2F675">
        <path d="M263 31l16-25h17q12 0 28 31z" />
        <path d="M256 142V31l40-4 24 6 28 49 18 7 8 45v18H256z" />
      </g>
      <path fill="#A0C85A" d="M258 122l82-19 28 14 3 33H258z" />
      <path d="M268 41h42l23 42h-65zm49 0h5l23 42h-5z" />
      <path fill="#41686A" d="M272 45h36l10 18-46 11z" />
      <path fill="#89B0A6" d="M278 45h11l-11 28-6 1v-8zm18 0h4l-10 25-4 1z" />
      <path fill="none" stroke="#185952" strokeWidth="1.6" d="M268 89h52v29l-21 17h-31z" />
      <path d="M274 95h13v4h-13zm56-41h17v3h-17zm14-4h6v17h-6zm-5 49h31v18h-31z" />
      <path stroke="#537476" strokeWidth="2" d="M343 104h25m-25 5h26m-26 5h27" />
      <path fill="#F6F5ED" d="M350 124h19v8h-19z" />
      <path fill="#F28C5A" d="M364 124h6v8h-6zm-104 8h11v5h-11z" />
      <path d="M345 142h34v12h-34zm-57 12a30 30 0 0 1 60 0z" />
      <path stroke="#41686A" strokeWidth="4" d="M350 147h25" />
      {[52, 103, 318].map((x) => (
        <g key={x} transform={`translate(${x} 153)`}>
          <circle r="23" />
          <circle r="16" fill="#385761" />
          <circle r="11" fill="#D1DACE" />
          <circle r="5" fill="#185952" />
          <circle r="8" fill="none" stroke="#0B212C" strokeWidth="2" strokeDasharray="2 6.378" />
        </g>
      ))}
    </g>
  );
}
