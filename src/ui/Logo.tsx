/** The mark and the two-tone name. Small screens hide the name, but screen readers still get it. */
export function Logo({ large = false }: { large?: boolean }) {
  return (
    <h1 className="logo" data-large={large}>
      <svg viewBox="92 20 328 472" aria-hidden="true">
        <rect className="logo-frame" x="108" y="36" width="296" height="440" rx="42" />
        <path className="logo-left" d="M162 152h43l51 91v69l-54-98v146h-40z" />
        <path className="logo-right" d="M350 152h-43l-51 91v69l54-98v146h40z" />
      </svg>
      <span>
        Proxy<b>Moxy</b>
      </span>
    </h1>
  );
}
