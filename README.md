# Home Staging (web)

WebXR app for the Quest 3 browser: map an empty house, furnish it at real size and walk through it.
Live at https://zhoujiawang1.github.io/home-staging/. See PROJECT.md for the design and roadmap.

- `npm install`
- `npm test` runs the floor plan and storage tests
- `npm run test:headset` runs the whole app on a simulated Quest 3 (needs Chrome; set `CHROME` to its path if it is elsewhere). On a laptop, prefix it with `caffeinate -i`.
- `SITE_URL=https://zhoujiawang1.github.io/home-staging/ npm run test:headset` tests the live site
- `site/` is the whole website and has no build step. Publish it with `git subtree push --prefix site origin gh-pages`.
