# Design notes, as built (1.3.0)

## Platform facts used (SDK 0.0.16, simulator 0.9.5)

- Canvas 576x288. The graphics are two 288x144 image tiles; three or four text containers sit below and over them.
- Image updates are sent one at a time, at least 120 ms apart, and only for a tile whose pixels changed.
- Gestures: tap, double tap, swipe up, swipe down and hold. The R1 ring produces the same events.
- The context menu is flat: no sub-menus or tick marks in this SDK, so state is written into the labels. It opens on tap then hold.
- Menu open and close arrive as foreground enter and exit events, so an exit that follows a menu opening is not treated as leaving the app.
- There is no background alert for a closed app. Timers are stored as end times.

## Not used

- Native list containers, menu sub-items or tick states, small-tile animation bursts, and the ring as a separate primary control. Earlier drafts mentioned some of these; the app does not do them.
- A dashboard widget: it needs a developer-run web endpoint, which this app does not have. Removed in 1.3.0.

## Choices

- **Outlines, not solid fills,** so the picture blocks less of the view. Solid means "now" or "selected".
- **Nothing moves during the eye rest** except a countdown: the point is to look into the distance.
- **Days are snapshotted** (habit count and whether it counted) so later edits do not rewrite history.
- **Storage is never overwritten after a failed read,** and damaged data is copied aside first.

## Evidence and its limits

- Logic tests run in Node; browser tests run against a stand-in bridge; screenshots come from Even's simulator.
- None of this shows how it looks or feels through real optics.
