import { useId, useState, type Ref } from "react";
import { cardName, facesOf, hasVersions, isBlank, isBlurry, isCustom, printingOf, staysPut, type DeckCard } from "../core/cards";
import { hasOwnBacks, labelAfter, type Page, type PageRow } from "../core/pagination";
import { cardStatuses, isCardSettled, type StateOf } from "../core/upscale";
import { plural } from "../import/request";
import { IconButton } from "./IconButton";
import { Menu } from "./Menu";
import { QuantityMenu } from "./QuantityMenu";
import { TippedButton, TippedLink } from "./Tipped";
import { mainStatus, statusWords, UpscaleMark } from "./UpscaleMark";

interface CardListProps {
  ref: Ref<HTMLElement>;
  pages: readonly Page[];
  capacity: number;
  /** Leaves out the tools to filter, group, move and select several cards. */
  isSimple: boolean;
  /** Ids of the selected entries. */
  selected: ReadonlySet<string>;
  /** Several cards can be selected at once. */
  selecting: boolean;
  /** Without bleed, how a card fills it does not matter. */
  printBleed: boolean;
  onSelecting: (on: boolean) => void;
  /** Offers to put all cards of one kind on their own pages. */
  onGroup: () => void;
  onToggle: (row: PageRow, page: Page) => void;
  onQuantity: (row: PageRow, quantity: number) => void;
  onRemove: (row: PageRow) => void;
  onMove: (row: PageRow, page: Page) => void;
  onConfirm: (row: PageRow) => void;
  onSearch: () => void;
  onAddCustom: () => void;
  /** Null for someone who is not logged in. */
  onMyCards: (() => void) | null;
  onTokens: () => void;
  /** Shows the switches for cards that are not on the pages. Null when the deck has none. */
  onHidden: (() => void) | null;
  onPickVersion: (row: PageRow) => void;
  /** Asks for the person's own picture of a card that has none. */
  onSupply: (row: PageRow) => void;
  onSelectPage: (page: Page) => void;
  onClearPage: (page: Page) => void;
  onRenamePage: (page: Page) => void;
  /** Cards placed by hand never leave their page, so a page can be too full. */
  canAddBlank: (page: Page) => boolean;
  onAddBlank: (page: Page) => void;
  stateOf: StateOf;
  /** The upscaler that made a card's art, when it is not the chosen one. */
  madeByOther: (card: DeckCard) => string | null;
  onCompare: (row: PageRow) => void;
}

const matches = ({ card }: PageRow, filter: string): boolean => {
  const printing = printingOf(card);
  const text = [cardName(card), printing?.setName, printing?.setCode, printing?.collectorNumber].join(" ").toLowerCase();
  return filter
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
};

export function CardList({ ref, pages, capacity, onSearch, onAddCustom, onMyCards, onTokens, onHidden, onSelecting, onGroup, ...actions }: CardListProps) {
  const id = useId();
  const [filter, setFilter] = useState("");
  const [onlyUnsettled, setOnlyUnsettled] = useState(false);
  const { isSimple, selecting, stateOf } = actions;
  // A filter must never hide cards while its field is out of sight.
  const wanted = isSimple ? "" : filter.trim();
  const isUnsettledOnly = onlyUnsettled && !isSimple;
  const shown = pages
    .map((page) => ({
      page,
      rows: page.rows.filter(
        (row) => (!wanted || matches(row, wanted)) && (!isUnsettledOnly || !isCardSettled(row.card, stateOf)),
      ),
    }))
    .filter(({ rows }) => rows.length > 0);
  const found = shown.reduce((sum, { rows }) => sum + rows.length, 0);
  return (
    <section ref={ref} className="card-list" aria-label="Cards by page" tabIndex={-1}>
      <h2 className="visually-hidden">Cards by page</h2>
      <div className="card-list-tools">
        {!isSimple && (
          <>
            <label htmlFor={`${id}-filter`} className="visually-hidden">
              Filter cards
            </label>
            <input
              id={`${id}-filter`}
              type="search"
              placeholder="Filter cards"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </>
        )}
        <Menu
          label="Add Card"
          items={[
            { label: "Search by Name", onSelect: onSearch },
            { label: "Custom Card", onSelect: onAddCustom },
            ...(onMyCards ? [{ label: "My Cards", onSelect: onMyCards }] : []),
            { label: "Token", onSelect: onTokens },
            ...(onHidden ? [{ label: "Hidden Cards", onSelect: onHidden }] : []),
          ]}
        >
          <span aria-hidden="true">+ </span>Add Card
        </Menu>
      </div>
      {!isSimple && (
        <>
          <div className="card-list-options">
            <label className="field-inline">
              <input type="checkbox" checked={onlyUnsettled} onChange={(event) => setOnlyUnsettled(event.target.checked)} />
              Only show cards that are not upscaled
            </label>
            <button
              type="button"
              className="group-cards"
              aria-haspopup="dialog"
              aria-label="Group cards"
              title="Put cards of one kind on their own pages"
              onClick={onGroup}
            >
              Group
            </button>
            <button
              type="button"
              className="select-toggle"
              data-on={selecting}
              aria-label={selecting ? "Done selecting" : "Select several cards"}
              title={selecting ? "Done selecting (Esc)" : "Select several cards"}
              onClick={() => onSelecting(!selecting)}
            >
              {selecting ? "Done" : "Select"}
            </button>
          </div>
          <p role="status" className="hint filter-result">
            {!wanted && isUnsettledOnly && found === 0 && "Every card is upscaled or keeps its original art."}
            {wanted && (found === 0 ? "No cards match" : `${plural(found, "card")} found`)}
          </p>
        </>
      )}
      {shown.map(({ page, rows }) => (
        <PageSection
          key={`${page.sides}-${page.index}`}
          page={page}
          rows={rows}
          capacity={capacity}
          isFiltered={wanted !== "" || isUnsettledOnly}
          {...actions}
        />
      ))}
    </section>
  );
}

