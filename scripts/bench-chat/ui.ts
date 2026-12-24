// The UI's half of the chat: mounts the real output panel in a headless browser (production React,
// the app's own styles) and times what a person waits for, up to the next painted frame.
import { build } from 'esbuild'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Row } from './report.ts'

const BROWSERS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
]

const LABELS: Record<string, string> = {
  open: 'open',
  back: 'switch back to an agent seen before',
  append: 'one new reply arrives',
  earlier: 'load earlier, show them',
  tick: 'unrelated update, earlier shown',
  find: 'type a letter in Find',
  convert: 'messages to chat thread (no React)'
}

export async function benchUi(src: string, pages: { newest: unknown; older: unknown }, dir: string, runs: number): Promise<Row[]> {
  const browser = BROWSERS.find((path) => path && existsSync(path))
  if (!browser) {
    console.log('UI part skipped: no Edge or Chrome found (set CHROME_PATH).')
    return []
  }
  await build({
    entryPoints: { page: resolve('scripts/bench-chat/page.tsx') },
    outdir: dir,
    bundle: true,
    format: 'esm',
    splitting: true,
    jsx: 'automatic',
    target: ['chrome120'],
    define: { 'process.env.NODE_ENV': '"production"' },
    alias: { 'bench-src': src },
    logLevel: 'error'
  })
  await writeFile(join(dir, 'data.js'), `window.benchData = ${JSON.stringify({ ...pages, runs })}`)
  await writeFile(join(dir, 'index.html'), '<!doctype html><html data-surface="dashboard"><meta charset="utf-8"><link rel="stylesheet" href="page.css"><body><div id="root" style="width:420px;height:900px"></div><script src="data.js"></script><script type="module" src="page.js"></script></body></html>')
  // file:// pages may not load modules without this flag; the profile is a throwaway folder.
  const child = spawn(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files', '--window-size=1000,1000', '--remote-debugging-port=0', `--user-data-dir=${join(dir, 'profile')}`, 'about:blank'], { stdio: 'ignore' })
  const exited = new Promise((done) => child.once('exit', done))
  try {
    const page = await connect(join(dir, 'profile', 'DevToolsActivePort'))
    await page.send('Page.enable')
    await page.send('Page.navigate', { url: pathToFileURL(join(dir, 'index.html')).href })
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: 'new Promise((ok) => { const wait = () => (window.runBench ? ok() : setTimeout(wait, 50)); wait() }).then(() => window.runBench())' })
    if (exceptionDetails) throw new Error(`The page failed: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`)
    const { samples, notes, answerMs } = result.value as { samples: Record<string, number[]>; notes: Record<string, string>; answerMs: number }
    if (process.env.BENCH_SHOT) await writeFile(process.env.BENCH_SHOT, Buffer.from((await page.send('Page.captureScreenshot')).data, 'base64'))
    await page.send('Browser.close').catch(() => undefined)
    return Object.entries(samples).map(([name, list]) => ({ group: `UI, headless browser, every worker answer takes ${answerMs} ms`, name: LABELS[name] ?? name, samples: list, note: notes[name] ?? '' }))
  } finally {
    const timer = setTimeout(() => child.kill(), 3000)
    await exited
    clearTimeout(timer)
  }
}

async function connect(portFile: string) {
  let port: string | undefined
  for (let i = 0; i < 100 && !port; i++) {
    port = await readFile(portFile, 'utf8').then((text) => text.split('\n')[0], () => undefined)
    if (!port) await new Promise((done) => setTimeout(done, 100))
  }
  if (!port) throw new Error('The browser did not start.')
  const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[]
  const socket = new WebSocket(targets.find((t) => t.type === 'page')!.webSocketDebuggerUrl)
  await new Promise((done, failed) => {
    socket.onopen = done
    socket.onerror = failed
  })
  let id = 0
  const waiting = new Map<number, (message: any) => void>()
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data))
    waiting.get(message.id)?.(message)
    waiting.delete(message.id)
  }
  socket.onclose = () => waiting.forEach((done) => done({ error: { message: 'The browser closed.' } }))
  return {
    send: (method: string, params: Record<string, unknown> = {}) =>
      new Promise<any>((done, failed) => {
        waiting.set(++id, (message) => (message.error ? failed(new Error(message.error.message)) : done(message.result)))
        socket.send(JSON.stringify({ id, method, params }))
      })
  }
}
