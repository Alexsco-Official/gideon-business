// The Gideon Business logo mark: a white "G" on a Sapphire tile, with an
// Ocean crossbar. The colors are fixed on purpose: a logo should look the
// same everywhere. The same drawing is saved as image files in /public
// (favicon and app icons).

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      className="brand-logo"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <rect width="512" height="512" rx="112" fill="#0042ac" />

      <g transform="translate(256 256) scale(1.12) translate(-256 -256)">
        <path
          d="M354.1 167.7A132 132 0 1 0 388 256"
          fill="none"
          stroke="#f1f5f9"
          strokeWidth="52"
        />

        <rect x="256" y="230" width="158" height="52" fill="#00d9fb" />
      </g>
    </svg>
  );
}
