/** Build stable gift-exchange loops from giver → receiver pairs. */
export function pairingChains(pairs) {
  const next = new Map()
  for (const row of pairs || []) {
    const giver = (row.giver || '').trim()
    const receiver = (row.receiver || '').trim()
    if (giver && receiver) next.set(giver, receiver)
  }
  const seen = new Set()
  const chains = []
  const starts = [...next.keys()].sort((a, b) => a.localeCompare(b))
  for (const start of starts) {
    if (seen.has(start)) continue
    const people = [start]
    seen.add(start)
    let cur = next.get(start)
    while (cur && !seen.has(cur)) {
      people.push(cur)
      seen.add(cur)
      cur = next.get(cur)
    }
    chains.push({ people, loop: cur === start })
  }
  chains.sort((a, b) => a.people.length - b.people.length || a.people[0].localeCompare(b.people[0]))
  return chains
}

export function formatChain(chain) {
  if (!chain?.people?.length) return ''
  const line = chain.people.join(' → ')
  return chain.loop ? `${line} → ${chain.people[0]}` : line
}
