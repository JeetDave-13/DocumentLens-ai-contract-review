interface LogoProps {
  dark?: boolean;
}

export function Logo({ dark = false }: LogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          x="1.5"
          y="1.5"
          width="17"
          height="17"
          rx="2"
          stroke={dark ? "#FFFFFF" : "#111817"}
          strokeWidth="1.5"
        />
        <path
          d="M5.5 6.5H14.5M5.5 10H11.5M5.5 13.5H9.5"
          stroke={dark ? "#FFFFFF" : "#111817"}
          strokeWidth="1.5"
          strokeLinecap="square"
        />
        <rect x="12.5" y="11.5" width="3" height="3" fill="#C4E833" />
      </svg>
      <span
        className={`text-base font-semibold tracking-tight ${
          dark ? "text-white" : "text-ink"
        }`}
      >
        DocLens
      </span>
    </span>
  );
}
