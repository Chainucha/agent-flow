// How long the Chat tab takes, on made-up transcripts of realistic size. Prints a table.
//
//   node --import tsx scripts/bench-chat.ts                       everything (about a minute)
//   node --import tsx scripts/bench-chat.ts --only worker         only reading transcripts, or --only ui
//   node --import tsx scripts/bench-chat.ts --src <other src dir> the same for another copy of src/
//
// The other copy must sit inside this repository (e.g. .local/before/src) so it finds node_modules.
// The UI part needs Edge or Chrome (CHROME_PATH picks one) and is skipped without it.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { print, type Row } from './bench-chat/report.ts'
import { writeTranscript } from './bench-chat/transcripts.ts'
import { benchOrchestrationWorker, benchTranscript } from './bench-chat/worker.ts'
import { benchUi } from './bench-chat/ui.ts'

const option = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const src = resolve(option('--src') ?? 'src')
const only = option('--only')
const RUNS = 7

const dir = await mkdtemp(join(tmpdir(), 'agent-flow-bench-'))
try {
  const rows: Row[] = []
  const files = []
  for (const megabytes of only === 'ui' ? [5] : [5, 25, 57]) files.push(await writeTranscript(join(dir, `${megabytes}.jsonl`), megabytes * 1048576, megabytes))
  let pages
  for (const file of files) {
    const result = await benchTranscript(src, file, RUNS)
    pages ??= result
    if (only !== 'ui') rows.push(...result.rows)
  }
  if (only !== 'ui') rows.push(...(await benchOrchestrationWorker(src, 2)))
  if (only !== 'worker') rows.push(...(await benchUi(src, pages!, dir, RUNS)))
  print(rows)
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
