# Even Hub submission notes, Rhythm 1.4.0

Nothing here has been submitted.

## Challenge window

The Daily Utility challenge (Routines track) took entries from 7 to 20 December 2026 and is being judged until 3 January 2027 (hub.evenrealities.com/challenge, rules updated 4 December 2026). **This build missed that window.** It can be published as an ordinary Even Hub app.

## Listing

- **Name:** Rhythm
- **Package:** com.kayani.rhythm, version 1.4.0, needs Even app 2.5.0 or later
- **Language:** English
- **Tagline:** Your whole day on your glasses, re-planned when you are late.
- **Description:**

  Rhythm keeps your day in view. See what is next on an arc of your day, run your morning step by step (start late and the remaining steps are trimmed so you still finish on time), focus with a timer that survives leaving the app, take a guided neck, eye or breathing break, tick habits, and close the day with a simple review. Edit everything on the phone. No account.

  Demo mode fills eight weeks of made-up history so you can look around; it is labelled DEMO and kept apart from your own.

- **Permissions:**
  - Microphone (optional): counts your out-breaths during the breathing exercise. Nothing is recorded or sent.
  - Location (optional): sunrise time and walks you start. Coordinates are never sent; a walk keeps its last point until you finish it.
- **Say plainly in any review notes:** tested in the simulator, not yet on physical glasses. Widget and alerts exist only in a build made with a server address.

## Files

- Package: `rhythm.ehpk` from `npm run pack` (record its SHA-256 next to the release). A public listing with the widget needs a public HTTPS server for `server/server.ts`; a private tailnet address only works for its owner and must not be published.
- Screenshots: `docs/img/`, simulator glasses captures with demo data. The phone page image is a headless browser capture, and is named `phone-page.png`.

## Steps (need the developer's own Even login)

1. Sign in at hub.evenrealities.com.
2. Create the app, upload `rhythm.ehpk` as a private build first.
3. Install on real glasses and run the checks in the README's "What is unproven" list.
4. Add the listing text and screenshots, then submit for review.
