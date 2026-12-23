# office-price-compare

A weekday email that says where to buy a fixed list of office supplies most
cheaply, across Blinkit, Zepto, Swiggy Instamart, BigBasket and Flipkart Minutes.
Runs on Google Apps Script, with a Google Sheet as the only interface.

## Status

| Step | State |
|---|---|
| 1. Core logic (pack sizes, checks, fees, comparison, mock prices) | Done |
| 2. Sheet setup and real prices | Not started |
| 3. Email | Not started |
| 4. Daily run | Not started |
| 5. WhatsApp | Parked |
| 6. Guides and 5-day trial | Not started |

Nothing is deployed yet and no real prices have been checked.

## Tests

Needs Node 22 or newer. No packages to install.

```bash
npm test
```

## Never commit

API tokens, email addresses, phone numbers or the office location. This
repository is public. They belong in the Sheet or in Script Properties.
