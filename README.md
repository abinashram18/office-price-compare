# office-price-compare

A weekday message, by email and Telegram, that says where to buy a fixed list of
office supplies most cheaply across Blinkit, Zepto, Swiggy Instamart, BigBasket
and Flipkart Minutes. Runs on Google Apps Script, with a Google Sheet as the only
interface. Prices come from one free Apify account.

## Status

The code is written and passes its tests, which use stand-ins for Google, Apify
and Telegram. **It has not run against the real services, and no real price has
been checked.**

## Set up (once)

Sign in to the Google account that will own the Sheet.

**1. Put the code in**
1. Open https://script.google.com and open the project `Office price compare`
   (or click **New project** and give it that name).
2. Delete everything in `Code.gs`. Open [dist/Code.gs](dist/Code.gs), click
   **Copy raw file**, paste, and click **Save**.
3. Click the gear (**Project Settings**) and tick **Show "appsscript.json"
   manifest file in editor**. Back in the editor, replace the contents of
   `appsscript.json` with [src/appsscript.json](src/appsscript.json) and save.
4. Choose `setup` next to **Debug** and click **Run**. Allow the permissions.
   Google says the app is not verified because it is your own script: choose
   **Advanced**, then **Go to Office price compare**, then **Allow**.

**2. Add the two keys** (never put them in the Sheet, in chat or in this
repository)
1. Create a free account at https://apify.com. No card is needed. Use one
   account only: Apify's terms forbid several.
2. Copy the API token from https://console.apify.com/settings/integrations.
3. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot` and
   follow it. Copy the token it gives.
4. In Apps Script: gear (**Project Settings**) → **Script Properties** → **Add
   script property**. Add `APIFY_TOKEN` and `TELEGRAM_BOT_TOKEN`.
5. In Telegram, open your new bot and press **Start**. For a team, make a group,
   add the bot and send `/start` in the group.
6. Run `connectTelegram`, then `sendTestMessage`. You should get an email and a
   Telegram message.

**3. Match your products**
1. In the Sheet, fill in **Settings** and check each store's fees in **Fee Rules**.
2. Run `findProducts`. It uses about 25 US cents of the free credit.
3. In **Store Links**, check each name and pack, then tick **Approved by human**.
   For an empty row, paste the product's link and run `findProducts` again.

**4. Try, then switch on**
1. Run `runNow`. With **Dry run** = Yes nothing is sent. Open the **Today** tab
   and compare a few prices with the store apps.
2. Set **Dry run** to No and run `runNow` again.
3. Run `turnOnDailyRun`. Messages then come at about 08:30 on weekdays.

Run `turnOnEditChecks` once too, so that changed links and new items are noticed.

## Cost

Apify's free plan gives $5 of use a month. Five items in five stores on weekdays
is about $1.09 a month; 20 items is about $4.58. When the credit runs out, the
message says so and gives no prices.

## Tests

Needs Node 22 or newer. No packages to install.

```bash
npm test
```

After changing anything in `src/`, run `npm run paste` to rebuild `dist/Code.gs`.

## Never commit

API tokens, email addresses, phone numbers or the office location. This
repository is public.
