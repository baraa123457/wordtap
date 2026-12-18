# WordTap

**Live Website (Vercel):** https://wordtap.vercel.app

WordTap clients and services:

- `extension/` — Chrome extension. Click a subtitle word on YouTube or Netflix to translate it; every word is saved to the signed-in user's account.
- `web/` — Next.js 15 site (TypeScript, Tailwind v4, Supabase). Accounts, saved words, and practice.
- `desktop-player/` — Electron player with interactive subtitle translation, offline language packs, and queued vocabulary sync.
- `translation-service/` — authenticated English/Arabic translation pilot.
- `vlc-companion/` — optional Windows VLC subtitle companion.
- `player-promo/` — partial promotional-video source, not a runtime application.

Native Android/iOS development is tracked separately in the [mobile pull request](https://github.com/baraa123457/wordtap/pull/12). The bundled offline-player runtime is tracked in [desktop pull request #13](https://github.com/baraa123457/wordtap/pull/13).

## 1. Supabase

1. Create a project at supabase.com.
2. SQL editor: run `web/supabase/migrations/001_wordtap.sql`. It creates `words` and `user_stats`, row level security, and the functions `save_word`, `review_word`, `record_practice`, `set_daily_goal`.
3. Authentication → Providers → Email is on by default. If you leave "Confirm email" on, new users must click the link before they can sign in (the site and the extension both show the error). Turn it off while developing if you prefer.
4. Project settings → API: copy the **Project URL** and the **anon public key**.

## 2. Website

```bash
cd web
cp .env.example .env.local      # paste the URL and anon key
npm install
npm run dev                     # http://localhost:3000
```

Checks used for every milestone:

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

Build note: fonts come from the `@fontsource-variable/readex-pro` package, so the build needs no network access to Google Fonts.

## 3. Extension

1. Edit `extension/config.js`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `WEBSITE_URL` (where the site is hosted).
2. Chrome → `chrome://extensions` → Developer mode → Load unpacked → pick `extension/`.
3. Click the toolbar icon, sign in with the account you created on the website.

If you use a custom Supabase domain, add it to `host_permissions` in `extension/manifest.json`.

The website automatically builds `web/public/wordtap-extension.zip` from the checked-out
extension sources before `npm run dev` and `npm run build`. Run
`npm run pack-extension` in `web/` to regenerate the archive manually on any platform.
Vercel must include the sibling `extension/` directory in the build. Do not commit the generated ZIP.

## 4. Regression checks

From the repository root:

```bash
node --test desktop-player/*.test.js tests/*.test.mjs
(cd translation-service && python -m unittest discover -s tests -v)
```

These tests mock network and offline model dependencies. A release must still be
smoke-tested with actual installed language packs and signed-in accounts on
Windows and macOS. Apply new Supabase migrations in order before testing cloud
features.


## How it works

**Saving.** Each tap is written to the device first, then sent to Supabase through the `save_word` function. If a signed-in client loses its connection, pending saves are retained and retried after reconnecting. Saving the same word again (any capitalisation) raises its counter instead of adding a duplicate.

**Practice.** A session picks up to 8 words, due ones first and weakest first. Question types: choose the translation, choose the word, type the answer (small typos and Arabic letter variants are accepted), listen and choose (browser speech, only when the language is known), and one matching round. A missed question comes back once at the end.

**Spaced repetition.** Leitner boxes 0–5. A correct first answer moves a word up one box and schedules it after 1, 3, 7, 14 or 30 days; a wrong one moves it down and makes it due again immediately. Only the first answer per word per session counts.

**XP and streak.** 10 XP for a first-try answer, 5 for a retry or a matching round with mistakes. The streak follows the learner's local date.

## Notes

- Translation uses Google's free web endpoint, which is unofficial and may be rate limited. For production, switch the one `fetch` in `extension/background.js` to the official Cloud Translation API.
- The UI is English. Arabic words display correctly (right-to-left per word), but the interface itself is not translated yet.
