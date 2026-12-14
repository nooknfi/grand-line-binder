# Grand Line Binder

A One Piece card binder: every set, DON!! cards, promos, English and Japanese cards, prices, offline mode,
a deck builder with tournament decks, a wishlist and shopping lists, a card scanner, importing from other apps,
and (optionally) accounts so each person has their own binder.

This folder is everything needed to run it on GitHub for free:

| Part | What it does |
|---|---|
| `index.html` | The app itself (web page). |
| `scripts/build-market.mjs` + `.github/workflows/market-data.yml` | The data bot. Every 6 hours it copies TCGplayer prices, DON!! cards and newly listed sets (from TCGCSV), the official banned list, and (once a day) top tournament decks from Limitless TCG into `market/market.json`. |
| `android/` + `.github/workflows/build-apk.yml` | The Android app. GitHub builds the APK for you whenever `index.html` changes. |
| `SETUP-ACCOUNTS.md` | Optional: turning on accounts (Firebase). |

## Set it up (about 15 minutes, once)

1. **Make a free GitHub account** at https://github.com/signup.
2. **Create a repository:** click **+ → New repository**, name it `grand-line-binder`, choose **Public**
   (free web hosting needs a public repository; nobody's collection is stored here), and click **Create repository**.
3. **Upload this folder's contents.** On the new repository page click **uploading an existing file**, then drag in
   everything from this folder, including the `.github` folder.
   - The `.github` folder is hidden on a Mac. In Finder, press **Cmd + Shift + .** to show it.
   - Or, connect GitHub to Claude (claude.ai → Settings → Connectors → GitHub) and ask Claude to upload it for you.
4. **Turn on the web page:** **Settings → Pages**. Under *Build and deployment*, set Source to **Deploy from a branch**,
   pick **main** and **/ (root)**, and click **Save**. After a minute your app is live at
   `https://YOUR-USERNAME.github.io/grand-line-binder/`.
5. **Start the data bot:** open the **Actions** tab. If GitHub asks, click **I understand my workflows, go ahead and enable them**.
   Click **Update prices and new cards → Run workflow**. After it finishes (about a minute) `market/market.json` appears,
   and the app shows prices, DON!! cards and upcoming sets. From then on it updates itself every 6 hours.
6. **Get the Android app:** in **Actions**, open the latest **Build Android app** run, scroll to **Artifacts** and download
   **GrandLineBinder-v…** (the APK, named with its version). Unzip it and copy the `.apk` to your phone. Open it there and allow "install unknown apps" when asked.

## Sharing it with other people
- Send them your web address from step 4. It works on phones and computers, and can be added to a phone's home screen.
- Send them the APK from step 6.
- Turn on accounts (see `SETUP-ACCOUNTS.md`) so each person gets their own binder that follows them across devices.
  Without accounts, everyone can still use offline mode on their own device.

## Deck share links
Share → Copy link works on the web page automatically. For links copied from the Android app to open your page, put your
web address from step 4 into `SHARE_URL` near the top of the script in `index.html`, e.g.
`const SHARE_URL='https://YOUR-USERNAME.github.io/grand-line-binder/';`

## Card scanner
The scanner reads the card number at the bottom of a card (like OP01-016) with the camera. It downloads a free text reader
(Tesseract.js, about 3 MB) the first time it's used, so it needs the internet once. It works in the Android app (it asks for
camera permission) and on the GitHub Pages web page. Browsers block the camera for a page opened straight from your computer;
there you can still use "Use a photo".

## Where the data comes from
- **Banned list:** the official One Piece Card Game site, read by the data bot (and by the Android app). A copy is built into the app as a fallback.
- **Tournament decks:** Limitless TCG (onepiece.limitlesstcg.com), top lists from official events, read once a day.
- **Card lists, pictures and text:** Punk Records (copied from the official One Piece Card Game sites). The app checks it every 20 minutes.
- **Prices, DON!! cards, upcoming sets:** TCGplayer, through TCGCSV's free daily copy. Prices are US TCGplayer market prices.
- One Piece card names, text and images are © Eiichiro Oda/Shueisha, Toei Animation, Bandai. This is a fan-made collection tracker.


## Version numbers

The version lives in one place: `APP_VERSION` near the top of the script in `index.html` (currently **1.0.0**).
Use major.minor.patch:

- **patch** (1.0.**1**): bug fixes, banned-list updates, small tweaks
- **minor** (1.**1**.0): a new feature or section
- **major** (**2**.0.0): a big redesign or a change that needs everyone to update

When you change it, add a line to `CHANGELOG` right under it so the "What's new" panel shows the change.
The Android build reads the same number, so the APK's version and file name (`GrandLineBinder-v1.0.0.apk`) always match the page.
Android needs a higher number for every release you install over an old one, so always bump it before building.
