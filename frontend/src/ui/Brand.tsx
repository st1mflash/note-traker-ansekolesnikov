export default function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? "brand-light" : ""}`}>
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="currentColor" />
        <path
          d="M10 28C9 13 19 9 30 10c1 13-4 20-17 19L27 14Z"
          fill="#e5eecb"
        />
      </svg>
      <span>
        листок<span className="brand-dot">.</span>
      </span>
    </div>
  );
}
