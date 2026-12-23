import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { browserCommand } from '../src/worker/dashboard/open-in-browser.ts'

const url = 'http://127.0.0.1:4790/#token=a&b'

describe('open the board in the default browser', () => {
  it('hands the whole link to the system opener as one argument, without a shell', () => {
    const windows = browserCommand(url, 'win32', { SystemRoot: 'D:\\Win' })
    assert.match(windows.file, /^D:\\Win.System32.rundll32\.exe$/)
    assert.deepEqual(windows.args, ['url.dll,FileProtocolHandler', url])
    assert.deepEqual(browserCommand(url, 'darwin'), { file: 'open', args: [url] })
    assert.deepEqual(browserCommand(url, 'linux'), { file: 'xdg-open', args: [url] })
  })
})
