export type Row = { group: string; name: string; samples: number[]; note: string }

export function median(samples: number[]): number {
  const sorted = [...samples].sort((a, b) => a - b)
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
}

const ms = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2))

export function print(rows: Row[]): void {
  let group = ''
  for (const row of rows) {
    if (row.group !== group) console.log(`\n${(group = row.group)}`)
    console.log(`  ${row.name.padEnd(34)} ${ms(median(row.samples)).padStart(8)} ms   ${`${ms(Math.min(...row.samples))}–${ms(Math.max(...row.samples))}`.padEnd(16)} n=${String(row.samples.length).padEnd(3)} ${row.note}`)
  }
}
