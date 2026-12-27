# @aether/wayfinding

A JavaScript package with no runtime dependencies. It requests walks using the [route contract](https://github.com/UAMS-Web/aether-campus-wayfinding-app/blob/main/docs/CONTRACT.md), validates the result and tracks the current instruction. It contains no campus names, native plugins or user interface.

## Install

Each release is a file attached to a [GitHub release](https://github.com/UAMS-Web/aether-campus-wayfinding-app/releases) of this repository. Install it by its address, with the version you want in both places. npm 12 installs from an address only where the project allows it, so first add this line to an `.npmrc` file beside your `package.json`, and commit it:

```ini
allow-remote=root
```

`root` allows only the addresses in your own `package.json`, not in the packages you install. Then:

```sh
npm install https://github.com/UAMS-Web/aether-campus-wayfinding-app/releases/download/v0.1.0/aether-wayfinding-0.1.0.tgz
```

npm writes the address to `package.json`, and the address with a checksum to `package-lock.json`, so every `npm ci` installs that exact file. No account or login is needed.

To update, read the notes of each release since yours, then run the same command with the new version. `npm update` and update pull requests do not find new versions of a package installed this way.

The files are ES modules for a current browser, web view or Node 22. An app without a bundler can copy `index.js` and `map.js` from `node_modules/@aether/wayfinding`; neither imports anything.

### What counts as a breaking change

- An export or a method is removed or renamed, or stops accepting what it accepted.
- A returned value loses a field, or a field changes meaning.
- A `RouteError` keeps its cause but changes its `reason`.
- A class name on the map (below) is removed or renamed.
- The engine needs a newer response version from the server, or a newer Node or browser.

A new export, option, field or `reason` is not breaking, and neither is a change to a message's wording or to how the map looks. Before 1.0, a breaking change raises the second number (0.1.0 to 0.2.0) and the release notes open with it. A change in the third number only is safe to take.

## Routes

```js
import {createEngine, directions} from '@aether/wayfinding'

const engine = createEngine({endpoint, request})
const route = await engine.route({from, to, stepFree: true})
const guide = directions(route)
console.log(route.notes, guide.step.instruction)
guide.next()
guide.back()
```

Supply an absolute route endpoint and a function accepting a URL and fetch options that returns a Response. The default is fetch. Pass an optional AbortSignal as the second argument to route. See the [offline example](https://github.com/UAMS-Web/aether-campus-wayfinding-app/blob/main/examples/walk/src/campus.js) for local responses.

## Map

`@aether/wayfinding/map` draws a campus and a route into an SVG element. It needs no map service or other dependency.

```js
import {createMap} from '@aether/wayfinding/map'

const map = createMap(svg, campus)
map.show(route)      // the whole route, fitted to the element
map.highlight(1)     // the second step's part of the line
map.fitStep()
map.fitRoute()
map.zoom(1.5)
map.pan(0.25, 0)     // by fractions of the view
map.clear()
```

`campus` is plain data: `origin`, `areas` (`label`, `kind`, `ring`), `ways` (`label`, `kind`, `line`) and `places` (`label`, `kind`, `at`), with positions as `[longitude, latitude]`. See [the sample campus](https://github.com/UAMS-Web/aether-campus-wayfinding-app/blob/main/examples/walk/src/campus-map.js). A route that comes within 200 m of none of the campus features is drawn without them. Until the visitor moves the map, a new screen size fits it again. Give the element a width, a height and a background that is not white in CSS. Each of the route's `closures` is drawn with crosses along a line, a no-entry sign and the word "Closed", and named in the element's `aria-label`; one that cannot be read is left out. `closures(route)` returns the ones the map draws, for showing a key. A step is highlighted from its `coordinate`; without one, nothing is highlighted and the written step still applies.

The map comes with its own colors. Any CSS rule for one of these classes replaces them, such as `.map-route{stroke:navy}`:

- Campus: `map-area` and `map-<kind>` for each area's `kind`, `map-way`, `map-stairs`, `map-ramp`, `map-fountain`, `map-label`, `map-way-label`
- Route: `map-casing`, `map-route`, `map-over` (stairs and ramps on the route), `map-start`, `map-end`, `map-letter`, `map-entrance` (the names at both ends), `map-from`, `map-to`
- Current step: `map-current`, `map-current-dash`, `map-current-point`
- Closures: `map-closed`, `map-closed-crosses`, `map-closed-icon`, `map-closed-bar`, `map-closed-label`

Some marks have two or three of these classes. A rule for `map-area` reaches every kind of area, one for `map-stairs` or `map-ramp` also reaches `map-over`, and one for `map-label` reaches every name on the map, so add a rule for the more particular class after it where that should differ.

## Places

```js
import {placeCategories, searchPlaces} from '@aether/wayfinding'

placeCategories(places)                                   // [{slug, title}], for a filter
searchPlaces(places, {search: 'level 2', category: 'food'})
```

`searchPlaces` keeps the places whose title, category, floor and other names (`keywords`) together hold every word, ignoring case and accents, with title matches first. Both options may be left out. A place with no category, floor or other names is found by its title. `placeCategory(place)` gives one place's category, or null.

## Scanned codes

```js
const id = await engine.placeFromCode(scanned, signal)   // with createServerEngine
```

`scanned` is the text a QR code holds, which is the full address of a page on the same server. The engine downloads the codes in use and matches the last part of the address on the phone, so the server never learns which code was scanned. RouteError gives `foreign_code` for anything that is not an address on that server, before any request, and `unknown_code` for a code that is not in use. The engine reads no camera: the app supplies the text from its own scanner. `placeFromCode(scanned, {server, anchors})` does the same with a list from elsewhere, where `anchors` returns `[{code, place}]`.

## Walks

Display both entrance details and notes even on step-free walks. RouteError carries reason, message and directoryUrl. `directoryUrl` is the address of the campus's own place directory, when the server sends one with the failure. It is always absolute and starts with `http:` or `https:`. It is null when the server sends none or any other kind of address. Show it as a link beside the message, so a visitor can still look the place up. Unreadable responses produce the unreachable reason. The guide exposes index (zero-based), step and finished (true at the final instruction). Next and back stay within the list.

## Versioned server

```js
import {createServerEngine} from '@aether/wayfinding'

const engine = createServerEngine({base: 'https://www.example.org/!/aether-campus-wayfinding/'})
```

`base` is the address the server's places, codes and route services share: the site's address and, for the Statamic add-on, `/!/aether-campus-wayfinding/`. It must use HTTPS. Loopback HTTP is available for tests. Call `await engine.places(signal)` to fetch the directory, then pass selected IDs to `engine.route` as above. `await engine.anchors(signal)` fetches the codes in use. Every method expects numeric version 1. The default timeout is 10000 ms. Tests may supply a fetch-compatible `request` and a shorter `timeout`. The offline example retains the unversioned local adapter.
