# @aether/wayfinding

A local JavaScript package with no runtime dependencies. It lists a campus's places, requests walks using the [route contract](../../docs/CONTRACT.md), validates the result and tracks the current instruction. It contains no campus names, native plugins or user interface.

```js
import {createEngine, directions} from '@aether/wayfinding'

const engine = createEngine({
  endpoint: 'https://example.org/!/aether-campus-wayfinding/route',
  placesEndpoint: 'https://example.org/!/aether-campus-wayfinding/places'
})
const places = await engine.places()
const route = await engine.route({from, to, stepFree: true})
const guide = directions(route)
console.log(route.notes, guide.step.instruction)
guide.next()
guide.back()
```

## Configuration

| Option | Meaning |
| --- | --- |
| `endpoint` | Absolute URL of the route endpoint. |
| `placesEndpoint` | Absolute URL of the place list. Needed only for `places()`. |
| `site` | Optional site handle, for a host that serves more than one campus. Sent with both requests. |
| `request` | A function taking a URL and fetch options and returning a Response. The default is `fetch`. |
| `timeout` | Milliseconds to wait for an answer. The default is 15000. |

`places()` and `route()` take an optional AbortSignal (`places(signal)`, `route(choice, signal)`). Nothing is cached, so each `places()` call shows the server's current directory. See the [offline example](../../examples/walk/src/campus.js) for local responses.

## Answers and errors

The engine accepts contract version 1 only (`CONTRACT_VERSION`). Any other version, or none, throws `unsupported_version`. RouteError carries `reason` and `message`, and `retryAfter` (seconds) when the server sends a `Retry-After` header. A server that cannot be reached, is too slow or sends an unreadable answer produces `unreachable`. Other reasons come from the server; see the [contract](../../docs/CONTRACT.md).

Display both entrance details and notes even on step-free walks. The guide exposes index (zero-based), step and finished (true at the final instruction). Next and back stay within the list.

## What the server provides and the engine does not use yet

The add-on also serves a position on each step. The engine ignores it and advances only when asked.

A browser page on another origin needs the server to allow it. A Capacitor app can send requests natively instead, as [the example](../../examples/walk/capacitor.config.json) does.
