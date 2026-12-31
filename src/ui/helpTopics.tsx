import type { ReactNode } from "react";
import type { Account } from "../storage/account";
import type { SettingsTopicId, Topic } from "./TopicDialog";
import { UPSCALERS } from "./upscalers";

type HelpTopicId = "start" | "cards" | "sharper" | "print" | "cameo" | "hand" | "backs" | "saving" | "problems" | "keyboard";

interface HelpContext {
  account: Account["status"];
  /** The Simple view leaves out some of the tools that Help is about. */
  isSimple: boolean;
  /** Opens Settings on one of its topics. */
  onSettings: (topic: SettingsTopicId) => void;
  /** Null while no deck is open. */
  onUpscale: (() => void) | null;
}

/** A question or task, and what to do. */
function Answer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** Everything in Help. The words for buttons and settings here have to match the ones on the screen. */
export function helpTopics({ account, isSimple, onSettings, onUpscale }: HelpContext): Topic<HelpTopicId>[] {
  const settingsLink = (topic: SettingsTopicId, label: string): ReactNode => (
    <div>
      <button type="button" onClick={() => onSettings(topic)}>
        {label}
      </button>
    </div>
  );
  return [
    {
      id: "start",
      title: "Getting started",
      content: (
        <>
          <ol className="steps">
            <li>
              <strong>Open a deck.</strong> Paste the link of a public Archidekt deck and choose Get Deck. For a deck from Moxfield,
              MTGGoldfish or anywhere else, copy its list and choose &quot;Paste a decklist instead&quot;.
            </li>
            <li>
              <strong>Check the pages.</strong> Change quantities and art, and remove what you do not need.
            </li>
            <li>
              <strong>Upscale the art</strong> for sharper prints. This is optional.
            </li>
            <li>
              <strong>Choose Print / Export PDF,</strong> and download the file.
            </li>
            <li>
              <strong>Print</strong> at 100% with borderless off, then <strong>cut</strong> with a Silhouette Cameo or by hand.
            </li>
          </ol>
          <p>Before your first deck, print and cut the test sheet. It shows if your printer keeps the right size.</p>
          {settingsLink("test-sheet", "Open the test sheet")}
        </>
      ),
    },
    {
      id: "cards",
      title: "Change and arrange cards",
      content: (
        <>
          <Answer title="Change a card's art">
            <p>Choose the card&apos;s small picture in the list, then pick another version.</p>
          </Answer>
          {isSimple ? (
            <Answer title="Add, move or group cards">
              <p>
                These tools are in the Advanced view, and so are filtering the list and changing several cards at once. To see them, open the
                menu at the top right and turn on Advanced view. You can switch back at any time.
              </p>
            </Answer>
          ) : (
            <>
              <Answer title="Add cards">
                <p>
                  Choose Add Card above the list. You can search by name, use your own picture with Custom Card, or add the tokens your deck
                  makes.
                </p>
              </Answer>
              <Answer title="Move a card">
                <p>Drag it to another spot or page. On a touch screen, hold the card first. You can also choose the Move button on a card.</p>
              </Answer>
              <Answer title="Put similar cards together">
                <p>
                  Choose Group above the list, then a kind of card. &quot;Reset to fewest pages&quot; in the same window packs everything
                  together again.
                </p>
              </Answer>
              <Answer title="Change several cards at once">
                <p>Choose Select above the list, then the cards. The actions appear in a bar at the bottom.</p>
              </Answer>
            </>
          )}
          <Answer title="Get changes from Archidekt">
            <p>Choose the re-sync button beside the deck&apos;s name. You decide which changes to accept.</p>
          </Answer>
        </>
      ),
    },
    {
      id: "sharper",
      title: "Make art sharper",
      content: (
        <>
          <p>Upscaling doubles the detail of card art, to about 600 dots per inch. It runs on your own device and takes a while.</p>
          {onUpscale && (
            <div>
              <button type="button" onClick={onUpscale}>
                Open Upscale art
              </button>
            </div>
          )}
          <Answer title="Which upscaler to choose">
            {Object.values(UPSCALERS).map(({ name, hint }) => (
              <p key={name}>
                <strong>{name}:</strong> {hint}
              </p>
            ))}
            {settingsLink("upscaler", "Open upscaler settings")}
          </Answer>
          <Answer title="See which cards are done">
            <p>
              Each card in the list has a mark for it. Choose one to compare the art before and after.
              {!isSimple && " Upscale icons, below the pages, shows the same marks there."}
            </p>
          </Answer>
        </>
      ),
    },
    {
      id: "print",
      title: "Print your deck",
      content: (
        <>
          <ol className="steps">
            <li>Choose Print / Export PDF. A deck with both kinds of sheets gives you two files, one-sided and two-sided.</li>
            <li>Open the file and print it at 100%, or &quot;Actual size&quot;. Turn off borderless and anything that fits the page to the paper.</li>
            <li>For two-sided sheets, turn each sheet like a book page, so the top stays at the top. Match the page numbers in the margin.</li>
          </ol>
          <Answer title="Print only what changed">
            <p>After you make a PDF, the print window can leave out the cards you already printed.</p>
          </Answer>
          <Answer title="Print a few cards again">
            <p>Choose &quot;Make a correction set&quot; in the print window, then the copies that came out badly.</p>
          </Answer>
          {settingsLink("format", "Open print format settings")}
        </>
      ),
    },
    {
      id: "cameo",
      title: "Cut with a Silhouette Cameo",
      content: (
        <>
          <p>You need Silhouette Studio on your computer. The first time, set it up with the test sheet.</p>
          <ol className="steps">
            <li>Choose Silhouette Cameo under Print format.</li>
            <li>Download the cut file: DXF, or SVG for paid editions of Studio.</li>
            <li>Follow the steps under the download buttons, and save the result as your Studio file.</li>
            <li>For each deck, place a printed sheet on the mat with the square mark at the top left, open your Studio file, and cut.</li>
          </ol>
          <p>The same cut file fits every deck, until you change the gap between cards.</p>
          {settingsLink("format", "Open print format settings")}
          {settingsLink("test-sheet", "Open the test sheet and cut files")}
        </>
      ),
    },
    {
      id: "hand",
      title: "Cut by hand",
      content: (
        <>
          <ol className="steps">
            <li>Choose Hand cut under Print format.</li>
            <li>Pick a page layout and where the cut marks go.</li>
            <li>After printing, cut along the side of each mark that is closest to the card.</li>
          </ol>
          <p>With no gap between cards, neighbors share one cut. Cut down the middle of the mark between them.</p>
          {settingsLink("format", "Open print format settings")}
        </>
      ),
    },
    {
      id: "backs",
      title: "Double-faced cards and backs",
      content: (
        <>
          <Answer title="Double-faced cards">
            <p>
              They get their own two-sided pages, with each back behind its front. To print both faces on one side instead,{" "}
              {isSimple && "turn on Advanced view in the menu at the top right, "}select the card, then choose More and &quot;Print both faces on one
              side&quot;.
            </p>
          </Answer>
          <Answer title="Save a sheet">
            <p>&quot;Mix two-sided cards with the rest&quot; lets them fill the space after your other cards. It is under Print format while a deck is open.</p>
          </Answer>
          <Answer title="Add a card back">
            <p>With a deck open, choose Card back in Settings and add your own image. Every sheet then prints on both sides.</p>
          </Answer>
        </>
      ),
    },
    {
      id: "saving",
      title: "Saving and backups",
      content: (
        <>
          <p>Decks save by themselves as you work.</p>
          {account === "in" ? (
            <p>
              You are logged in, so your decks, print settings and My cards are in your account, on any device. Upscaled art and other
              pictures you add, such as card backs, stay on the device where you made or added them.
            </p>
          ) : (
            <p>
              They are only in this browser. Clearing its data deletes them, and Safari can delete them after 7 days of use without a visit
              here. Download a backup to keep them safe, or to move them to another browser.
            </p>
          )}
          {account === "out" && <p>If you were invited, log in at the top right to save your decks online.</p>}
          {settingsLink("backup", "Open backup settings")}
        </>
      ),
    },
    {
      id: "problems",
      title: "Fix a problem",
      content: (
        <>
          <Answer title="My deck does not load">
            <p>Private Archidekt decks do not load. Make the deck public there, or paste its list of cards instead.</p>
          </Answer>
          <Answer title="The cards print too small or too large">
            <p>
              The printer resized the page. Print at 100% with borderless off, and turn off any &quot;fit to page&quot; choice. The lines on
              the test sheet show if the size is right.
            </p>
          </Answer>
          <Answer title="The Cameo does not find the marks">
            <p>
              Check that the page is on its side in Studio, and that the length, thickness and inset of its marks match the ones here.
              Glossy paper can reflect light into the sensor. Try it away from bright light, or cover each mark with clear matte tape.
            </p>
            {settingsLink("format", "Open the Cameo marks")}
          </Answer>
          <Answer title="Cuts show a white edge">
            <p>Turn on bleed under Print format, then check your cutting with the test sheet.</p>
          </Answer>
          <Answer title="Backs do not line up with fronts">
            <p>Print the test sheet on both sides. It shows how far to move the backs, which you enter in Sheet measurements.</p>
            {settingsLink("measurements", "Open sheet measurements")}
          </Answer>
          <Answer title="A card looks blurry">
            <p>
              Some scans are poor. A notice above the list names those cards, so you can pick a sharper version. Upscaling helps with the
              rest.
            </p>
          </Answer>
          <Answer title="This browser cannot upscale">
            <p>Use Chrome on a Mac, or Safari on macOS 26 or iOS 26 or later. You can also use the Upscayl app, from the Upscale art window.</p>
          </Answer>
        </>
      ),
    },
    {
      id: "keyboard",
      title: "Keyboard shortcuts",
      content: (
        <dl className="shortcuts">
          <dt>Undo</dt>
          <dd>Ctrl+Z or Cmd+Z</dd>
          <dt>Redo</dt>
          <dd>Ctrl+Shift+Z or Cmd+Shift+Z</dd>
          {!isSimple && (
            <>
              <dt>Put selected cards on their own sheet</dt>
              <dd>Ctrl+G or Cmd+G</dd>
            </>
          )}
          <dt>{isSimple ? "Remove the selected card" : "Remove selected cards"}</dt>
          <dd>Delete</dd>
          <dt>Clear the selection</dt>
          <dd>Esc</dd>
        </dl>
      ),
    },
  ];
}
