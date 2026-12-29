// The mini-map of the fortress form (ui/fortMap.js): which borders a click picks, drops or refuses.
import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleBorder } from '../src/ui/fortMap.js'
import { neighborIds } from '../src/modules/worldmap/hex.js'
const map = { provinces: {} }; for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) map.provinces[`p:${x},${y}`] = { terrain: 'Grassland', owner: 'a' }
const adjacent = (a, b) => neighborIds(a, 6, 6).includes(b), at = 'p:2,2', [n1] = neighborIds(at, 6, 6), beside = neighborIds(at, 6, 6).find(p => adjacent(p, n1)), across = neighborIds(at, 6, 6).find(p => p !== n1 && !adjacent(p, n1) && !neighborIds(at, 6, 6).some(q => adjacent(q, n1) && adjacent(q, p)))

test('a click picks a border, a second click drops it, also when it is written the other way round', () => {
  const one = toggleBorder(map, [], at, n1, adjacent).edges; assert.deepEqual(one, [[at, n1]]); assert.deepEqual(toggleBorder(map, one, at, n1, adjacent).edges, []); assert.deepEqual(toggleBorder(map, [[n1, at]], at, n1, adjacent).edges, []) })
test('the line stays continuous, and no border toward water is offered', () => {
  const one = [[at, n1]]; assert.equal(toggleBorder(map, one, at, beside, adjacent).edges.length, 2); assert.match(toggleBorder(map, one, at, across, adjacent).reason, /end to end/)
  assert.match(toggleBorder({ provinces: { ...map.provinces, [n1]: { terrain: 'Sea' } } }, [], at, n1, adjacent).reason, /No land/) })
