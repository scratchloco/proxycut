import { IconButton } from "./IconButton";

/** How wide a page is at 100%, in pixels. */
const FULL_SIZE = 420;
const STEPS = [50, 75, 100, 125, 150, 200, 250, 300];

/** A size in percent, or as wide as the space allows. */
export type Zoom = number | "fit";

export const pageWidth = (zoom: Zoom): string => (zoom === "fit" ? "100%" : `${(FULL_SIZE * zoom) / 100}px`);

interface CanvasDockProps {
  zoom: Zoom;
  onZoom: (zoom: Zoom) => void;
  showCuts: boolean;
  onShowCuts: (on: boolean) => void;
  showBleed: boolean;
  onShowBleed: (on: boolean) => void;
}

/** View controls that float over the pages. None of them change what prints. */
export function CanvasDock({ zoom, onZoom, showCuts, onShowCuts, showBleed, onShowBleed }: CanvasDockProps) {
  /** The size on screen, so the first step from "Fit width" goes from what the person sees. */
  const current = (): number => {
    const page = document.querySelector(".page");
    return zoom === "fit" && page ? (page.clientWidth / FULL_SIZE) * 100 : Number(zoom);
  };
  const smaller = (): number | undefined => STEPS.findLast((step) => step < current() - 1);
  const larger = (): number | undefined => STEPS.find((step) => step > current() + 1);
  return (
    <div className="dock" role="group" aria-label="Page view">
      <div className="dock-zoom">
        <IconButton icon="minus" label="Zoom out" disabled={zoom === STEPS[0]} onClick={() => onZoom(smaller() ?? zoom)} />
        <output aria-label="Zoom">{zoom === "fit" ? "Fit" : `${zoom}%`}</output>
        <IconButton icon="plus" label="Zoom in" disabled={zoom === STEPS.at(-1)} onClick={() => onZoom(larger() ?? zoom)} />
        <button type="button" aria-pressed={zoom === "fit"} onClick={() => onZoom("fit")}>
          Fit width
        </button>
      </div>
      <button type="button" aria-pressed={showCuts} onClick={() => onShowCuts(!showCuts)}>
        Cut marks
      </button>
      <button type="button" aria-pressed={showBleed} onClick={() => onShowBleed(!showBleed)}>
        Bleed
      </button>
    </div>
  );
}
