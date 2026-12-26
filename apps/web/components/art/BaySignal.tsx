import { Crane, Truck, useInks, type SceneProps } from "./Freight";
import styles from "./motion.module.css";

export function BaySignal({ className, state = "idle" }: SceneProps) {
  const { patterns, dots, stripes, slats } = useInks();
  const light = state === "hold" ? "#F28C5A" : state === "ship" ? "#D2F675" : "#89B0A6";
  return (
    <svg
      className={className}
      width="100%"
      viewBox="0 0 360 210"
      aria-hidden="true"
      data-state={state}
      fill="#0B212C"
    >
      {patterns}
      <path d="M0 0h360v210H0z" />
      <svg x="30" y="23" width="300" height="159" overflow="hidden">
        <path fill="#89B0A6" d="M0 0h300v159H0z" />
        <circle cx="206" cy="61" r="52" fill="#F7F3CC" />
        <path stroke="#F6F5ED" strokeWidth="2" d="M57 40h78m-37 6h70m58 10h74" />
        <path fill="#538884" d="M0 102V77h26V64h28v14h25V60h7v16h48v10h90V71h27v10h49v21z" />
        <Crane transform="translate(268 104) scale(-.68 .68)" color="#185952" />
        <path fill="#185952" d="M0 90h66v20h234v22H0z" />
        <path fill="#B7CABA" d="M0 117h300v42H0z" />
        <path fill="#F6F5ED" d="M172 159l113-42h7l-94 42zM0 143l64-26h8L0 151z" />
        <g className={styles.van}>
          <g transform="translate(35 63) scale(.49)">
            <path d="M-70 173h446v8h-439z" />
            <Truck />
          </g>
        </g>
        <g className={styles.gate}>
          <path fill={slats} d="M0 0h300v159H0z" />
          <path opacity=".3" d="M0 0h300v34L0 126z" />
          <path d="M0 148h300v11H0zM116 66h68v27h-68z" />
          <path fill={light} d="M0 150h300v4H0zM126 76h48v7h-48z" />
        </g>
      </svg>
      <path fill="#254850" d="M0 0h21v182H0zm339 0h21v182h-21zM30 0h300v18H30z" />
      <path fill={stripes} d="M4 101h17v81H4zm335 0h17v81h-17z" />
      <path d="M108 0h144v20H108z" />
      <path fill={light} d="M118 6h124v8H118z" />
      <path fill="#41686A" d="M0 194h360v16H0z" />
      <path fill="#89B0A6" d="M30 182h300l30 12H0z" />
      <path fill={dots} opacity=".16" d="M0 0h360v210H0z" />
    </svg>
  );
}
