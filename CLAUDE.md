# office-price-compare

Daily quick-commerce price comparison for an office admin team in India.
Standalone Google Apps Script + Google Sheet. This repository is PUBLIC.

## Commands
- `npm test` (Node 22+, built-in `node:test`, no dependencies)
- `npm run paste` rebuilds `dist/Code.gs` after any change in `src/`

## Structure
- `src/main.js` setup and one price check; `src/daily.js` daily run and hand-run functions
- `src/sheets.js` all Sheet access; `src/config.js` settings
- `src/apify-client.js` calls to Apify; `src/send.js` email and Telegram
- `src/logic/` pure logic, no Google services: packs, money, validate, fees, compare,
  mapping, find, safe, run, report, message, email
- `dist/Code.gs` generated single file for pasting into Apps Script; never edit
- `src/providers/` `provider.js` (result shape), `apify.js`, `mock.js`
- `test/` `load.js` runs source files in one shared scope with `node:vm`;
  `fake-google.js` stands in for Google's services
- `docs/DECISIONS.md` choices, reasons, provider facts; `docs/HANDOVER.md` current state

## Hard limits
- Never request store websites or apps, log in to them, or bypass bot protection.
  Prices come only through the provider's documented API.
- Never place orders or touch a cart.
- One Apify account only. Apify's terms (4.3) forbid several.
- Never invent, estimate or carry forward a price. Missing means "not available".
- Never substitute a brand or pack size silently.
- No secrets or personal data in Git, code, logs or tests.
- Ask before: pushing to Apps Script, creating a trigger, sending a real message,
  or using more than 20 provider credits in a phase.

## Conventions
- Plain JavaScript (V8) with JSDoc. No bundler, no TypeScript.
- Top-level `function` declarations only; private helpers end in `_`.
- Money is integer paise; round only for display, in Indian format.
- Write the failing test first. Never guess a provider field: use docs or a saved
  real response.
