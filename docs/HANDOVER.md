# Handover (26 Dec 2026)

## What exists
A Google Apps Script app: Sheet setup, product finding, weekday price check,
comparison with fees, email and Telegram, limits and alerts. `dist/Code.gs` is
the single file to paste into Apps Script. Setup steps are in the README.

## Tested and not tested
`npm test` passes. Every outside service in the tests is a stand-in.
First real runs, 26 Dec 2026: setup, the test email and `runNow` worked, and
`findProducts` returned real rows. Its first matching marked all 25 rows "Not
found"; three causes were fixed and are covered by tests on those rows
(`test/fixtures/apify-search.json`). Telegram, the daily trigger and a priced
check have not run for real.

## Check at the first real run
- Zepto returned nothing for four of five searches. The cause is not known.
- No search result had Bingo! Achaari Masti in 117 g (100 g and 2 x 56 g only),
  and only BigBasket had Lay's in 48 g.
- That `items` mode rows look like the search rows.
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