type Actions = Omit<CardListProps, "ref" | "pages" | "capacity" | "onSearch" | "onAddCustom" | "onMyCards" | "onTokens" | "onHidden" | "onSelecting" | "onGroup">;

interface PageSectionProps extends Actions {
  page: Page;
  rows: readonly PageRow[];
  capacity: number;
  /** Matches are always shown, even on a closed page. */
  isFiltered: boolean;
}

function PageSection({ page, rows, capacity, isFiltered, onSelectPage, onClearPage, onRenamePage, canAddBlank, onAddBlank, ...actions }: PageSectionProps) {
  const [closed, setClosed] = useState(false);
  const open = isFiltered || !closed;
  const settled = page.slots.filter(({ card }) => facesOf(card) && isCardSettled(card, actions.stateOf)).length;
  const free = capacity - page.slots.length;
  return (
    <section aria-label={`Page ${page.number} cards`} data-list-page={page.number}>
      <div className="page-heading">
        <h3>
          <button type="button" aria-expanded={open} onClick={() => setClosed(open)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 10l5 5 5-5" />
            </svg>
            Page {page.number}
            {hasOwnBacks(page) && ", two-sided"}
            {labelAfter(page) || (page.ownSheet && ", own sheet")}
          </button>
        </h3>
        {free > 0 && <span className="badge">{free} free</span>}
        <span className="count">
          {page.slots.length}/{capacity} slots{settled > 0 && `, ${settled} upscaled`}
        </span>
        {!actions.isSimple && (
          <Menu
            label={`More for page ${page.number}`}
            className="more"
            items={[
              ...(actions.selecting ? [{ label: "Select page", onSelect: () => onSelectPage(page) }] : []),
              { label: "Rename page", onSelect: () => onRenamePage(page) },
              { label: "Add a blank slot", disabled: !canAddBlank(page), onSelect: () => onAddBlank(page) },
              { label: "Clear page", onSelect: () => onClearPage(page) },
            ]}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 12h.01M12 12h.01M18 12h.01" />
            </svg>
          </Menu>
        )}
      </div>
      {open && (
        <ul>
          {rows.map((row) => (
            <CardRow key={row.entry.id} row={row} page={page} free={free} {...actions} />
          ))}
        </ul>
      )}
    </section>
  );
}

type CardRowProps = Omit<Actions, "onSelectPage" | "onClearPage" | "onRenamePage" | "canAddBlank" | "onAddBlank"> & {
  row: PageRow;
  page: Page;
  /** Empty slots on the page. */
  free: number;
};

/** Parts of a row that already do something. A click anywhere else selects the card. */
const HAS_OWN_CLICK = "a, button, label, [role=menu]";

function CardRow({ row, page, free, isSimple, selected, selecting, onToggle, onQuantity, onRemove, onMove, onConfirm, onPickVersion, onSupply, stateOf, madeByOther, onCompare, printBleed }: CardRowProps) {
  const { card, entry, quantity } = row;
  const name = cardName(card);
  const printing = printingOf(card);
  const isSelected = selected.has(entry.id);
  const checkbox = `select-${page.number}-${entry.id}`;
  const art = facesOf(card)?.[0].previewUrl;
  const thumbnail = art ? <img src={art} alt="" width={24} height={34} loading="lazy" /> : <span className="no-art" data-blank={isBlank(card)} />;
  const status = mainStatus(cardStatuses(card, stateOf));
  const upscaledWith = madeByOther(card);
  return (
    // The name or the checkbox does the same for the keyboard and screen readers.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <li
      className="card-row"
      data-row={`${page.number}:${card.key}`}
      data-spot={`${page.number}:${entry.id}`}
      data-selected={isSelected}
      tabIndex={-1}
      onClick={({ target }) => {
        if (target instanceof Element && !target.closest(HAS_OWN_CLICK)) onToggle(row, page);
      }}
    >
      {selecting ? (
        // The checkbox sits on the art, so the names stay where they are when it appears.
        <label className="thumbnail">
          {thumbnail}
          <input type="checkbox" id={checkbox} checked={isSelected} onChange={() => onToggle(row, page)} />
        </label>
      ) : !hasVersions(card) ? (
        <span className="thumbnail">{thumbnail}</span>
      ) : (
        // The same action has a named button beside it, so the keyboard and screen readers skip this one.
        <TippedButton tip="Change art" className="thumbnail" aria-hidden="true" tabIndex={-1} onClick={() => onPickVersion(row)}>
          {thumbnail}
        </TippedButton>
      )}
      <div className="card-row-main">
        {selecting ? (
          <label className="card-name" htmlFor={checkbox} title={name}>
            {name}
          </label>
        ) : (
          <button type="button" className="card-name" aria-pressed={isSelected} title={name} onClick={() => onToggle(row, page)}>
            {name}
          </button>
        )}
        <p className="card-version">
          {printing && (
            <TippedLink tip="View on Scryfall" href={printing.scryfallUrl} target="_blank" rel="noreferrer">
              {printing.setCode.toUpperCase()} {printing.collectorNumber}
              <span className="visually-hidden">, {name} on Scryfall, opens in a new tab</span>
            </TippedLink>
          )}
          {isCustom(card) && (
            <span className="custom-icon" role="img" aria-label="Custom card" title="Custom card">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01" />
              </svg>
            </span>
          )}
          {status && (
            <TippedButton
              tip={statusWords(card, stateOf)}
              className="upscale-status"
              aria-label={`${statusWords(card, stateOf)}, compare art of ${name}`}
              onClick={() => onCompare(row)}
            >
              <UpscaleMark status={status} />
            </TippedButton>
          )}
          {upscaledWith && (
            <span className="tag" title={`Upscaled with ${upscaledWith}`}>
              {upscaledWith}
            </span>
          )}
          {isBlurry(card) && <span className="tag blurry">Blurry scan</span>}
          {entry.pinnedPage !== null && !page.ownSheet && !staysPut(card) && <span className="tag">Placed by hand</span>}
          {card.asCheckCard && <span className="tag">Check card</span>}
          {printBleed && card.bleedStyle && (
            <span className="tag">{card.bleedStyle === "extend" ? "Border extended" : "Art mirrored"}</span>
          )}
          {quantity < entry.quantity && (
            <span className="tag">
              {quantity} of {entry.quantity} on this page
            </span>
          )}
        </p>
        {card.version.status === "missing" && (
          <p className="needs-version">
            {hasVersions(card) ? "Needs a version." : "Needs a picture."} {card.version.reason}{" "}
            {hasVersions(card) && (
              <>
                <button type="button" className="link" aria-label={`Choose a version of ${name}`} onClick={() => onPickVersion(row)}>
                  Choose a version
                </button>{" "}
                or{" "}
              </>
            )}
            <button type="button" className="link" aria-label={`Add your own picture of ${name}`} onClick={() => onSupply(row)}>
              {hasVersions(card) ? "add your own picture" : "Add your own picture"}
            </button>
          </p>
        )}
        {card.version.status === "unconfirmed" && (
          <p className="needs-version">
            Version not in your list.{" "}
            <button type="button" className="link" onClick={() => onConfirm(row)}>
              Keep this one<span className="visually-hidden"> for {name}</span>
            </button>
          </p>
        )}
      </div>
      <div className="row-cluster">
        {/* Kept in reach of the keyboard and screen readers while they are out of sight. */}
        <div className="card-row-actions">
          {hasVersions(card) && (
            <IconButton icon="art" label={`Change art of ${name}`} tip="Change art" onClick={() => onPickVersion(row)} />
          )}
          {!isSimple && (
            <IconButton icon="move" label={`Move ${name} to another page`} tip="Move, or drag the card" onClick={() => onMove(row, page)} />
          )}
          <IconButton icon="remove" label={`Remove ${name} from page ${page.number}`} tip="Remove" onClick={() => onRemove(row)} />
        </div>
        <QuantityMenu
          row={row}
          label={`${name}, ${plural(entry.quantity, "copy", "copies")}`}
          free={free}
          onQuantity={(next) => onQuantity(row, next)}
        />
      </div>
    </li>
  );
}
