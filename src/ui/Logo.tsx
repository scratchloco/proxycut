import { TippedButton } from "./Tipped";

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
        <rect className="logo-frame" x="96.5" y="35" width="319" height="442" rx="34" />
        <path className="logo-letter" d="M201.2 141.2h71.1a67.1 75.6 0 0 1 0 151.2h-49.5v56.1a22.3 22.3 0 0 1-44.6 0V164.2a23 23 0 0 1 23-23zM222.8 184.5v64.3h45.8a25.4 32.15 0 0 0 0-64.3z" />
      </svg>
      <span>
        Proxy<b>Cut</b>
      </span>
    </>
  );
  return (
    <h1 className="logo" data-large={large}>
      {onHome ? (
        <TippedButton tip="Opening page" aria-label="ProxyCut, go to the opening page" onClick={onHome}>
          {logo}
        </TippedButton>
      ) : (
        logo
      )}
    </h1>
  );
}
