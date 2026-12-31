import { IconButton } from "./IconButton";
import { TippedButton } from "./Tipped";

const STATUS_HELP = "Shows on each card if it is upscaled. Does not print.";

/** How wide a page is at 100%, in pixels. */
const FULL_SIZE = 420;
const STEPS = [50, 75, 100, 125, 150, 200, 250, 300];

/** A size in percent, or as wide as the space allows. */
export type Zoom = number | "fit";

export const pageWidth = (zoom: Zoom): string => (zoom === "fit" ? "100%" : `${(FULL_SIZE * zoom) / 100}px`);

/** The space between two pages, as in the stylesheet. */
const PAGE_GAP = 28;

/** The largest step that still fits as many pages side by side after the canvas gets wider. Never smaller than now. */
export function zoomToFill(zoom: Zoom, widthBefore: number, widthAfter: number): Zoom {
  if (zoom === "fit") return zoom;
  const across = Math.max(1, Math.floor((widthBefore + PAGE_GAP) / ((FULL_SIZE * zoom) / 100 + PAGE_GAP)));
  const room = (widthAfter - PAGE_GAP * (across - 1)) / across;
  return Math.max(zoom, STEPS.findLast((step) => (FULL_SIZE * step) / 100 <= room) ?? zoom);
}

interface CanvasDockProps {
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  /** Each card on the pages has an icon that says whether it is upscaled. */
  showStatus: boolean;
  /** Null in the Simple view, which has no button for it. */
  onShowStatus: ((on: boolean) => void) | null;
}

/** Controls that float over the pages. They only change what the screen shows, never what prints. */
export function CanvasDock({
  zoom,
  onZoom,
  showStatus,
  onShowStatus,
}: CanvasDockProps) {
  /** The size on screen, so the first step from "Fit width" goes from what the person sees. */
  const current = (): number => {
    const page = document.querySelector(".page");
    return zoom === "fit" && page ? (page.clientWidth / FULL_SIZE) * 100 : Number(zoom);
  };
  const smaller = (): number | undefined => STEPS.findLast((step) => step < current() - 1);
  /** Pages never get wider than the space, so nothing is larger than "Fit width". */
  const larger = (): number | undefined => zoom === "fit" ? undefined : STEPS.find((step) => step > current() + 1);
  return (
    <div className="dock" role="group" aria-label="Page view">
      <div className="dock-zoom">
        <IconButton icon="minus" label="Zoom out" disabled={zoom === STEPS[0]} onClick={() => onZoom(smaller() ?? zoom)} />
        <output aria-label="Zoom">{zoom === "fit" ? "Fit" : `${zoom}%`}</output>
        <IconButton icon="plus" label="Zoom in" disabled={zoom === "fit" || zoom === STEPS.at(-1)} onClick={() => onZoom(larger() ?? zoom)} />
        <button type="button" aria-pressed={zoom === "fit"} onClick={() => onZoom("fit")}>
          Fit width
        </button>
      </div>
      {/* Next to the zoom, where a phone has room for it without another line. */}
      {onShowStatus && (
        <TippedButton tip={STATUS_HELP} aria-description={STATUS_HELP} aria-pressed={showStatus} onClick={() => onShowStatus(!showStatus)}>
          Upscale icons
        </TippedButton>
      )}
    </div>
  );
}
