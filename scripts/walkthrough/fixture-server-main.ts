// Runs the stand-in server in its own process (the walkthrough's Orca calls are synchronous and
// would otherwise block it). Prints one JSON line with its address; stops when stdin closes.
import { startFixtureServer, UI_DIR } from './fixture-server.ts'

// FIXTURE_UI_DIR: serve another build (e.g. a non-minified one while debugging).
// FIXTURE_DENSE=1: a busy day (about 100 agents) instead of the small run.
// FIXTURE_REAL=1: one real day (59 agents, 42 of them finished subagents).
const server = await startFixtureServer(process.env.FIXTURE_UI_DIR || UI_DIR, { data: process.env.FIXTURE_REAL === '1' ? 'real' : process.env.FIXTURE_DENSE === '1' ? 'dense' : 'small' })
process.stdout.write(JSON.stringify({ origin: server.origin, url: server.url }) + '\n')
const stop = () => void server.stop().finally(() => process.exit(0))
process.stdin.on('end', stop)
process.stdin.resume()
process.on('SIGTERM', stop)
