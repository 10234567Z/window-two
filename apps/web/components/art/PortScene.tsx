import { Crane, Truck, useInks, type SceneProps } from "./Freight";
import styles from "./motion.module.css";

function Pallet({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#0B212C" strokeWidth="2">
      <path d="M0 0h66v44H0z" fill="#E8CA93" />
      <path d="M44 0h22v44H44z" fill="#BE8B63" />
      <path fill="#F6F5ED" stroke="none" d="M17 1h10v15H17zM5 29h17v10H5z" />
      <path d="M8 33h10m-10 3h6M-3 45h72v7H-3z" fill="#89B0A6" />
      <path fill="#0B212C" d="M1 47h6v6H1zm39 0h6v6h-6zm20 0h5v6h-5z" />
    </g>
  );
}

export function PortScene({ className, state = "idle" }: SceneProps) {
  const { patterns, dots, stripes, slats } = useInks();
  const lamp = state === "hold" ? "#F28C5A" : state === "ship" ? "#D2F675" : "#F6F5ED";
  return (
    <svg
      className={className}
      width="100%"
      viewBox="0 0 640 400"
      aria-hidden="true"
      data-state={state}
      fill="#0B212C"
    >
      {patterns}
      <path fill="#89B0A6" d="M0 0h640v400H0z" />
      <path fill="#B7D3BF" d="M0 112h640v124H0z" />
      <path fill={dots} opacity=".16" d="M0 0h640v112H0z" />
      <circle cx="438" cy="108" r="82" fill="#F7F3CC" />
      <g stroke="#F6F5ED" opacity=".65">
        <path strokeWidth="3" d="M249 72h67m-40 6h64m165 9h77m-7-7h45M309 132h112m121-12h98" />
        <path d="M261 34h116m167 6h40m-235 59h49m69-39h72m-264 80h166" />
      </g>
      <path
        fill="none"
        stroke="#185952"
        strokeWidth="2"
        d="M300 48q7-2 12 4 2-6 10-7m7 16q6-1 9 3 2-5 8-6m-16-27q5 0 8 4 2-4 7-5"
      />
      <path
        fill="#67938D"
        d="M210 188v-49h66v15h10v-36h8v35h11v-14h38v18h58v-9h27v19h39v-16h15v-8h26v19h45v-27h35v14h19v-35h7v37h26v37z"
      />
      <Crane transform="translate(290 180) scale(.68)" color="#376C6B" />
      <Crane transform="translate(565 184) scale(-1.19 1.19)" color="#185952" />
      <path fill="#185952" d="M238 178h402v13H238z" />
      <path fill="#639A95" d="M238 191h402v45H238z" />
      <path
        stroke="#CDE0CB"
        strokeWidth="2"
        d="M302 194h175m-69 7h61m88-5h62m-96 13h72m10 5h35m-146 5h74m-20 5h75"
      />
      {/* Coaster at the far quay */}
      <g transform="translate(486 170) scale(.92)">
        <path d="M0 15h106l11-5h29l-12 25H9zM17 14V-5h-4v-6h24v6h-3v19zm5-25v-13h2v13z" />
        <path fill="#F6F5ED" d="M18-8h14v3H18zm2 6h11v8H20z" />
        <path fill="#F28C5A" d="M7 30h130l-3 6H10zm33-26h22v10H40zm25-11h22V3H65z" />
        <path fill="#28545A" d="M64 4h23v10H64zm25 0h23v10H89zM41-7h21V3H41z" />
      </g>
      <path d="M201 228h439v78H201z" />
      <path fill="#B6C8B9" d="M0 244h640v156H0z" />
      <path fill="#71948C" d="M0 244h383L52 400H0z" />
      <path fill="#185952" d="M0 270h315L0 373z" />
      <path
        fill="#F6F5ED"
        d="M605 244h7l28 34v14zM0 382l341-101h31L22 400H0zm358 18 282-82v11l-232 71z"
      />
      <path fill="#557974" d="M0 358h640v2H0zm542 42 98-31v2l-92 29z" />
      <path fill={dots} opacity=".5" d="M0 304h640v96H0z" />
      {/* Corrugated facade, canopy and recessed door */}
      <path d="M0 0h128l122 29v250H0z" />
      <path fill="#185952" d="M0 0h68l174 41v220H0z" />
      {Array.from({ length: 22 }, (_, i) => (
        <path
          key={i}
          stroke="#0B212C"
          strokeWidth="3"
          opacity=".38"
          d={`M${i * 11} ${Math.max(0, i * 2.6 - 15)}V259`}
        />
      ))}
      <path d="M0 0h88l168 39v8L0 14zM0 263h248v21H0zM15 66h196v210H15z" />
      <path fill="#254850" d="M30 80h165v191H30z" />
      <path fill="#102F38" d="M30 80h165v103L30 267z" />
      <path fill={dots} d="M30 80h165v191H30z" />
      <svg x="30" y="80" width="165" height="193" overflow="hidden">
        <g className={styles.door}>
          <path fill={slats} d="M0 0h165v192H0z" />
          <path opacity=".22" d="M0 0h165v87L0 144z" />
          <path d="M0 182h165v11H0z" />
          <path fill={lamp} d="M1 184h163v3H1z" />
        </g>
      </svg>
      <path fill="#41686A" d="M10 78h9v195h-9zm194 0h9v195h-9zM8 61h207v9H8z" />
      <path fill={stripes} d="M12 183h16v90H12zm185 0h16v90h-16z" />
      <path d="M4 58h216v7H4zm75-21h65l6 18H73z" />
      <path fill={lamp} d="M82 43h59v7H82z" />
      <path fill="#0B212C" opacity=".86" d="M0 335l88-33 55 4-93 36H0z" />
      <Pallet x={46} y={204} />
      <Pallet x={46} y={257} />
      <Pallet x={-16} y={274} />
      <g className={styles.truck}>
        <g transform="translate(153 157)">
          <path d="M-55 160h355l82 18H-102z" />
          <Truck />
        </g>
      </g>
      {/* Near edge of the apron */}
      <path d="M0 384h263l-43 16H0zm574 16 66-25v25z" />
      <path fill={stripes} d="M0 386h190v14H0z" />
      <path fill={dots} opacity=".13" d="M0 0h640v400H0z" />
    </svg>
  );
}
