# Route endpoint contract

The app asks a backend for walking routes and does not plan them itself. This document records what the Statamic add-on [`aether-campus-wayfinding`](https://github.com/UAMS-Web/aether-campus-wayfinding) serves. [`openapi.yaml`](openapi.yaml) is the same contract in machine-readable form, for any other backend to implement.

The original route review used add-on commit [`9ed0ec0`](https://github.com/UAMS-Web/aether-campus-wayfinding/tree/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06). Framework behavior was read at Laravel `v13.46.0` and Statamic `v6.43.2`, the versions that commit locks.

## Request

```
GET /!/aether-campus-wayfinding/route?from=<id>&to=<id>&step_free=1
```

- The route is registered in [`routes/actions.php` 15-17][actions].
- `!` is Statamic's action prefix, which a host can change with `statamic.routes.action` ([`config/routes.php`][st-routes], [`routes/web.php`][st-web]). The add-on's slug follows it ([`AddonServiceProvider` 610-617][st-addon]).
- There is no authentication.

| Parameter | Required | Value | Read at |
| --- | --- | --- | --- |
| `from` | yes | The id of the start place. A string; surrounding space is trimmed. | [`RouteController` 48-52][controller] |
| `to` | yes | The id of the destination place. Same rules. | [`RouteController` 49-52][controller] |
| `step_free` | no | `1`, `true`, `on` and `yes` ask for a route without steps. Any other value, or none, does not. | [`RouteController` 51][controller] |

Other parameters are ignored.

### Places are named by id, never by coordinates

`from` and `to` are entry ids of places the add-on's directory lists: published entries of the current site in the `facilities` collection ([`PlaceDirectory` 112-124 and 151-165][directory]). A latitude and longitude cannot be routed from or to.

The [places endpoint](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/2a4633b8e0e6ecfb9495d7e68d78436df7ea93d3/src/Http/Controllers/PlacesController.php) now serves the directory. GET `/!/aether-campus-wayfinding/places` returns `version`, `status` and an ordered `places` array. Use each place’s `title` for display and `id` for routing. Each entry also includes `kind`, nullable `category`, `floor`, `lat` and `lng`. After v0.4.0 it also includes [`keywords`](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/aa9aa78ef1f31a137bc61380f2fbecf8c5702db2/src/Http/Controllers/PlacesController.php#L47-L65), a list of the other names people search for, empty when there are none; `version` stays `1`. A listed place can still fail to route.

On a multisite host, which site's places this URL finds is not established ([#44](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/44)).

### Codes in use

A posted QR code holds the full address of a page on the site, and the last part of that address is its code. GET `/!/aether-campus-wayfinding/anchors` returns `version`, `status` and an `anchors` array of every code in use, read at add-on commit [`30e544a`](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/30e544a11f44219931d3d8255ef1dd883a715a84/src/Http/Controllers/AnchorsController.php). A site needs add-on `v0.3.0` or later to serve it.

```json
{"version": 1, "status": "ok", "anchors": [{"code": "ab23cd45", "place": "a1b2c3"}]}
```

- `code` is in lower case. Compare without regard to case.
- `place` is the `id` the places endpoint gives.
- A code that is retired or never existed is left out, so a client cannot tell the two apart.
- The path before the code is set per site and is not in the response.
- The one parameter is `site`. A client matches the code itself and never sends it.
- It has its own limit, with the same number of requests as the route endpoint.

### Floors are not named

Neither the request nor the answer has a floor, level or building field ([`Route` 65-89][route]). The walkways are outdoors only. See [#66](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/66).

## Success

Status `200`, JSON ([`RouteController` 54-55][controller], [`Route` 65-89][route]).

| Field | Type | Meaning | Read at |
| --- | --- | --- | --- |
| `status` | string | `ok` | [`RouteController` 55][controller] |
| `route` | object | The route. | [`RouteController` 55][controller] |
| `route.from` | object | The start. | [`Route` 68][route] |
| `route.to` | object | The destination. Same fields as `from`. | [`Route` 69][route] |
| `route.from.id`, `route.to.id` | string | The place id. | [`Route` 88][route] |
| `route.from.title`, `route.to.title` | string | The place name. | [`Route` 88][route] |
| `route.from.entrance`, `route.to.entrance` | string or null | The label of the building entrance used, when it has one. | [`Route` 88][route], [`RoutePlanner` 134-178][planner] |
| `route.from.arrival`, `route.to.arrival` | string or null | The entrance's arrival description. | [`Route` 88][route], [`RoutePlanner` 134-178][planner] |
| `route.from.lat`, `route.to.lat` | number | Latitude of the point used. | [`Route` 88][route] |
| `route.from.lng`, `route.to.lng` | number | Longitude of the point used. | [`Route` 88][route] |
| `route.step_free` | boolean | Whether the route was planned without steps. | [`Route` 70][route] |
| `route.distance` | integer | Meters. | [`Route` 71][route], [`RoutePlanner` 278][planner] |
| `route.duration` | integer | Estimated seconds, at the site's walking speed. | [`Route` 72][route], [`RoutePlanner` 279][planner] |
| `route.summary` | string | One line, such as `156 m, about 3 minutes on foot`. | [`Route` 46-58 and 73][route] |
| `route.geometry` | object | A GeoJSON geometry. | [`Route` 74][route] |
| `route.geometry.type` | string | `LineString` | [`Route` 74][route] |
| `route.geometry.coordinates` | array | Positions as `[longitude, latitude]`, start first. | [`Route` 74][route], [`RoutePlanner` 262-267 and 432-442][planner] |
| `route.steps` | array | What to do, in order. | [`Route` 75][route], [`Directions` 76-132][directions] |
| `route.steps[].instruction` | string | A sentence for a person. | [`Directions` 117-129][directions] |
| `route.steps[].meters` | integer | The distance the step covers; `0` for the start and the arrival. The steps add up to `distance`. | [`Directions` 115-129][directions] |
| `route.notes` | array of strings | What to know before setting out, such as a missing step-free entrance or steps on the way. May be empty. | [`Route` 76][route], [`RoutePlanner` 381-413][planner] |

`route.closures` lists the closed walkways, connectors and entrances the route goes around, the same ones `notes` names, so a client can draw them ([`Route`](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/ee3aa7224776915931ef0a62233da1867c96bb3f/src/Routing/Route.php)). Closures the route does not go around are not listed.

| Field | Type | Meaning |
| --- | --- | --- |
| `route.closures` | array | Empty when no closure changes the route. An add-on older than `v0.2.0` does not send it. |
| `route.closures[].name` | string or null | The feature's name, or `null` when it has none. |
| `route.closures[].geometry` | object | A GeoJSON geometry with positions as `[longitude, latitude]`: a `LineString` or `MultiLineString` holding the whole walkway, or a `Point` for a connector or entrance. |

The field is optional: a client shows the route as usual when it is missing or empty, and leaves out a closure it cannot read, which `notes` still names.

`route.steps[].coordinate` is the index in `route.geometry.coordinates` where a step begins ([`Directions`](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/eb73035bad46f614cb9f3cc9b925952dcc57e67b/src/Routing/Directions.php)). A step's part of the line ends where the next step begins. The field is optional: a client shows the written step when it is missing or unusable. It places a step on the line and does not say which step a person is on.

The add-on can return a line of one position when both ends are the same walkway point, which GeoJSON does not allow ([#69](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/69)). A client should accept it without failing.

### What `step_free` promises

A step-free route follows no walkway marked as having steps. A building is reached at its step-free entrance when one is recorded with a point. When none is, the route uses the main entrance or the building's own point and says so in `notes` ([`RoutePlanner` 96-158][planner]). So `step_free: true` alone does not mean both ends are step-free; read `notes`.

## Failure

A failure the add-on reports has this body ([`RouteController` 65-75][controller]):

| Field | Type | Meaning | Read at |
| --- | --- | --- | --- |
| `status` | string | `failed` | [`RouteController` 70][controller] |
| `reason` | string | A code from the table below. | [`RouteController` 71][controller] |
| `message` | string | A sentence for a person, in English. | [`RouteController` 72][controller] |
| `directory_url` | string or null | The site's place directory page, when the host configures one. It may be relative to the site. | [`RouteController` 67 and 73][controller] |

| `reason` | Status | When | Read at |
| --- | --- | --- | --- |
| `rate_limited` | 429 | Too many requests from one address. | [`ServiceProvider` 70-79][provider] |
| `invalid_request` | 422 | `from` or `to` is missing, blank or not a string. | [`RouteController` 50-52][controller] |
| `same_place` | 422 | `from` equals `to`. | [`RoutePlanner` 64-67][planner] |
| `same_point` | 422 | Different stops share one map point. | [RoutePlanner](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/2a4633b8e0e6ecfb9495d7e68d78436df7ea93d3/src/Routing/RoutePlanner.php#L82) |
| `unknown_place` | 422 | An id is not a listed place. | [`RoutePlanner` 98-102][planner] |
| `no_coordinate` | 422 | A place has no point. | [`RoutePlanner` 113-116][planner] |
| `unavailable` | 503 | The site has no usable walkways file. | [`RoutePlanner` 183-202][planner] |
| `no_step_free_route` | 404 | Ways exist, and every one has steps. | [`RoutePlanner` 294-298][planner] |
| `no_route` | 404 | No walkway connects the two places. | [`RoutePlanner` 300][planner] |

The rows are in the order the add-on checks them, so a request with two faults gets the first. The status for each reason is set at [`RouteController` 29-37][controller].

Branch on `reason`, show `message`, and treat an unknown `reason` as a failure with its `message`. The server can also answer outside this shape, for example a `500`, a maintenance `503`, or a `404` from a site without the add-on. A client should treat any body it cannot read as "routes cannot be reached", as the add-on's own page does ([`route.js` 36-48][js]).

## Rate limit

- 30 requests a minute from one client address by default; the host sets `routing.rate_limit` ([`ServiceProvider` 70-79][provider], [`config` 62][config]).
- Every request counts, including ones that fail ([`ThrottleRequests` 147-176][throttle]).
- Answers within the limit carry `X-RateLimit-Limit` and `X-RateLimit-Remaining`.
- A limited request gets `429` with `reason: rate_limited` and the headers `Retry-After` (seconds), `X-RateLimit-Reset` (Unix time), `X-RateLimit-Limit` and `X-RateLimit-Remaining` ([`ThrottleRequests` 237-310][throttle]).

On a `429`, a client:

1. does not retry until `Retry-After` seconds have passed,
2. shows `message` and, when present, the directory link,
3. keeps showing the last route it has.

A client also asks for a route only when a person asks for one, and does not prefetch. People on one network, such as a campus Wi-Fi, can share one public address and so one limit.

## Version

At [2a4633b](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/2a4633b8e0e6ecfb9495d7e68d78436df7ea93d3/src/Http/Controllers/RouteController.php), both services use numeric `version: 1`. Server mode rejects missing or unsupported versions on success and failure. A client should ignore fields it does not know and not assume a field that is not listed here.

## Other gaps

| Gap | Ticket |
| --- | --- |
| No floor on route ends or steps | [#66](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/66) |
| No beacon-to-place lookup | [#68](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/68) |
| A one-position line | [#69](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/69) |
| The site of a request on a multisite host | [#44](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/44) |

## What an organization supplies

Nothing here is specific to one organization. Each one supplies:

| Value | Where | Read at |
| --- | --- | --- |
| The site's address, and the action prefix if changed | The app's configuration | [`config/routes.php`][st-routes] |
| Its places: names, ids, points and building entrances | The `facilities` collection of `aether-campus` | [`PlaceDirectory` 112-124][directory] |
| Its walkways, a GeoJSON file | `routing.paths` | [`config` 59][config] |
| How far a place may be from a walkway (default 75 m) | `routing.snap_distance` | [`config` 60][config] |
| Walking speed (default 1.2 m/s) | `routing.walking_speed` | [`config` 61][config] |
| Requests per minute (default 30) | `routing.rate_limit` | [`config` 62][config] |
| The place directory page's address | `routing.directory_url` | [`config` 63][config] |
| The map style, if a map is shown; routing does not need it | `map.style_url` | [`config` 38][config] |

A backend that is not the add-on supplies the same information its own way and serves [`openapi.yaml`](openapi.yaml) at a base address the app is configured with.

[actions]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/routes/actions.php#L15-L17
[controller]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/src/Http/Controllers/RouteController.php
[provider]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/src/ServiceProvider.php
[planner]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/src/Routing/RoutePlanner.php
[route]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/src/Routing/Route.php
[directions]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/src/Routing/Directions.php
[directory]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/src/Places/PlaceDirectory.php
[config]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/config/aether-campus-wayfinding.php
[js]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/9ed0ec0cef8d6cfd80fed94cf1e1186bf30a4c06/resources/js/campus-map/route.js#L36-L48
[throttle]: https://github.com/laravel/framework/blob/v13.46.0/src/Illuminate/Routing/Middleware/ThrottleRequests.php
[st-routes]: https://github.com/statamic/cms/blob/v6.43.2/config/routes.php
[st-web]: https://github.com/statamic/cms/blob/v6.43.2/routes/web.php
[st-addon]: https://github.com/statamic/cms/blob/v6.43.2/src/Providers/AddonServiceProvider.php#L610-L617
