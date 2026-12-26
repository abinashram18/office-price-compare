# Handover (26 Dec 2026)

## What exists
A Google Apps Script app: Sheet setup, product finding, weekday price check,
comparison with fees, email and Telegram, limits and alerts. `dist/Code.gs` is
the single file to paste into Apps Script. Setup steps are in the README.

## Tested and not tested
`npm test` passes. Every outside service in the tests is a stand-in.
**Never run against real Apify, Telegram, MailApp or real triggers.** The owner's
Sheet was set up with an earlier version of the code; the new version adds two
permissions and no columns.

## Check at the first real run
- The `quantity` text each store returns. `logic/packs.js` accepts forms such as
  `48 g`, `1 L` and `2 x 48 g`; anything else shows as "pack size does not match".
- That rows come back with `platform` equal to the input names (`BlinkIt`,
  `Zepto`, `Swiggy`, `BigBasket`, `Minutes`) and search rows with `query`.
- That Apify accepts the small `maxTotalChargeUsd` cap on each run.
- That a pasted `instamart.in` link resolves.
- Prices against the apps at the office location.

## Open question for the owner
Lay's is listed as 48 g. One Instamart page showed 52.9 g. The list has not been
changed.

## Rules that stay
The hard limits in `CLAUDE.md`. In particular: one Apify account. Apify's General
Terms, section 4.3, forbid creating or using several Personal Accounts, directly
or through other people, unless Apify authorises it.

## Not done
WhatsApp (parked). The five-working-day trial: at least 95% exact matches and no
wrong products.
