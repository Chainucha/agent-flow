// Builds the plugin folder (plugin/): the worker (Node ESM) and the UI bundle every surface loads.
// Release builds stay readable (names and line breaks kept, no source maps), as Orca's community
// catalog review expects: bundled output is fine when the source is in the repository.
import { build, context } from 'esbuild'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/postcss'
import postcss from 'postcss'

const watch = process.argv.includes('--watch')
// --local: a build for your own machine only (.local/plugin), with the chat-session driver that
// uses Orca's private runtime (local-chat/). Never published: the directory does not allow it.
const local = process.argv.includes('--local')
const PLUGIN = local ? '.local/plugin' : 'plugin'
const OUT = `${PLUGIN}/dist`

/** Dead code removed and syntax shortened, but names and line breaks kept: reviewable output. */
const readable = { minifySyntax: false, minifyWhitespace: false, minifyIdentifiers: false, legalComments: 'inline' }

/** Published builds get local-chat/none.ts in place of the private runtime driver (belt and braces with the define). */
const withoutLocalChat = {
  name: 'without-local-chat',
  setup(build) {
    build.onResolve({ filter: /local-chat\/index\.ts$/ }, (args) => (local ? undefined : { path: resolve('src/worker/local-chat/none.ts') }))
  }
}

/** Only styles/tailwind.css goes through Tailwind; every other stylesheet stays as written. */
const tailwind = {
  name: 'tailwind',
  setup(build) {
    const processor = postcss([tailwindcss({ optimize: false })])
    build.onLoad({ filter: /[\\/]styles[\\/]tailwind\.css$/ }, async ({ path }) => {
      const { css, messages } = await processor.process(await readFile(path, 'utf8'), { from: path })
      // The scanned components decide which utilities exist, so --watch follows them too.
      const watchFiles = [path, ...messages.filter((m) => m.type === 'dependency').map((m) => m.file)]
      const watchDirs = messages.filter((m) => m.type === 'dir-dependency').map((m) => m.dir)
      return { contents: css, loader: 'css', watchFiles, watchDirs }
    })
  }
}

const worker = {
  entryPoints: ['src/worker/main.ts'],
  outfile: `${OUT}/worker.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: watch ? 'inline' : false,
  external: ['orca', 'orca/*'],
  define: { __AF_LOCAL_CHAT__: String(local) },
  plugins: [withoutLocalChat],
  logLevel: 'info'
}

const ui = {
  entryPoints: { app: 'src/ui/main.tsx' },
  outdir: `${OUT}/ui`,
  bundle: true,
  platform: 'browser',
  format: 'esm',
  // The chat (assistant-ui + markdown) is about half the UI code; it loads when a chat opens.
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  target: ['chrome120'],
  jsx: 'automatic',
  // AF_DEV_UI=1: readable React errors with component stacks (debugging a crash), not for release.
  ...readable,
  sourcemap: watch ? 'inline' : false,
  define: { 'process.env.NODE_ENV': JSON.stringify(watch || process.env.AF_DEV_UI ? 'development' : 'production') },
  loader: { '.svg': 'file' },
  plugins: [tailwind],
  logLevel: 'info'
}

/** Runs dagre off the main thread; app.js starts it from this file next to itself. */
const layoutWorker = {
  entryPoints: { 'layout-worker': 'src/ui/graph/layout.worker.ts' },
  outdir: `${OUT}/ui`,
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: ['chrome120'],
  ...readable,
  logLevel: 'info'
}

async function copyStatic() {
  await mkdir(`${OUT}/ui`, { recursive: true })
  for (const file of ['panel.html', 'canvas.html', 'dashboard.html', 'icon.svg', 'icon-needs-you.svg']) await cp(`ui/${file}`, `${OUT}/ui/${file}`)
  // The installed folder carries its own README (images relative to it) and licence.
  const readme = (await readFile('README.md', 'utf8')).replaceAll('](plugin/assets/', '](assets/')
  await writeFile(`${PLUGIN}/README.md`, readme)
  await cp('LICENSE', `${PLUGIN}/LICENSE`)
  if (local) for (const entry of ['orca-plugin.json', 'assets', 'templates']) await cp(`plugin/${entry}`, `${PLUGIN}/${entry}`, { recursive: true })
}

if (watch) {
  await copyStatic()
  const contexts = await Promise.all([context(worker), context(ui), context(layoutWorker)])
  await Promise.all(contexts.map((ctx) => ctx.watch()))
  console.log('watching…')
} else {
  await rm(OUT, { recursive: true, force: true })
  await copyStatic()
  await Promise.all([build(worker), build(ui), build(layoutWorker)])
}
