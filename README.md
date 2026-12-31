# <picture><source media="(prefers-color-scheme: dark)" srcset="public/proxycut-logo-full-dark.svg"><img src="public/proxycut-logo-full.svg" alt="ProxyCut" height="64"></picture>

ProxyCut turns a Magic: The Gathering decklist into sheets you can print and cut, for personal playtesting.

**Open it here: [proxycut.com](https://proxycut.com)**

It runs in your browser. There is nothing to install, and you do not need an account.

## Make a deck

1. **Paste an Archidekt deck link** and choose Get deck. Private decks do not load.
   - **For a deck from Moxfield, MTGGoldfish or anywhere else,** copy the decklist there and choose "Paste a decklist instead". Lists with set codes and collector numbers get the exact versions. Some MTGGoldfish cards may ask you to confirm the version.
2. **Check the pages.** Each US Letter sheet holds 8 cards, or 9 in portrait. Change quantities or remove cards, and undo anything. In the Advanced view, you can also drag cards to another spot, from the list or on the pages.
3. **Upscale the art** if you want sharper prints. This step is optional.
4. **Choose Print / Export PDF.** You get one file for one-sided sheets and one for two-sided sheets, depending on what the deck needs.
5. **Print at 100% with borderless off,** then cut with a Silhouette Cameo or by hand.

Before your first deck, print and cut the test sheet. It is in Settings, under "Test sheet and cut files", with step-by-step instructions. Settings is in the menu at the top right.

## What it can do

- **Choose the art.** Pick another version of any card, find sharper versions of blurry scans, or use your own image.
- **Add cards.** Search by name, add custom cards, or add the tokens your deck makes.
- **Keep your own cards.** When you are logged in, custom cards you add are saved to My cards, apart from any deck. Add them to other decks, or print them by themselves.
- **Group cards by type.** Choose Group, then a kind of card, such as nonbasic lands or full art. All of them move to their own pages, named after the group. "Reset to fewest pages" packs everything together again.
- **Name your decks.** Give a list a name when you paste it, or rename any deck from the menu under its title. A re-sync keeps a name you chose.
- **Name your pages.** Choose "Rename page" from a page's menu in the card list. The page number stays beside the name.
- **Print backs.** Double-faced cards print with each back placed behind its front, or with both faces on one side. You can also add your own card back image.
- **Mix two-sided cards with the rest.** Double-faced cards get their own pages unless you turn this on under "Print format" in Settings. It can save a sheet. Each deck has its own choice.
- **Upscale.** Doubles the detail of card art, to about 600 dots per inch, on your own device. Settings has two upscalers: "Smooth art" (Real-ESRGAN) and "Crisp text" (WinkyUpscaler 2). A switch only affects cards you upscale after it, unless you start the deck over. You can also bring in pictures from [Upscayl](https://github.com/upscayl/upscayl).
- **Keep up with your deck.** Re-sync a deck from Archidekt, then choose which changes to accept.
- **Print again.** Print only what is new or changed, make a correction set of copies that came out badly, or save a print list of cards you pick.
- **Choose how you cut.** Under "Print format" in Settings, pick Silhouette Cameo or Hand cut. The app also asks with your first deck. Each has its own settings, and switching keeps both. Hand cut sheets can be landscape (8 cards) or portrait (9 cards), with a gap between cards or none.
- **Print with or without bleed.** The choice is under "Print format" in Settings. The cuts stay in the same place either way, so your Cameo cut file still fits.
- **Choose a Simple or Advanced view.** Simple shows only the basics: quantities, art, removing cards, upscaling and printing. Advanced adds the tools to add, filter, group, move and select several cards. New people start in Simple. Switch with "Advanced view" in the menu at the top right.
- **Get help.** Help, in the menu at the top right, has steps for printing and cutting, fixes for common problems, and a short tour of the app. In Settings, tap the "?" beside a print setting to see what it does.

## Cut the cards

**With a Silhouette Cameo:** this is how ProxyCut starts. Sheets print with registration marks. Cutting needs Silhouette Studio on your computer. Download the cut file from "Test sheet and cut files" in Settings: DXF, or SVG for paid editions of Studio. The same cut file fits every deck until you change the gap between cards.

**By hand:** choose Hand cut under "Print format" in Settings. Then choose the page layout, where the cut marks go, their color, their thickness and their distance from the bleed. With no gap, neighboring cards share one cut, so cut down the middle of the mark between them.

## Good to know

- **Without a login, decks are saved only in the browser you made them in.** They do not sync between devices, and clearing the browser's data deletes them. Safari can also delete them after 7 days of use without a visit. To move or protect them, download a backup in Settings and restore it in the other browser.
- **People who were invited can log in** at the top right to save decks, print settings and My cards online and open them on any device. If two devices change the same deck, both versions are kept. The images in My cards are saved online too. Other pictures you add, such as card backs, and upscaled art stay on the device where you added or made them.
- **Upscaling needs a browser with WebGPU.** Start with Chrome on a Mac. A computer is faster than a phone.
- **Not tested yet:** printing and cutting on real paper, Safari, real phones, and lists copied from the real Moxfield and MTGGoldfish sites. Testing so far has been in Chrome, at desktop and phone sizes. The sheet measurements are starting values, so rely on your own test sheet.

## For developers

You only need this section to change ProxyCut or host your own copy.

### Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints.

### Put it online

ProxyCut runs on Cloudflare's free plan, as a page plus a small helper that fetches Archidekt decks and their custom card pictures. Sign in with `npx wrangler login`, then:

```sh
npm run deploy
```

The address is under `routes` in `wrangler.jsonc`, and its domain has to be in your Cloudflare account. For a copy of your own, change it, or remove `routes` and set `workers_dev` to `true` to use the free workers.dev address.

### Let people log in

This is optional. Without it, ProxyCut shows nothing about accounts. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/) handles the login, so ProxyCut never sees a password.

1. In Zero Trust, add "One-time PIN" as an identity provider.
2. Create a self-hosted application for your address with the path `api/account/*`, and a policy that allows the email addresses you invite. If the app has several addresses, add each one to this same application. Without the path, the whole site needs a login.
3. In `wrangler.jsonc`, set `ACCESS_TEAM` to `https://<your team>.cloudflareaccess.com` and `ACCESS_AUDIENCE` to the application's audience tag, then deploy. Neither one is secret.

Each person's decks and cards are in a Durable Object of their own. Someone you remove from the policy can no longer log in, but their decks and cards stay. Cloudflare's free plan holds 5 GB for everyone together.

### Work on it

`npm run check` runs the type check, lint, tests and build.

| Folder | What it does |
| --- | --- |
| `src/import` | Reads Archidekt decks and pasted lists, and finds each version on Scryfall |
| `src/core` | Decides what goes on each page and where everything sits on the sheet, in millimetres |
| `src/export` | Prepares card art and writes PDFs |
| `src/upscale` | Runs the upscaling models with WebGPU. `tools/pack-upscale-model.py` makes `model.bin`, and `tools/pack-winky-model.py` makes `winky.bin` |
| `src/storage` | Saves decks in the browser or an account, and makes and restores backup files |
| `src/ui` | The screen |
| `worker` | The helper that fetches Archidekt decks and their custom card pictures, and saves the decks and cards of people who log in |

Never commit card images, decklists or print files. This repository is public.
