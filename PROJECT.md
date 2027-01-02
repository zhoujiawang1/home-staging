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
- **Other rooms show through doorways by default.** A switch per house (`roomOnly`), on the house card and
  in the setup menu, shows only the current room instead.
- Furniture models are original, because Meta's sample models fall under its SDK licence.
- Houses are stored only in the headset's browser. Export and import move them between devices.

## Direction (Tony's answers, December 2026)

- Customers: real estate agents and brokerages. Each agent has their own headset.
- Use: inside the real empty house, with furniture shown in the actual rooms.
- Look: clean and true to size is enough.
- Hardware budget: could exceed $3,000 if it clearly pays off.
- **Platform: Meta.** Safari on Vision Pro cannot run mixed reality web apps, Vision Pro starts at
  $3,699, and Bloomberg reported in December 2026 that Apple is scaling back its sales. Meta VR
  Glasses (spring 2027, $1,299.99) run the same OS and SDKs as Quest.
- Consequence: layouts must sync between agents' headsets, which needs accounts and a server.

## MVP scope (Tony, January 2027)

- We map and furnish the house ourselves before the visit. Buyers only walk through and look: tour mode.
- After the MVP, buyers can move and swap furniture during the visit. Proposed: they edit a copy, so the
  prepared layout is never changed and the next buyer starts from it.

## Files in `site/`

- `plan.js` geometry, `houses.js` storage and the data format, `anchors.js` real-world tracking
- `staging.js` the headset view, `panel.js` its floating panel, `furniture.js` the catalog
- `app.js` the house list page
- `demo/screenshots.js` (outside `site/`) renders a furnished demo house into `demo/output/`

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
3. Buyers move and swap furniture on their own copy of the layout, with a reset.
4. Style presets, more furniture, and layouts shared between headsets.

Limits: one storey per house. Stairs are unsafe in a headset.
