import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * Keeps the app to one design system. The rules, and what to do when one fails, are in
 * .claude/skills/design-system. Fix the style that broke the rule, and only change a rule with its skill.
 */

const css = readFileSync("src/ui/styles.css", "utf8").replaceAll(/\/\*[\s\S]*?\*\//g, "");
const rootEnd = css.indexOf("}");
const root = css.slice(0, rootEnd);
const rules = css.slice(rootEnd + 1);

const tokens = new Map([...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name = "", value = ""]) => [name, value]));

/** Every value that the rules give a property, without the tokens' own definitions. */
const valuesOf = (property: string): string[] =>
  [...rules.matchAll(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;}]+)`, "g"))].map(([, value = ""]) => value.trim());

const notIn = (values: string[], allowed: RegExp): string[] => values.filter((value) => !allowed.test(value));

describe("tokens", () => {
  it("are all defined and all used", () => {
    const defined = new Set([...css.matchAll(/(--[\w-]+):/g)].map(([, name]) => name));
    // Set by Editor, because it changes with the zoom.
    const fromScripts = ["--page-width"];
    const used = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name));
    expect([...used].filter((name) => !defined.has(name) && !fromScripts.includes(name ?? ""))).toEqual([]);
    expect([...tokens.keys()].filter((name) => !used.has(name))).toEqual([]);
  });

  it("are the only place with colors", () => {
    expect(rules.match(/#[\da-f]{3,8}\b(?=[^{]*[;}])|(?:rgb|hsl|oklch|light-dark)a?\([^)]*\)/gi) ?? []).toEqual([]);
  });

  it("set every size of text", () => {
    // 1rem is body text. The other sizes are the logo's, the drawing of a sheet, and words only for screen readers.
    expect(notIn(valuesOf("font-size"), /^(var\(--type-[a-z]+\)|1rem|1\.1875rem|3rem|5px|0)$/)).toEqual([]);
    expect(notIn(valuesOf("font-weight"), /^(400|500|600|700)$/)).toEqual([]);
  });

  it("set every corner", () => {
    const corner = String.raw`var\(--radius-[a-z]+\)`;
    expect(notIn(valuesOf("border-radius"), new RegExp(`^(${corner}|calc\\(${corner} \\+ \\dpx\\)|0 ${corner} ${corner} 0|50%|inherit|0)$`))).toEqual([]);
  });

  it("set the height of every control", () => {
    // Buttons and fields get theirs from the tokens. These are the few other heights, each with its reason in the skill.
    expect(notIn(valuesOf("min-height"), /^(var\(--control(-compact|-touch)?\)|0|24px|28px|52px|56px|58px|64px|1\.5em)$/)).toEqual([]);
  });

  it("set shadows and layers", () => {
    expect(notIn(valuesOf("box-shadow"), /^(var\(--shadow(-float)?\)|(inset )?[-\d\w\s]*var\(--[a-z-]+\))$/)).toEqual([]);
    expect(notIn(valuesOf("z-index"), /^([1-5]|10)$/)).toEqual([]);
  });
});

it("spaces things by one scale", () => {
  const gaps = ["gap", "row-gap", "column-gap"].flatMap(valuesOf).flatMap((value) => value.split(" "));
  expect(notIn(gaps, /^(0|1px|2px|4px|6px|8px|12px|16px|20px|24px|28px|inherit)$/)).toEqual([]);
});

it("draws line icons only with Icon", () => {
  // The logo, the upscale marks and the drawings of a sheet and a card are not line icons.
  const drawings = ["Icon.tsx", "Logo.tsx", "UpscaleMark.tsx", "PagePreview.tsx", "AddCustomDialog.tsx"];
  const files = readdirSync("src/ui").filter((file) => file.endsWith(".tsx") && !drawings.includes(file));
  expect(files.filter((file) => readFileSync(`src/ui/${file}`, "utf8").includes("<svg"))).toEqual([]);
});

it("draws the arrow of every dropdown with Select", () => {
  const files = readdirSync("src/ui").filter((file) => file.endsWith(".tsx") && file !== "Select.tsx");
  expect(files.filter((file) => readFileSync(`src/ui/${file}`, "utf8").includes("<select"))).toEqual([]);
});

describe("contrast", () => {
  type Mode = 0 | 1;

  const colorOf = (token: string, mode: Mode): string => {
    const value = tokens.get(`--${token}`) ?? "";
    const colors = value.match(/#[\da-f]{6}/gi) ?? [];
    const color = value.startsWith("light-dark(") ? colors[mode] : colors[0];
    if (!color) throw new Error(`--${token} is not a plain color`);
    return color;
  };

  const luminance = (hex: string): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5]
      .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const contrast = (one: string, other: string): number => {
    const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
    return (light + 0.05) / (dark + 0.05);
  };

  const backgrounds = ["surface", "canvas", "accent-soft", "warning-soft"];
  const pairs: { needs: number; colors: string[]; on: string[] }[] = [
    { needs: 4.5, colors: ["text", "muted", "accent", "danger"], on: backgrounds },
    // --muted text changes to --text on this one.
    { needs: 4.5, colors: ["text"], on: ["canvas-hover"] },
    { needs: 4.5, colors: ["on-primary"], on: ["primary"] },
    { needs: 4.5, colors: ["paper-text"], on: ["paper", "paper-slot"] },
    { needs: 3, colors: ["control-line", "accent-core", "focus", "good", "bad"], on: backgrounds },
    { needs: 3, colors: ["paper-select", "paper-accent", "paper-good", "paper-bad", "paper-danger", "paper-cut"], on: ["paper"] },
  ];

  it("is enough to see what is pointed at on the canvas", () => {
    // --accent-soft is only 1.03:1 there in light mode, which was too faint to notice.
    for (const mode of [0, 1] as const) {
      expect(contrast(colorOf("canvas-hover", mode), colorOf("canvas", mode))).toBeGreaterThanOrEqual(1.15);
    }
    const filled = [...rules.matchAll(/([^{}]+)\{\s*background: var\(--canvas-hover\);\s*\}/g)].flatMap(([, names = ""]) => names.split(",").map((name) => name.trim()));
    expect(filled).toEqual([".recent-decks li button:hover", ".welcome-corner .menu > .icon-button:hover"]);
  });

  it.each([
    ["light", 0],
    ["dark", 1],
  ] as const)("is enough in %s mode", (_, mode) => {
    const tooLow = pairs.flatMap(({ needs, colors, on }) =>
      colors.flatMap((color) =>
        on
          .map((under) => ({ pair: `${color} on ${under}`, ratio: contrast(colorOf(color, mode), colorOf(under, mode)) }))
          .filter(({ ratio }) => ratio < needs)
          .map(({ pair, ratio }) => `${pair}: ${ratio.toFixed(2)}, needs ${needs}`),
      ),
    );
    expect(tooLow).toEqual([]);
  });
});
