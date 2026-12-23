// Opens the dashboard link in the person's default browser. Panels ask Orca (shell.openExternal);
// a worker command, such as the status bar item's, has no such call, so it asks the system.
import { execFile } from 'node:child_process'
import { join } from 'node:path'

/** The system's own "open this link" program. Never a shell, so the link cannot be read as a command. */
export function browserCommand(url: string, os: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): { file: string; args: string[] } {
  if (os === 'win32') return { file: join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'), args: ['url.dll,FileProtocolHandler', url] }
  return { file: os === 'darwin' ? 'open' : 'xdg-open', args: [url] }
}

export function openInBrowser(url: string): Promise<void> {
  const { file, args } = browserCommand(url)
  return new Promise((resolve, reject) => {
    // The link holds the access token: report the program that failed, never the full command line.
    execFile(file, args, { timeout: 10_000, windowsHide: true }, (error) => (error ? reject(new Error(`${file} could not open the browser`)) : resolve()))
  })
}
