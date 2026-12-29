# Project state

Goal: an app for real estate visits. Map a whole empty house on a Quest 3, furnish it, and let
buyers walk through it. Later, AI furnishes a mapped house. Each house has its own configuration,
and the app recognises the house and room the person is in.

## Decisions

- **Web app first.** Native apps need Developer Mode, which only the headset's owner account can turn
  on. The headset in use is shared, and buying another is not in the budget. An earlier native
  version is in `~/home-staging-quest`; it has never run on a headset.
- **Each house is a floor plan with its own coordinates.** Rooms, doorways and furniture are stored on
  the plan. Anchors only tie the plan to the building, so losing them never loses a layout.
- **Quest Browser allows 8 saved anchors for the whole site, not per house.** Each room gets one, and
  larger rooms get more while there are spares. When all 8 are used, the house visited longest ago
  gives its up and must be lined up by hand: point at the two ends of one wall.
- **Rooms** are mapped by pointing at corners, or taken from the Quest's own room scan.
- **Doorways** are marked so that walls can hide furniture in other rooms without closing openings.
- Furniture models are original, because Meta's sample models fall under its SDK licence.
- Houses are stored only in the headset's browser. Export and import move them between devices.

## Files in `site/`

- `plan.js` geometry, `houses.js` storage and the data format, `anchors.js` real-world tracking
- `staging.js` the headset view, `panel.js` its floating panel, `furniture.js` the catalog
- `app.js` the house list page

## Status

Done and tested on a simulated Quest 3 only: houses, mapping, room scan, doorways, 12 pieces,
house and room recognition, lining up, tour mode, export and import.

Not yet known, needs the real headset: how far furniture drifts, whether anchors persist on a shared
profile, and whether the boundary interrupts walking between rooms.

## Next

1. Real-house test of the three unknowns above.
2. AI placement: send a room's type, corners, doorways and the catalog sizes; receive pieces; check in
   code that they fit, do not overlap and leave doorways clear; let the person accept or undo.
   Windows need marking first. The AI key must stay on a server, never in this public site.
3. Style presets, more furniture, and layouts shared between headsets.

Limits: one storey per house. Stairs are unsafe in a headset.
