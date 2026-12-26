# Decisions and confirmed facts

## Agreed so far (23 Dec 2026)
- First version sends email only, on free plans. WhatsApp is parked.
- Provider: Apify actor `quickcommerceapi/quickcommerce-prices` (free plan).
  QuickCommerceAPI stays possible as a second adapter.
- Fee rules are checked in the apps by the admin colleague. 0 means no such fee.
- No memberships: compare normal prices.
- Amul Taaza: the 1 L carton for now.
- Run at about 08:30 IST on weekdays, holidays included.

## Agreed 26 Dec 2026
- Messages go by email and Telegram.
- One free Apify account. No switching between accounts (Apify terms, 4.3).
- Reading store pages with a browser on the office computer was considered and
  dropped as too much work to run.

## The daily run
- Apify is called with start, wait and collect, not the one-step call, so a slow
  run can be collected later instead of being paid for twice.
- Only a "too busy" reply to the start call is retried, since any other failure
  may already have started a paid run.
- The monthly budget and the cost column are estimates at Rs 90 to the dollar.
  Apify's own limit is the real one.
- A product found by search is filled in only if exactly one result has the right
  brand, pack and every word of the item name. A person still approves it.
- A failed day sends "No prices today" and clears the Today tab.

## Rules in the code
- A blank fee value makes a total "fees unknown" only when the total needs it.
  A blank minimum order means there is none.
- A price flagged "check price" is still used.
- The comparison tries single items, pairs and threshold-filling groups, from
  several starting points. It is not exhaustive. On 1,500 random lists near fee
  thresholds it was never more than Rs 20 above the true cheapest.
- In the daily run only errors count towards the "more than
  half failed" rule, not out-of-stock or not-sold-here.

## The Sheet
- Setup creates the spreadsheet and keeps its ID in Script Properties, so nobody
  copies IDs by hand.
- One generated file (`dist/Code.gs`) is pasted into the editor, so `clasp` is not
  needed yet. It only joins the source files.
- A hidden "Checked for" column records the item and link that were approved. If
  either changes, the price is not used until approved again.
- The pack size is checked again on every run.
- People can edit only the columns meant for them. Script columns are protected.

## Provider facts (from public docs, 23 Dec 2026; not tested with a key)
- Apify: $1.99 per 1,000 items found, $0.99 per 1,000 search results. Free plan
  $5 a month; services pause when it is used up.
- Apify rows have no per-order limit field.
- QuickCommerceAPI: `/v1/item` returns `data.items[]`; Swiggy can return several
  variants, so match on `item_id`, never take the first.
- `/v1/items` takes up to 10 IDs per store.
- Link resolving is documented for all five stores, including share links.
- Credit packs expire: Rs 500 buys 2,500 credits for 30 days.
- Stock counts are not reported for Swiggy, BigBasket or Minutes.
- Docs disagree on whether a "not sold here" reply costs a credit.

## Still unknown
- Whether provider prices match the apps at the office location.
- Real out-of-stock and pack-size formats for each store.
- Whether item IDs are the same on both providers.

## Limits that affect the design
- At 25 items on 5 stores, weekdays: about 2,750 lookups (about $5.50) a month,
  just over Apify's free $5.
