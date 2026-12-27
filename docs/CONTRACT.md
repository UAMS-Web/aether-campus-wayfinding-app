# Wayfinding server contract

The app asks a backend for places and walking routes and does not plan routes itself. This document records what the Statamic add-on [`aether-campus-wayfinding`](https://github.com/UAMS-Web/aether-campus-wayfinding) serves. [`openapi.yaml`](openapi.yaml) is the same contract in machine-readable form, for any other backend to implement.

Everything here was read at add-on release `v0.4.0`, commit [`f8b71f0`](https://github.com/UAMS-Web/aether-campus-wayfinding/tree/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972), which locks Laravel `v13.46.0` and Statamic `v6.43.2`. A part marked **After `v0.4.0`** is on the add-on's `main` and in no release yet.

## Endpoints

| Request | Answers with | Since |
| --- | --- | --- |
| `GET /!/aether-campus-wayfinding/places` | [Every place a route can start or end at](#places) | `v0.2.0` |
| `GET /!/aether-campus-wayfinding/route` | [A walking route between two places](#route) | `v0.2.0` |
| `GET /!/aether-campus-wayfinding/anchors` | [Every QR code in use](#codes-in-use) | `v0.3.0` |
| `GET /!/aether-campus-wayfinding/beacons` | [Every beacon in use](#beacons-in-use) | `v0.2.0` |

- They are registered in [`routes/actions.php`][actions].
- `!` is Statamic's action prefix, which a host can change with `statamic.routes.action` ([`config/routes.php`][st-routes], [`routes/web.php`][st-web]). The add-on's slug follows it ([`AddonServiceProvider`][st-addon]).
- There is no authentication.
- A parameter that is not listed here is ignored.

### The site of a request

Every endpoint takes `site`, the handle of the Statamic site whose places the request is about. The address carries no site prefix, so without `site` a host whose sites differ by a path prefix answers for its default site. A handle the host does not have is refused with `422` and `reason: invalid_request` ([`RequestedSite`][site]).

The shared engine does not send `site`, so it reads the site the server's address belongs to.

### Every answer

- `version` is the number `1` and `status` is `ok` or `failed`, on every answer the add-on gives, a `429` included ([`RouteController`][controller]).
- The add-on raises `version` only for a change an existing client could misread: a field or reason removed or renamed, a field's type or meaning changed, or a reason's status changed. A new field, a new reason and new wording leave it as it is.
- So a client ignores fields it does not know. It refuses a missing or different `version`, on success and on failure.
- The add-on sets no caching header, so the framework's default applies: `Cache-Control: no-cache, private` ([`ResponseHeaderBag`][cache]). Ask again when a person refreshes.

## Places

The places the add-on's directory lists, in its order: published entries of the site's `points_of_interest` collection, and places another package supplies ([`PlacesController`][places], [`PlaceDirectory`][directory]).

| Field of `places[]` | Type | Meaning |
| --- | --- | --- |
| `id` | string | What `route` takes as `from` and `to`. |
| `title` | string | The name to show. |
| `kind` | string | `building`, `point_of_interest` or another kind of facility, or `supplied` for a place another package supplies that is no campus building. |
| `category` | object or null | `slug` and `title`, each a string or null. |
| `floor` | string or null | The floor's label, for a person. |
| `lat`, `lng` | number or null | The place's point, when it has one. |
| `url` | string | The place's web page. Only a place another package supplies, or a building listed under one, can have this field. It may be relative to the site. Since `v0.4.0`. |
| `keywords` | array of strings | **After `v0.4.0`** ([commit `aa9aa78`](https://github.com/UAMS-Web/aether-campus-wayfinding/blob/aa9aa78ef1f31a137bc61380f2fbecf8c5702db2/src/Http/Controllers/PlacesController.php)). Other names people search for, empty when there are none. |

The list is empty when the site has no places. A listed place can still fail to route.

## Codes in use

A posted QR code holds the full address of a page on the site, and the last part of that address is its code. `anchors` lists every code in use ([`AnchorsController`][anchors]):

```json
{"version": 1, "status": "ok", "anchors": [{"code": "ab23cd45", "place": "a1b2c3"}]}
```

- `code` is in lower case. Compare without regard to case.
- `place` is the `id` the places endpoint gives.
- A code that is retired or never existed is left out, so a client cannot tell the two apart.
- The path before the code is set per site and is not in the response.
- A client matches the code itself and never sends it.

## Beacons in use

`beacons` lists every Bluetooth beacon in use ([`BeaconsController`][beacons]):

```json
{"version": 1, "status": "ok", "beacons": [{"beacon": "0f0e0d0c-0b0a-4908-8706-050403020100-1-2", "place": "a1b2c3"}]}
```

- `beacon` is the identifier the beacon broadcasts, in lower case, as the host's editors wrote it.
- `place` is the `id` the places endpoint gives.
- A client matches the beacon itself and never sends it, so the server does not learn where a person is.

The shared engine does not read this endpoint yet.

## Route

```
GET /!/aether-campus-wayfinding/route?from=<id>&to=<id>&step_free=1
```

| Parameter | Required | Value |
| --- | --- | --- |
| `from` | yes | The id of the start place. A string; surrounding space is trimmed. |
| `to` | yes | The id of the destination place. Same rules. |
| `step_free` | no | `1`, `true`, `on` and `yes`, in upper or lower case, ask for a route without steps. Any other value, or none, does not. |
| `site` | no | See [the site of a request](#the-site-of-a-request). |

`from` and `to` name places by `id`, never by coordinates. Send ids from the places endpoint: a building that another package supplies is also found by that package's own identifier, and the answer then carries the listed `id`, not the one sent. The shared engine refuses such an answer.

### Success

Status `200`, JSON ([`RouteController`][controller], [`Route`][route]).

| Field of `route` | Type | Meaning |
| --- | --- | --- |
| `from`, `to` | object | The start and the destination, with the fields below. |
| `step_free` | boolean | Whether the route was planned without steps. |
| `distance` | integer | Meters. |
| `duration` | integer | Estimated seconds at the site's walking speed, with the time to change floors, such as the wait for an elevator. |
| `summary` | string | One line, such as `156 m, about 3 minutes on foot`. |
| `geometry` | object | A GeoJSON `LineString`. `coordinates` holds positions as `[longitude, latitude]`, start first. |
| `steps` | array | What to do, in order, with the fields below. |
| `floors` | array | The floors the route passes through, in order, with `null` for each time it is outdoors. A route outdoors has `[null]`. |
| `notes` | array of strings | What to know before setting out, such as a missing step-free entrance or steps on the way. May be empty. |
| `floor_plans_url` | string or null | The page that draws the route on the building's floor plans, or `null` when the route stays outdoors or there is no such page. The add-on sends it relative to the site. |
| `closures` | array | The closed walkways, connectors and entrances the route goes around, the same ones `notes` names. Empty when no closure changes the route. |

| Field of `from` and `to` | Type | Meaning |
| --- | --- | --- |
| `id`, `title` | string | The place. |
| `entrance` | string or null | The label of the building entrance used, when it has one. |
| `arrival` | string or null | The entrance's arrival description. |
| `lat`, `lng` | number | The point used. |
| `floor` | object or null | The floor the point is on, or `null` outdoors. |

| Field of `steps[]` | Type | Meaning |
| --- | --- | --- |
| `instruction` | string | A sentence for a person ([`Directions`][directions]). |
| `meters` | integer | The distance the step covers; `0` for the start and the arrival. The steps add up to `distance`. |
| `coordinate` | integer | The index in `geometry.coordinates` where the step begins. Its part of the line ends where the next step begins. It does not say which step a person is on. |
| `floor` | object or null | The floor the step begins on, or `null` outdoors. |

A floor is `{"level": 2, "label": "Level 2"}`: `level` is a whole number, negative below ground, and `label` is for a person.

| Field of `closures[]` | Type | Meaning |
| --- | --- | --- |
| `name` | string or null | The feature's name, or `null` when it has none. |
| `geometry` | object | A GeoJSON geometry: a `LineString` or `MultiLineString` holding the whole walkway, or a `Point` for a connector or entrance. |

Another backend may leave out `floor`, `floors`, `floor_plans_url`, `closures` and `steps[].coordinate`. A client shows the route and its written steps without them, and leaves out a closure it cannot read, which `notes` still names.

The line can hold one position, which GeoJSON does not allow, when the two places are at one point on different floors ([`RoutePlanner`][planner]). A client accepts it without failing.

### What `step_free` promises

A step-free route follows no walkway marked as having steps and takes no stairs or escalator. On its way indoors it goes through no entrance recorded as not step-free. A building is reached at its step-free entrance when one is recorded with a point. When none is, the route uses the main entrance or the building's own point and says so in `notes` ([`RoutePlanner`][planner]).

That note is written only for a building. On a route that goes indoors, another note names each entrance on the way that is not recorded as step-free. At any other place reached outdoors, nothing in the answer tells whether the end is step-free: a place with no point of its own is reached at its building's main entrance, without a note, and `summary` can still end in "step-free". So a client does not call an end step-free because `step_free` is true and `notes` is empty.

**After `v0.4.0`** ([open pull request #154](https://github.com/UAMS-Web/aether-campus-wayfinding/pull/154), not merged): such a place is reached like its building, with the note, and another note says when the way between an end and the walkways may have steps.

## Failure

A failure the add-on reports has this body on every endpoint ([`RouteController`][controller]):

| Field | Type | Meaning |
| --- | --- | --- |
| `version` | integer | `1` |
| `status` | string | `failed` |
| `reason` | string | A code from the table below. |
| `message` | string | A sentence for a person, in English. |
| `directory_url` | string or null | The site's place directory page, when the host configures one. It may be relative to the site. |

| `reason` | Status | When |
| --- | --- | --- |
| `rate_limited` | 429 | Too many requests from one address. |
| `invalid_request` | 422 | `site` is not a site of the host, or `from` or `to` is missing, blank or not a string. |
| `same_place` | 422 | `from` and `to` are one place. |
| `unknown_place` | 422 | An id is not a listed place. |
| `no_coordinate` | 422 | A place has no point. |
| `same_point` | 422 | Two different places are at one point on one floor. |
| `unavailable` | 503 | The site has no usable walkways file. |
| `no_step_free_route` | 404 | Ways exist, and every one has steps or, indoors, an entrance recorded as not step-free. |
| `no_route` | 404 | No walkway connects the two places. |

The rows are in the order the add-on checks them, so a request with two faults gets the first, with three exceptions. The start is checked in full before the destination, so a start without a point comes before an unknown destination. Two different ids of one place are compared only after both are found. And `same_point` is checked once more after the walkways are read, for a place whose floor is not mapped. `places`, `anchors` and `beacons` give only the first two.

Branch on `reason`, show `message`, and treat an unknown `reason` as a failure with its `message`. The server can also answer outside this shape, for example a `500`, a maintenance `503`, or a `404` from a site without the add-on. A client should treat any body it cannot read as "routes cannot be reached", as the add-on's own page does ([`route.js`][js]).

## Rate limit

- 30 requests a minute from one client address to each endpoint by default, each counted apart. The host sets one number for all of them, `routing.rate_limit` ([`ServiceProvider`][provider], [`config`][config]).
- Every request within the limit counts, including ones that fail ([`ThrottleRequests` 147-176][throttle]).
- Answers within the limit carry `X-RateLimit-Limit` and `X-RateLimit-Remaining`.
- A limited request gets `429` with `reason: rate_limited` and the headers `Retry-After` (seconds), `X-RateLimit-Reset` (Unix time), `X-RateLimit-Limit` and `X-RateLimit-Remaining` ([`ThrottleRequests` 237-310][throttle]).

On a `429`, a client:

1. does not retry until `Retry-After` seconds have passed,
2. shows `message` and, when present, the directory link,
3. keeps showing the last route it has.

A client also asks for a route only when a person asks for one, and does not prefetch. People on one network, such as a campus Wi-Fi, can share one public address and so one limit.

## What an organization supplies

Nothing here is specific to one organization. Each one supplies:

| Value | Where |
| --- | --- |
| The site's address, and the action prefix if changed | The app's configuration |
| Its places: names, ids, points and building entrances | The `points_of_interest` collection of `aether-campus` ([`PlaceDirectory`][directory]) |
| Its codes and beacons, if it has any | The `campus_anchors` and `campus_beacons` collections; `anchors.url` is the path before a printed code |
| Its floor plans. Without them no route goes indoors | The `floor_plans` collection; `floor_plans.url` is the path of the pages |
| Its walkways, a GeoJSON file | `routing.paths` |
| How far a place may be from a walkway (default 75 m) | `routing.snap_distance` |
| Walking speed (default 1.2 m/s) | `routing.walking_speed` |
| Requests per minute to each endpoint (default 30) | `routing.rate_limit` |
| The place directory page's address | `routing.directory_url` |
| The map style, if a map is shown; routing does not need it | `map.style_url` |

The settings are in the add-on's [`config`][config]. A backend that is not the add-on supplies the same information its own way and serves [`openapi.yaml`](openapi.yaml) at a base address the app is configured with.

[actions]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/routes/actions.php
[site]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Http/RequestedSite.php
[controller]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Http/Controllers/RouteController.php
[places]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Http/Controllers/PlacesController.php
[anchors]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Http/Controllers/AnchorsController.php
[beacons]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Http/Controllers/BeaconsController.php
[provider]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/ServiceProvider.php
[planner]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Routing/RoutePlanner.php
[route]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Routing/Route.php
[directions]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Routing/Directions.php
[directory]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/src/Places/PlaceDirectory.php
[config]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/config/aether-campus-wayfinding.php
[js]: https://github.com/UAMS-Web/aether-campus-wayfinding/blob/f8b71f0ba2acfb5ab85295bbbc68ff42d2dc7972/resources/js/campus-map/route.js
[cache]: https://github.com/symfony/http-foundation/blob/v8.2.2/ResponseHeaderBag.php
[throttle]: https://github.com/laravel/framework/blob/v13.46.0/src/Illuminate/Routing/Middleware/ThrottleRequests.php
[st-routes]: https://github.com/statamic/cms/blob/v6.43.2/config/routes.php
[st-web]: https://github.com/statamic/cms/blob/v6.43.2/routes/web.php
[st-addon]: https://github.com/statamic/cms/blob/v6.43.2/src/Providers/AddonServiceProvider.php#L610-L617
