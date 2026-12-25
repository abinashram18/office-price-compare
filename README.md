# office-price-compare

A weekday email that says where to buy a fixed list of office supplies most
cheaply, across Blinkit, Zepto, Swiggy Instamart, BigBasket and Flipkart Minutes.
Runs on Google Apps Script, with a Google Sheet as the only interface.

## Status

| Step | State |
|---|---|
| 1. Core logic (pack sizes, checks, fees, comparison, mock prices) | Done |
| 2. Sheet setup and real prices | Sheet built, not yet run in Google. Real prices waiting for the data check |
| 3. Email | Not started |
| 4. Daily run | Not started |
| 5. WhatsApp | Parked |
| 6. Guides and 5-day trial | Not started |

No real prices have been checked yet.

## Set up the Sheet

Do this signed in to the Google account that will own the Sheet.

1. Open https://script.google.com and click **New project**. Name it
   `Office price compare`.
2. Delete everything in `Code.gs`. Open [dist/Code.gs](dist/Code.gs), click the
   **Copy raw file** button, and paste.
3. Click the gear (**Project Settings**) and tick **Show "appsscript.json"
   manifest file in editor**.
4. Back in the editor, open `appsscript.json` and replace its contents with
   [src/appsscript.json](src/appsscript.json). Click **Save**.
5. In the function list next to **Debug**, choose `setup` and click **Run**.
6. Google asks for permission. Because this is your own unpublished script it
   warns that the app is not verified: choose **Advanced**, then **Go to Office
   price compare**, then **Allow**.
7. The log shows the link to your new Sheet. It is also in Google Drive.
8. Choose `turnOnEditChecks` and click **Run**. This creates one trigger that
   watches edits to the Sheet. It sends nothing.
9. In the Sheet, open **Settings** and fill in the pincode, latitude, longitude
   and email address. In **Fee Rules**, check each store's fees in its app.

Share the Sheet with the colleague, not the script.

## Tests

Needs Node 22 or newer. No packages to install.

```bash
npm test
```

After changing anything in `src/`, run `npm run paste` to rebuild `dist/Code.gs`.

## Never commit

API tokens, email addresses, phone numbers or the office location. This
repository is public. They belong in the Sheet or in Script Properties.
