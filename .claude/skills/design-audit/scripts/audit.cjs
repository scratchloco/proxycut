/*
 * Opens every main screen of the running app and checks it. See ../SKILL.md.
 * node audit.cjs <folder for pictures> [desk-light|desk-dark|phone-light|phone-dark]
 */
const { mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { chromium } = require("playwright");

const APP = process.env.APP_URL ?? "http://localhost:5199/";
const [folder, onlyMode] = process.argv.slice(2);
if (!folder) throw new Error("Say which folder to save the pictures in.");
mkdirSync(folder, { recursive: true });

const AXE = readFileSync(require.resolve("axe-core/axe.min.js", { paths: [process.cwd()] }), "utf8");
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** May be smaller than a finger on a phone. The same list, with reasons, is in design-accessibility. */
const SMALL = ".link, .card-row *, .slot-actions *, .saved-pill, .hint a";
/** Heights that are not from the control tokens. The same list is in design-tokens. */
const OTHER_HEIGHTS =
  "textarea, .link, .card-row *, .slot-spot *, .saved-pill, .page-strip *, .saved-deck-open, .settings-topics *, .import-line *, .sidebar-toggle, .choice *, .pick-copy, .cutting-question *, .hint a, [role^=menuitem]:has(.hint)";

const ART = "https://cards.scryfall.io/art.png";
const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const card = (name, i) => {
  const pictures = { normal: ART, png: ART, small: ART, large: ART };
  const faces = name.split(" // ");
  return {
    id: `card-${i}`, oracle_id: `oracle-${i}`, name, set: "tst", set_name: "Test set", collector_number: `${i + 1}`,
    scryfall_uri: "https://scryfall.com/", border_color: "black", image_status: "highres_scan", type_line: "Artifact", lang: "en",
    ...(faces.length > 1 ? { card_faces: faces.map((face) => ({ name: face, image_uris: pictures })) } : { image_uris: pictures }),
  };
};
const CARDS = ["Sol Ring", "Llanowar Elves", "Delver of Secrets // Insectile Aberration", "Command Tower", "Counterspell"].map(card);
const DECKLIST = "1 Sol Ring\n4 Llanowar Elves\n1 Delver of Secrets\n1 Command Tower\n9 Counterspell";

const found = new Map();
const report = (kind, what, where) => {
  const key = `${kind}: ${what}`;
  found.set(key, [...(found.get(key) ?? []), where]);
};

/** Runs inside the page. */
async function inspect({ rules, small, otherHeights }) {
  const top = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document;
  const { violations } = await window.axe.run(top, { runOnly: rules });
  const isFinger = matchMedia("(hover: none)").matches;
  const heights = isFinger ? [44] : [32, 40, 44];
  const problems = violations.flatMap(({ id, nodes }) => nodes.map((n) => ["axe", `${id} ${n.target.join(" ")}. ${n.any[0]?.message ?? ""}`]));
  for (const element of top.querySelectorAll("button, a, input, select, textarea")) {
    const box = element.getBoundingClientRect();
    if (box.width === 0) continue;
    const isChoice = ["checkbox", "radio", "file", "range"].includes(element.type);
    const target = (isChoice && element.labels?.[0]?.getBoundingClientRect()) || box;
    const width = Math.round(Math.max(box.width, target.width));
    const height = Math.round(Math.max(box.height, target.height));
    const name = `${element.tagName.toLowerCase()}.${element.className || element.type} "${(element.ariaLabel ?? element.textContent ?? "").trim().slice(0, 40)}"`;
    const isInText = element.matches(".hint a");
    if (!isInText && element.type !== "range" && Math.min(width, height) < (isFinger && !element.matches(small) ? 44 : 24) && !(isChoice && height >= 32)) {
      problems.push(["size", `${name} is ${width} by ${height}`]);
    }
    // One that wraps onto more lines is taller.
    if (!isChoice && !element.matches(otherHeights) && height < 48 && !heights.includes(height)) problems.push(["height", `${name} is ${height}`]);
  }
  const extra = document.documentElement.scrollWidth - innerWidth;
  if (extra > 0) problems.push(["scroll", `${extra}px too wide`]);
  return problems;
}

async function audit(browser, mode) {
  const [device, colorScheme] = mode.split("-");
  const isPhone = device === "phone";
  const context = await browser.newContext({
    viewport: isPhone ? { width: 390, height: 844 } : { width: 1360, height: 850 },
    hasTouch: isPhone, isMobile: isPhone, colorScheme, reducedMotion: "reduce",
  });
  const open = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await context.route("https://api.scryfall.com/**", (route) =>
    route.fulfill({ contentType: "application/json", headers: open, body: JSON.stringify({ data: CARDS, not_found: [], has_more: false, total_cards: CARDS.length }) }),
  );
  await context.route("https://cards.scryfall.io/**", (route) => route.fulfill({ contentType: "image/png", headers: open, body: DOT }));
  await context.route("**/api/**", (route) => route.fulfill({ status: 401, body: "{}" }));
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.on("pageerror", (error) => report("error", error.message, mode));

  let count = 0;
  const visit = async (name, go) => {
    try {
      await go();
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(folder, `${mode}-${name}.png`) });
      for (const [kind, what] of await page.evaluate(inspect, { rules: RULES, small: SMALL, otherHeights: OTHER_HEIGHTS })) report(kind, what, `${mode}/${name}`);
      count += 1;
    } catch (error) {
      report("missed", `${name}. ${error.message.split("\n")[0]}`, mode);
    }
  };
  const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" }).first();
  const item = (name) => page.getByRole("menuitem", { name });
  const escape = () => page.keyboard.press("Escape");
  const closeDialogs = async () => {
    for (let i = 0; i < 3 && (await page.locator("dialog[open]").count()) > 0; i += 1) {
      await escape();
      await page.waitForTimeout(80);
    }
  };

  await page.goto(APP);
  await page.evaluate(AXE);
  await visit("home", () => button("Get deck").waitFor());
  await visit("home-error", async () => {
    await page.getByLabel("Archidekt deck link").fill("nope");
    await button("Get deck").click();
  });
  await visit("home-menu", () => button("Menu").click());
  await escape();
  await visit("add-deck", async () => {
    await button("Paste a decklist instead").click();
    // Not there when there are no saved decks yet.
    const add = button("Add new deck");
    if ((await add.count()) > 0) await add.click();
    await page.locator("dialog textarea").waitFor();
  });
  await visit("cutting-question", async () => {
    await page.locator("dialog textarea").fill(DECKLIST);
    await button("Load deck").click();
    await page.locator(".cutting-question").waitFor();
  });
  await visit("simple", async () => {
    await page.locator(".cutting-question button").first().click();
    await page.locator(".card-row").first().waitFor();
  });
  await visit("tour", () => button("Take the tour").click());
  await closeDialogs();
  await visit("advanced", async () => {
    await button("Menu").click();
    await page.getByRole("menuitemcheckbox").click();
    await escape();
    await button("Add card").waitFor();
  });
  await visit("deck-panel", () => page.locator(".deck-name").click());
  await visit("deck-rename", () => button(/^Rename/).click());
  await escape();
  await escape();
  await visit("add-menu", () => button("Add card").click());
  await escape();
  await visit("page-menu", () => button("More for page 1").click());
  await escape();
  await visit("selected", () => page.locator("button.card-name").first().click());
  await visit("selected-more", () => button("More").click());
  await visit("move", () => button("Move to page").click());
  await closeDialogs();
  await button("Clear").click();
  await visit("selecting", () => button("Select several cards").click());
  await button("Done selecting").click();
  await visit("versions", () => page.locator(".card-row button.thumbnail").first().click());
  await closeDialogs();
  await visit("group", () => button("Group cards").click());
  await closeDialogs();
  await visit("search", async () => {
    await button("Add card").click();
    await item("Search by name").click();
    await page.locator("dialog input[type=search]").fill("sol");
    await page.keyboard.press("Enter");
    await page.locator("dialog .choice").first().waitFor();
  });
  await closeDialogs();
  await visit("custom", async () => {
    await button("Add card").click();
    await item("Custom card").click();
  });
  await closeDialogs();
  await visit("upscale", () => button("Upscale art").click());
  await closeDialogs();
  await visit("print", () => button("Print / Export PDF").click());
  await closeDialogs();
  for (const window of ["Settings", "Help"]) {
    await visit(window.toLowerCase(), async () => {
      await button("Menu").click();
      await item(window).click();
    });
    for (const topic of await page.locator("dialog [data-topic]").evaluateAll((all) => all.map((one) => one.dataset.topic))) {
      await visit(`${window.toLowerCase()}-${topic}`, () => page.locator(`dialog [data-topic="${topic}"]`).click());
      await button(`Back to ${window}`).click();
    }
    await closeDialogs();
  }
  await context.close();
  return count;
}

(async () => {
  const modes = onlyMode ? [onlyMode] : ["desk-light", "desk-dark", "phone-light", "phone-dark"];
  const browser = await chromium.launch();
  const counts = await Promise.all(modes.map((mode) => audit(browser, mode)));
  await browser.close();
  for (const [what, where] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${what}\n    ${where.length}x: ${where.slice(0, 4).join(", ")}`);
  }
  console.log(`Checked ${counts.map((count, i) => `${count} screens in ${modes[i]}`).join(", ")}. Pictures are in ${folder}.`);
})();
