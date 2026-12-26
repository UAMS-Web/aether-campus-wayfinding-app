// The fictional Linden College map. Change this file to change what the map shows.
// Features are placed in meters east and north of the campus origin, matching examples/linden/campus.py.
const origin = [-20, 10]
export const at = (east, north) => [
  Number((origin[0] + east / (111195 * Math.cos(origin[1] * Math.PI / 180))).toFixed(7)),
  Number((origin[1] + north / 111195).toFixed(7))
]
const box = (west, south, east, north) => [at(west, south), at(east, south), at(east, north), at(west, north)]
const way = (kind, label, from, to, below = false) => ({kind, label, below, line: [at(...from), at(...to)]})

export default {
  origin,
  areas: [
    {kind: 'building', label: 'Library', ring: box(182, 8, 222, 52)},
    {kind: 'building', label: 'Campus Cafe', ring: box(44, 66, 116, 90)},
    {kind: 'building', label: 'Student Center', ring: box(42, -108, 118, -84)},
    {kind: 'building', label: 'Bell Tower', ring: box(166, -108, 208, -84)},
    {kind: 'garden', label: 'Sun Terrace', ring: box(362, 6, 408, 34)}
  ],
  ways: [
    way('walk', 'Fountain Walk', [0, 0], [80, 0], true),
    way('stairs', 'Library Stairs', [80, 0], [180, 0], true),
    way('walk', '', [80, 0], [80, 60]),
    way('ramp', 'East Ramp', [80, 60], [180, 60]),
    way('walk', '', [180, 60], [180, 0]),
    way('walk', '', [80, 0], [80, -80]),
    way('stairs', 'Tower Stairs', [80, -80], [180, -80]),
    way('walk', '', [380, 0], [450, 0])
  ],
  places: [
    {kind: 'gate', label: 'Garden Gate', at: at(0, 0), dy: -13, dx: 8},
    {kind: 'fountain', label: 'Fountain', at: at(80, 0), dx: -28}
  ]
}
