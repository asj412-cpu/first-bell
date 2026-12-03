import assert from 'node:assert/strict'
import test from 'node:test'
import { formatChain, pairingChains } from './pairings.js'

const PHOTO = [
  { giver: 'Paul Quiroga', receiver: 'Ryan Stalder' },
  { giver: 'Debbie Wafford', receiver: 'Haley Stalder' },
  { giver: 'Scott Wafford', receiver: 'Andrew Johnson' },
  { giver: 'Stephanie Cress', receiver: 'Megan Johnson' },
  { giver: 'Kevin Cress', receiver: 'Michelle' },
  { giver: 'Haley Stalder', receiver: 'Kevin Cress' },
  { giver: 'Ryan Stalder', receiver: 'Debbie Wafford' },
  { giver: 'Megan Johnson', receiver: 'Scott Wafford' },
  { giver: 'Andrew Johnson', receiver: 'Stephanie Cress' },
  { giver: 'Molly Cress', receiver: 'Paul Quiroga' },
  { giver: 'Michelle', receiver: 'Noah Wafford' },
  { giver: 'Noah Wafford', receiver: 'Molly Cress' },
]

test('pairingChains finds both Thanksgiving loops', () => {
  const chains = pairingChains(PHOTO)
  assert.equal(chains.length, 2)
  const lines = chains.map(formatChain)
  assert.equal(lines.length, 2)
  const short = lines.find((line) => line.split(' → ').length === 5)
  const long = lines.find((line) => line.split(' → ').length === 9)
  assert.match(short, /Andrew Johnson/)
  assert.match(short, /Stephanie Cress/)
  assert.match(short, /Megan Johnson/)
  assert.match(short, /Scott Wafford/)
  assert.ok(short.startsWith(short.split(' → ').at(-1)))
  assert.match(long, /Haley Stalder → Kevin Cress/)
  assert.match(long, /Molly Cress → Paul Quiroga/)
  assert.match(long, /Noah Wafford → Molly Cress/)
  assert.ok(long.startsWith(long.split(' → ').at(-1)))
})

test('pairingChains ignores empty names and is stable', () => {
  assert.deepEqual(pairingChains([]), [])
  assert.equal(pairingChains(PHOTO).length, pairingChains([...PHOTO].reverse()).length)
  assert.equal(formatChain(pairingChains([{ giver: 'A', receiver: 'B' }, { giver: 'B', receiver: 'A' }])[0]), 'A → B → A')
})
