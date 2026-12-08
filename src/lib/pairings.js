/** Secret Santa pairings for the board: one row per giver, A to Z by giver. */
export function sortPairsByGiver(pairs) {
  return (pairs || [])
    .map((row) => ({
      giver: String(row?.giver || '').trim(),
      receiver: String(row?.receiver || '').trim(),
    }))
    .filter((row) => row.giver && row.receiver)
    .sort((a, b) => a.giver.localeCompare(b.giver, 'en', { sensitivity: 'base' }) || a.receiver.localeCompare(b.receiver, 'en', { sensitivity: 'base' }))
}
