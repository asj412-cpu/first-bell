import assert from 'node:assert/strict'
import test from 'node:test'
import { sortPairsByGiver } from './pairings.js'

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

test('sortPairsByGiver lists the 12 Thanksgiving pairs A to Z by giver', () => {
  const rows = sortPairsByGiver(PHOTO).map((row) => `${row.giver} -> ${row.receiver}`)
  assert.deepEqual(rows, [
    'Andrew Johnson -> Stephanie Cress',
    'Debbie Wafford -> Haley Stalder',
    'Haley Stalder -> Kevin Cress',
    'Kevin Cress -> Michelle',
    'Megan Johnson -> Scott Wafford',
    'Michelle -> Noah Wafford',
    'Molly Cress -> Paul Quiroga',
    'Noah Wafford -> Molly Cress',
    'Paul Quiroga -> Ryan Stalder',
    'Ryan Stalder -> Debbie Wafford',
    'Scott Wafford -> Andrew Johnson',
    'Stephanie Cress -> Megan Johnson',
  ])
})

test('sortPairsByGiver drops empty rows and does not mutate input', () => {
  const input = [{ giver: ' B ', receiver: 'A' }, { giver: '', receiver: 'X' }, null]
  assert.deepEqual(sortPairsByGiver(input), [{ giver: 'B', receiver: 'A' }])
  assert.equal(input.length, 3)
  assert.deepEqual(sortPairsByGiver(undefined), [])
})
