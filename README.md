# Budget Tracker

Open `index.html` in your browser. It starts in demo mode with sample data.

## Connect your Google Sheet (once)

1. Create a new blank Google Sheet at sheets.new and name it "Budget".
2. In the sheet, open **Extensions > Apps Script**.
3. Delete what is there, paste all of `apps-script/Code.gs`, and save.
4. Choose `setup` in the function list and press **Run**. Approve the permission prompt
   (it is your own script asking to edit your sheet).
5. Copy the secret key shown in the execution log.
6. Press **Deploy > New deployment**, choose type **Web app**, set *Execute as* **Me** and
   *Who has access* **Anyone**, then **Deploy**. Copy the web app URL (ends in `/exec`).
7. In the tracker, open **Settings**, paste the URL and key, and press **Connect**.

"Anyone" means anyone with the URL can reach the script, but it refuses every data request
without your secret key. Do not share the key. To replace it, delete `KEY` under
Apps Script **Project Settings > Script Properties** and run `setup` again.

If you change `Code.gs` later, use **Deploy > Manage deployments > Edit > New version**
so the URL stays the same.

## Good to know

- You can type rows straight into the sheet. Use dates as `2026-12-23` and type as
  `income` or `expense`. Reload the tracker to see them.
- Recurring entries are added when you open the tracker, not while it is closed.
- Changing currency changes the label only; amounts are not converted.
- The URL and key are saved in the browser you connect from.

## Later

- **Open to other people:** replace `SheetStore` in `store.js` with a Google sign-in and
  Sheets API version. The single secret key is meant for one user only.

## Put it on your phone (GitHub Pages)

1. Push this folder to a GitHub repository. On a free account, Pages needs the repository
   to be **public**. The files hold no URL, key or budget data.
2. In the repository, open **Settings > Pages**, choose **Deploy from a branch**, then
   `main` and `/ (root)`.
3. Open the Pages link on your phone. iPhone (Safari): **Share > Add to Home Screen**.
   Android (Chrome): **menu > Add to Home screen**.
4. Open the new icon, go to **Settings**, and enter your web app URL and secret key.
