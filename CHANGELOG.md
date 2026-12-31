# Changelog

What changed in ProxyCut, newest first. It was first called ProxyMoxy, and briefly DummyDeck, so older entries use those names. Dates are US Central time, and each number links to the pull request with the full details.

## December 31, 2026

### Features

- **One menu for Help, Settings and Advanced view.** Open it with the "…" button at the top right, beside Log in. If you are logged in, these are in your account menu instead. Advanced view is now a switch there, so it is no longer in Settings. ([#66](https://github.com/scratchloco/proxycut/pull/66))
- **Simple and Advanced views.** Simple shows only the basics: adding and removing cards, quantities, art, upscaling and printing. Advanced also has the tools to filter, group, move and select several cards. New people start in Simple. If you already have a saved deck or changed your print settings, you start in Advanced. Switch in Settings, under "View". ([#65](https://github.com/scratchloco/proxycut/pull/65) later removed Add Card from Simple.) ([#66](https://github.com/scratchloco/proxycut/pull/66) later moved this choice from Settings to the menu.) ([#64](https://github.com/scratchloco/proxycut/pull/64))
- **ProxyCut asks how you cut.** With your first deck, choose Hand cut or Silhouette Cameo. Your choice applies to every deck, and you can change it in Settings, under "Print format". You are not asked if you already have a saved deck or changed your print settings. ([#62](https://github.com/scratchloco/proxycut/pull/62))
- **Help and a tour.** The "?" beside Settings has steps for printing and cutting, and fixes for common problems. A short tour points out the main parts of the app. It is offered on the opening page and with your first deck, and you can play it again from Help. ([#66](https://github.com/scratchloco/proxycut/pull/66) later moved Help into the menu.) ([#60](https://github.com/scratchloco/proxycut/pull/60))
- **ProxyCut is now at proxycut.com.** The old address still works. It has a button that copies the decks, images and print settings saved in your browser to the new address. If you log in, your account's decks are at both. ([#58](https://github.com/scratchloco/proxycut/pull/58) later turned off the old address and removed the button.) ([#57](https://github.com/scratchloco/proxycut/pull/57))
- **Hide the card list for larger pages.** Use the tab on the edge of the list. The pages grow into the space, and return to their earlier size when you show the list again. You can still select cards and act on them while it is hidden. ([#53](https://github.com/scratchloco/proxymoxy/pull/53))

### Small changes and fixes

- Tooltips now show on a card's quantity, in the list and on the page, and on its upscale status, small picture ("Change art") and set name ("View on Scryfall"). ([#54](https://github.com/scratchloco/proxymoxy/pull/54))
- Click any empty space in a card's row in the list to select it, not just its name. The buttons, art and links in the row work as before. ([#55](https://github.com/scratchloco/proxymoxy/pull/55))
- The page preview now starts at "Fit width" instead of 100%, so a page fills the space beside the card list. "Zoom in" is off at that size, because a page cannot get any wider. ([#56](https://github.com/scratchloco/proxymoxy/pull/56))
- The old address, proxymoxy.recasper.workers.dev, is off. proxycut.com is the only address. ([#58](https://github.com/scratchloco/proxycut/pull/58))
- On the opening page, the deck link field is larger and rounder, and Get Deck is now inside it. The "Archidekt deck link" text above it is gone, and screen readers still read it. ([#59](https://github.com/scratchloco/proxycut/pull/59))
- Some older cards, such as Diminishing Returns, Brainstorm and Portent from the Masters Edition sets, no longer print with white streaks in the corners of their bleed. ([#61](https://github.com/scratchloco/proxycut/pull/61))
- The menu under the deck title shows the deck's name, and the pencil button beside it opens the field to rename it. My decks now starts with your saved decks, and "Add new deck" shows the form for a new one. ([#63](https://github.com/scratchloco/proxycut/pull/63))
- The Simple view no longer has Add Card. To add cards or tokens, switch to Advanced in Settings, under "View". ([#66](https://github.com/scratchloco/proxycut/pull/66) later moved this choice to the menu.) ([#65](https://github.com/scratchloco/proxycut/pull/65))
- On a phone, the "Saved" label beside the deck name is only a dot while you are logged out, which leaves room for the name. Tap it to see when the deck was last saved. ([#66](https://github.com/scratchloco/proxycut/pull/66))
- Log in, Print / Export PDF and the other buttons now have fully rounded ends, like Get Deck. The "…" menu button is only its icon, with no box behind it. ([#67](https://github.com/scratchloco/proxycut/pull/67))
- On Hand cut sheets, the cut marks at the paper's edges now start 3 mm from the bleed on every side, so the top and bottom marks are no longer much further away than the side ones. If your marks were set to "Near the paper's edge", they move to 3 mm once. You can pick it again in Settings, under "Print format". ([#68](https://github.com/scratchloco/proxycut/pull/68))
- Buttons and fields now share one height, and are larger on a phone, where they are easier to tap. Radio buttons match checkboxes, and labels use the same capitals everywhere, such as "Add card" and "Get deck". ([#69](https://github.com/scratchloco/proxycut/pull/69))
- The green "Saved" dot is darker, so it is easier to see, and it is a ring while the deck is saving. Shortcut hints on the actions for selected cards now also show when you use the keyboard. ([#69](https://github.com/scratchloco/proxycut/pull/69))
- The arrow in every dropdown has more space beside it, instead of sitting tight against the edge. ([#70](https://github.com/scratchloco/proxycut/pull/70))
- On the opening page, a recent deck and the "…" menu button now get an outline when you point at them, so they are easier to see. ([#72](https://github.com/scratchloco/proxycut/pull/72) later replaced the outline with a soft green.) ([#71](https://github.com/scratchloco/proxycut/pull/71))
- On the opening page, a recent deck and the "…" menu button no longer get an outline when you point at them. They turn a soft green instead, which is easier to see in light mode than it first was. ([#72](https://github.com/scratchloco/proxycut/pull/72))

## December 30, 2026

### Features

- **DummyDeck is now ProxyCut.** The app has a new name and a new logo, which also has its own dark mode version. The colors, the font and the web address are the same, and your saved decks, settings and backup files still work. ([#52](https://github.com/scratchloco/proxymoxy/pull/52))
- **ProxyMoxy is now DummyDeck.** The app has a new name, a new logo, Jade Emerald as its color and Quicksand as its font. The web address is the same, and your saved decks, settings and backup files still work. ([#52](https://github.com/scratchloco/proxymoxy/pull/52) later changed the name to ProxyCut and replaced the logo.) ([#51](https://github.com/scratchloco/proxymoxy/pull/51))
- **Teal colors are back.** Light mode, dark mode and the logos return to the original teal, replacing the orange from December 29. ([#51](https://github.com/scratchloco/proxymoxy/pull/51) later replaced teal with Jade Emerald.) ([#37](https://github.com/scratchloco/proxymoxy/pull/37))
- **Choose Cameo or Hand cut.** This is in Settings, under "Print format", and replaces the separate switches for marks. Each keeps its own settings. Hand cut can fit 9 cards on a portrait page, or print cards with no gap so that neighbors share one cut. You can also choose where cut marks go, their color, their thickness and their distance from the bleed. ([#44](https://github.com/scratchloco/proxymoxy/pull/44))
- **Help for every print setting.** Tap the "?" beside a setting to see what it is for. ([#45](https://github.com/scratchloco/proxymoxy/pull/45))
- **Settings opens one topic at a time.** Choose a topic, such as Print format or Theme, and its page slides in. Back returns to the list. Sheet measurements and the test sheet are now topics of their own. ([#46](https://github.com/scratchloco/proxymoxy/pull/46))
- **Name your decks.** Give a list a name when you paste it, or rename any saved deck. A re-sync from Archidekt keeps a name you chose. ([#47](https://github.com/scratchloco/proxymoxy/pull/47))
- **Print with or without bleed.** The choice is in Settings, under "Print format". It replaces the Bleed button by the zoom controls, which only changed the screen. Cuts stay in the same place, so Cameo cut files still fit. ([#47](https://github.com/scratchloco/proxymoxy/pull/47))
- **Choose between two upscalers.** This is in Settings, under "Upscaler". Smooth art is the one you had. Crisp text is new: letters are cleaner, but the printed dots in the art stay visible. Cards you already upscaled keep their pictures when you switch. You can redo one card, or start the whole deck over and undo that. ([#49](https://github.com/scratchloco/proxymoxy/pull/49))
- **Mix two-sided cards with the rest.** Turn this on in Settings, under "Print format", and two-sided cards fill the space after your other cards instead of starting their own page. That can save a sheet. It is off by default, and each deck keeps its own choice. ([#50](https://github.com/scratchloco/proxymoxy/pull/50))

### Small changes and fixes

- On the opening page, Settings moved to the top right corner and Get Deck moved to the right of the link field. ([#59](https://github.com/scratchloco/proxycut/pull/59) later moved Get Deck inside the field.) ([#39](https://github.com/scratchloco/proxymoxy/pull/39))
- Menus are wider, so items such as "Search by Name" stay on one line. ([#38](https://github.com/scratchloco/proxymoxy/pull/38))
- The keyboard focus outline shows on all four sides of every menu item. "All saved decks" is now called "My decks". ([#40](https://github.com/scratchloco/proxymoxy/pull/40))
- The M in the logo and the browser tab icon is now all one darker teal. ([#51](https://github.com/scratchloco/proxymoxy/pull/51) later replaced it with a new logo.) ([#41](https://github.com/scratchloco/proxymoxy/pull/41))
- Every pull request now adds its own line to this changelog. ([#43](https://github.com/scratchloco/proxymoxy/pull/43))
- Paper presets are no longer in Settings. The one you were using stays in effect, and the others stay saved. The gap, bleed and back alignment are now in "Sheet measurements" under "Print format". ([#46](https://github.com/scratchloco/proxymoxy/pull/46) later made "Sheet measurements" its own topic.) ([#45](https://github.com/scratchloco/proxymoxy/pull/45))
- On a phone, a card gap that is too big for the paper no longer pushes Settings partly off the screen. Clicking outside a window closes it, unless that would lose something you entered. ([#47](https://github.com/scratchloco/proxymoxy/pull/47))
- The keyboard focus outline shows on all four sides everywhere, including the topics in Settings, the toolbar and the card buttons. The earlier fix only covered menus. ([#48](https://github.com/scratchloco/proxymoxy/pull/48))

## December 29, 2026

### Features

- **Log in to save decks online.** People who were invited can open their decks and paper presets on any device. ProxyMoxy still works without a login. ([#28](https://github.com/scratchloco/proxymoxy/pull/28))
- **My cards.** When you are logged in, custom cards are saved to your account, apart from any deck. Add them to other decks, or print them by themselves. ([#30](https://github.com/scratchloco/proxymoxy/pull/30))
- **Group cards by kind.** One tap moves all cards of a type, or all full art or borderless cards, to their own pages. "Reset to fewest pages" packs the deck together again. ([#33](https://github.com/scratchloco/proxymoxy/pull/33))
- **Page names.** Grouped pages are named after their group, and you can rename any page. ([#34](https://github.com/scratchloco/proxymoxy/pull/34))
- **Card buttons on the page previews.** Move, remove or change the quantity of a card right on its page. ([#35](https://github.com/scratchloco/proxymoxy/pull/35))
- **Print again without starting over.** Print only what is new or changed, make a correction set of copies that came out badly, save a print list, or fill a page with one card. ([#19](https://github.com/scratchloco/proxymoxy/pull/19))
- **Search for cards by name,** and leave blank slots on a page. Custom art uploaded to Archidekt now loads too. ([#21](https://github.com/scratchloco/proxymoxy/pull/21))
- **New opening page.** It has one field for a deck link, with your recent decks below. ([#22](https://github.com/scratchloco/proxymoxy/pull/22))
- **Paste a whole decklist into the link field.** This came with support for Moxfield and MTGGoldfish links, which was removed later the same day. ([#24](https://github.com/scratchloco/proxymoxy/pull/24))

### Small changes and fixes

- Moxfield and MTGGoldfish links now show a message that asks you to paste the decklist instead, because those links only led to copying the list by hand. ([#36](https://github.com/scratchloco/proxymoxy/pull/36))
- Log in moved to the top right corner, with an account menu once you are logged in. ([#29](https://github.com/scratchloco/proxymoxy/pull/29))
- Choosing a card selects only that card. A Select button turns on choosing several. ([#20](https://github.com/scratchloco/proxymoxy/pull/20))
- Upscaled art is marked with a wand and a green check, and other art with a wand and a red x. ([#31](https://github.com/scratchloco/proxymoxy/pull/31))
- Upscale icons on the page previews are off by default, with a button above the pages to show them. ([#32](https://github.com/scratchloco/proxymoxy/pull/32))
- Two-sided pages are numbered as a pair, such as 13F for the front and 13B for the back. ([#26](https://github.com/scratchloco/proxymoxy/pull/26))
- Settings holds only what has no other place in the app. ([#25](https://github.com/scratchloco/proxymoxy/pull/25))
- Light and dark mode changed to AetherGate's orange. This was undone on December 30. ([#23](https://github.com/scratchloco/proxymoxy/pull/23))
- The readme starts with the link to the app and how to make a deck. ([#27](https://github.com/scratchloco/proxymoxy/pull/27))

## December 28, 2026

### Features

- **Turn a decklist into pages.** Paste an Archidekt link or a decklist, check every page, and change or move cards with undo. ([#1](https://github.com/scratchloco/proxymoxy/pull/1))
- **PDFs that are ready to print.** One file for one-sided sheets and one for two-sided sheets, with bleed, page labels and optional card backs. ([#4](https://github.com/scratchloco/proxymoxy/pull/4))
- **Test sheet and cut files.** Check your printer and Silhouette Cameo before you print a deck. ([#2](https://github.com/scratchloco/proxymoxy/pull/2))
- **Marks for cutting by hand.** The marks for the Cameo are now called Cameo Marks and can be turned off. ([#18](https://github.com/scratchloco/proxymoxy/pull/18))
- **Upscale card art in the browser.** Doubles the detail of card art, with a slider to compare it with the original. ([#14](https://github.com/scratchloco/proxymoxy/pull/14))
- **Upscale one card, or only the cards you select.** ([#17](https://github.com/scratchloco/proxymoxy/pull/17))
- **Choose the art.** Pick any version of a card, get a warning about blurry scans, add the tokens your deck makes, and save settings for each paper. ([#7](https://github.com/scratchloco/proxymoxy/pull/7))
- **Refresh from Archidekt, select several cards, and add custom cards.** You review every change from Archidekt before it is made. ([#3](https://github.com/scratchloco/proxymoxy/pull/3))
- **Saved decks.** Decks save in the browser as you work, with a list of recent decks and a backup file. ([#5](https://github.com/scratchloco/proxymoxy/pull/5))
- **Drop a card in an exact spot.** Before, dragging a card within its own page did nothing. ([#16](https://github.com/scratchloco/proxymoxy/pull/16))
- **New look.** Adds the logo, the teal colors, dark mode and a one-row header. ([#10](https://github.com/scratchloco/proxymoxy/pull/10))
- **New card list.** Shorter rows, hidden maybeboard and basic lands, and highlighting that links the list to the pages. ([#11](https://github.com/scratchloco/proxymoxy/pull/11))

### Small changes and fixes

- Refreshing from Archidekt keeps the deck's order, and new cards go at the end. ([#6](https://github.com/scratchloco/proxymoxy/pull/6))
- Switch decks from the deck title in the header. ([#12](https://github.com/scratchloco/proxymoxy/pull/12))
- The options moved into a Settings window. ([#8](https://github.com/scratchloco/proxymoxy/pull/8))
- Decks, printing and Settings open from icon buttons at the top right. ([#9](https://github.com/scratchloco/proxymoxy/pull/9))
- Buttons in the card list are simpler, and rows stay one height. ([#15](https://github.com/scratchloco/proxymoxy/pull/15))
- Buttons, menus and dialogs have rounder corners. ([#13](https://github.com/scratchloco/proxymoxy/pull/13))
