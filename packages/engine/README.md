# @aether/wayfinding

A local JavaScript package with no runtime dependencies. It requests walks using the [route contract](../../docs/CONTRACT.md), validates the result and tracks the current instruction. It contains no campus names, native plugins or user interface.

```js
import {createEngine, directions} from '@aether/wayfinding'

const engine = createEngine({endpoint, request})
const route = await engine.route({from, to, stepFree: true})
const guide = directions(route)
console.log(route.notes, guide.step.instruction)
guide.next()
guide.back()
```

Supply an absolute route endpoint and a function accepting a URL and fetch options that returns a Response. The default is fetch. Pass an optional AbortSignal as the second argument to route. See the [offline example](../../examples/walk/src/campus.js) for local responses.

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

`campus` is plain data: `origin`, `areas` (`label`, `kind`, `ring`), `ways` (`label`, `kind`, `line`) and `places` (`label`, `kind`, `at`), with positions as `[longitude, latitude]`. See [the sample campus](../../examples/walk/src/campus-map.js). A route that comes within 200 m of none of the campus features is drawn without them. Until the visitor moves the map, a new screen size fits it again. Give the element a width and height in CSS. Each of the route's `closures` is drawn with crosses along a line, a no-entry sign and the word "Closed", and named in the element's `aria-label`; one that cannot be read is left out. `closures(route)` returns the ones the map draws, for showing a key. A step is highlighted from its `coordinate`; without one, nothing is highlighted and the written step still applies.

## Places

```js
import {placeCategories, searchPlaces} from '@aether/wayfinding'

placeCategories(places)                                   // [{slug, title}], for a filter
searchPlaces(places, {search: 'level 2', category: 'food'})
```

`searchPlaces` keeps the places whose title, category and floor together hold every word, ignoring case and accents, with title matches first. Both options may be left out. A place with no category or floor is found by its title. `placeCategory(place)` gives one place's category, or null.

## Scanned codes

```js
const id = await engine.placeFromCode(scanned, signal)   // with createServerEngine
```

`scanned` is the text a QR code holds, which is the full address of a page on the same server. The engine downloads the codes in use and matches the last part of the address on the phone, so the server never learns which code was scanned. RouteError gives `foreign_code` for anything that is not an address on that server, before any request, and `unknown_code` for a code that is not in use. The engine reads no camera: the app supplies the text from its own scanner. `placeFromCode(scanned, {server, anchors})` does the same with a list from elsewhere, where `anchors` returns `[{code, place}]`.

## Walks

Display both entrance details and notes even on step-free walks. RouteError carries reason and message. Unreadable responses produce the unreachable reason. The guide exposes index (zero-based), step and finished (true at the final instruction). Next and back stay within the list.

## Versioned server

Use `createServerEngine({base})` with an HTTPS action base shared by the places and route services. Loopback HTTP is available for tests. Call `await engine.places(signal)` to fetch the directory, then pass selected IDs to `engine.route` as above. `await engine.anchors(signal)` fetches the codes in use. Every method expects numeric version 1. The default timeout is 10000 ms. Tests may supply a fetch-compatible `request` and a shorter `timeout`. The offline example retains the unversioned local adapter.
