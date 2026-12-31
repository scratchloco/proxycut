import { HelpTip } from "./HelpTip";

interface MixSidesFieldProps {
  mixed: boolean;
  onChange: (mixed: boolean) => void;
}

/** Whether double-faced cards share pages with the others. It belongs to the open deck, not to the paper. */
export function MixSidesField({ mixed, onChange }: MixSidesFieldProps) {
  return (
    <div className="help-area with-help">
      <label className="field-inline">
        <input type="checkbox" checked={mixed} onChange={({ target: { checked } }) => onChange(checked)} />
        Mix two-sided cards with the rest
      </label>
      <HelpTip topic="Mix two-sided cards">
        Two-sided cards usually get their own pages, so only those print on both sides. Mixed, they fill the space after your other cards,
        which can save a sheet. Behind a regular card, the paper stays blank unless you add a card back. This is only for the open deck.
      </HelpTip>
    </div>
  );
}
