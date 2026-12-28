# Home Staging (web)

WebXR prototype for the Quest 3 browser. Furniture hangs from persistent anchors, so it returns to
the same real-world spot. Quest Browser allows 8 anchors per site; pieces within 3 m share one.
Layouts live in the headset browser's local storage and are never uploaded.

- `npm install`
- `npm test` runs the layout tests
- `npm run test:headset` runs the app on a simulated Quest 3 (needs Chrome; set `CHROME` to its path if it is elsewhere)
- `site/` is the whole website and has no build step. It must be served over HTTPS for a headset to use it.

Setup controls: hold the trigger on a piece to move it, push the stick sideways to rotate it.
