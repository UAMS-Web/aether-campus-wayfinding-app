// Positions on the fictional campus, in meters east and north of its origin, matching examples/linden/campus.py.
export const origin = [-20, 10]
export const at = (east, north) => [
  Number((origin[0] + east / (111195 * Math.cos(origin[1] * Math.PI / 180))).toFixed(7)),
  Number((origin[1] + north / 111195).toFixed(7))
]
