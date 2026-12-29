# <img src="public/proxymoxy-logo-full.svg" alt="ProxyMoxy" height="64">

A web page that turns a Magic: The Gathering decklist into sheets you can print and cut, for personal playtesting.

Paste a link from Archidekt, Moxfield or MTGGoldfish, or a decklist. ProxyMoxy finds the exact versions on Scryfall and shows every page next to a card list grouped by page. Change quantities, remove cards or move them between pages, and undo anything. Pick another version of any card, find sharper versions of blurry scans, and add the tokens your deck makes. Choose Select to pick several cards and remove them or give them their own sheet. Add your own card images. Refresh a linked deck to see what changed on the deck site. Archidekt decks load by themselves. Moxfield and MTGGoldfish do not allow that, so ProxyMoxy shows how to copy the list from them.

Download the deck as PDFs, with bleed and Silhouette Cameo registration marks (or marks for cutting by hand): one file for one-sided sheets and one for two-sided sheets, where every back lines up behind its front. Double-faced cards can also print with both faces on one side. Your own card back image is optional.

Decks save in your browser as you work, with your own images. Each paper preset keeps its own measurements, back alignment and notes. Reopen recent decks, or move them to another browser with a backup file.

Upscale card art to about 600 dots per inch in the browser, on your own graphics chip, or bring in pictures from Upscayl. Every card shows its status, and you can compare before and after or keep the original.

Print again without starting over: only the cards that are new or changed since the last PDF, a correction set of the copies that printed or cut badly, or a print list saved from any cards you pick.

A two-sided test sheet and matching cut file check your printer and cutter.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints.

## Put it online

ProxyMoxy runs on Cloudflare's free plan, as a page plus a small helper that fetches Archidekt decks. Sign in with `npx wrangler login`, then:

```sh
npm run deploy
```

## Work on it

`npm run check` runs the type check, lint, tests and build.

| Folder | What it does |
| --- | --- |
| `src/import` | Reads Archidekt decks and lists from other sites, and finds each version on Scryfall |
| `src/core` | Decides what goes on each page and where everything sits on the sheet, in millimetres |
| `src/export` | Prepares card art and writes PDFs |
| `src/upscale` | Runs the upscaling model with WebGPU. `tools/pack-upscale-model.py` makes `model.bin` |
| `src/storage` | Saves decks in the browser, and makes and restores backup files |
| `src/ui` | The screen |
| `worker` | The helper that fetches Archidekt decks |

Never commit card images, decklists or print files. This repository is public.
