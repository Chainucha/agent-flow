// What the published build gets instead of local-chat/index.ts: nothing. build.mjs resolves the
// local-chat import here unless built with --local, so the private runtime driver is never bundled.
import type { LocalChat } from './index.ts'

export const localChat: LocalChat | null = null
