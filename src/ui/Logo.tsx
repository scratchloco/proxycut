interface LogoProps {
  large?: boolean;
  /** Goes to the opening page. */
  onHome?: () => void;
}

/** The mark and the two-tone name. Small screens hide the name, but screen readers still get it. */
export function Logo({ large = false, onHome }: LogoProps) {
  const logo = (
    <>
      <svg viewBox="80 20 352 472" aria-hidden="true">
        <rect className="logo-frame" x="96.5" y="36" width="319" height="440" rx="32" />
        <path className="logo-letter" d="M178 142.6h66a109.6 112.8 0 0 1 0 225.6h-66a16 16 0 0 1-16-16V158.6a16 16 0 0 1 16-16zM219 195.4v120h21a57.6 60 0 0 0 0-120z" />
      </svg>
      <span>
        Dummy<b>Deck</b>
      </span>
    </>
  );
  return (
    <h1 className="logo" data-large={large}>
      {onHome ? (
        <button type="button" aria-label="DummyDeck, go to the opening page" title="Opening page" onClick={onHome}>
          {logo}
        </button>
      ) : (
        logo
      )}
    </h1>
  );
}
