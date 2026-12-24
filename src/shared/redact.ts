// Removes secrets from any text before it reaches a UI, the dashboard or history.

const REDACTED = '[redacted]'
const REDACTED_KEY = '[redacted-private-key]'

/** Well-known token shapes, replaced wherever they appear. Order matters. */
const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, REDACTED_KEY],
  // Bearer before the key=value rules: they would otherwise eat the word "Bearer".
  [/(Bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/g, '$1[redacted]'],
  [/\b(sk-ant-[A-Za-z0-9_-]{10,})/g, '[redacted-key]'],
  [/\b(sk-[A-Za-z0-9_-]{20,})/g, '[redacted-key]'],
  [/\b(gh[pousr]_[A-Za-z0-9]{20,})/g, '[redacted-token]'],
  [/\b(github_pat_[A-Za-z0-9_]{20,})/g, '[redacted-token]'],
  [/\b(xox[abprs]-[A-Za-z0-9-]{10,})/g, '[redacted-token]'],
  [/\bglpat-[A-Za-z0-9_.-]{20,}/g, '[redacted-token]'],
  [/\bnpm_[A-Za-z0-9]{36,}/g, '[redacted-token]'],
  [/\bhf_[A-Za-z0-9]{30,}/g, '[redacted-token]'],
  [/\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/g, '[redacted-aws-key]'],
  // Printed as a table there is no `=` or `:` between the name and the value.
  [/\b(aws_secret_access_key|aws_session_token|SecretAccessKey|SessionToken)([ \t|]+)[A-Za-z0-9/+=]{16,}/gi, `$1$2${REDACTED}`],
  [/\b(Authorization\s*[:=]\s*Basic\s+)[A-Za-z0-9+/_-]+=*/gi, `$1${REDACTED}`],
  // The whole header: a cookie's name does not say whether it is a login.
  [/\b((?:Set-)?Cookie["']?\s*:\s*["']?)(?=[^\s=;,"']+=)(?:[^\r\n"'\\]|(?<==)"[^"\r\n]*")+/gi, `$1${REDACTED}`],
  [/\b(AIza[0-9A-Za-z_-]{30,})/g, '[redacted-key]'],
  [/\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g, '[redacted-jwt]'],
  // URL credentials: keep the user name, hide the password.
  [/\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@?#]+:)[^\s@/?#]+@/gi, `$1${REDACTED}@`]
]

// ── Sensitive key names ─────────────────────────────────────────────────────

/** Any of these word segments makes a key sensitive (`client_secret`, `dbPassword`). */
const STRONG_SEGMENTS = new Set(['password', 'passwd', 'passphrase', 'secret', 'credential', 'credentials', 'authorization', 'apikey', 'privatekey'])
/** `key` as the last segment is sensitive only after one of these (`api_key`, `privateKey`) or in an UPPER_CASE env name. */
const KEY_PREFIXES = new Set(['api', 'access', 'private', 'secret', 'auth', 'signing', 'encryption', 'master', 'client', 'license', 'session', 'account'])

function segments(key: string): string[] {
  return key
    .split(/[_.-]+/)
    .flatMap((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(' '))
    .filter(Boolean)
    .map((seg) => seg.toLowerCase())
}

/** True for names like `password`, `GITHUB_TOKEN`, `AWS_SECRET_ACCESS_KEY`, `api-key`, `accessToken`; false for `keyboard`, `token_count`, `max_tokens`. */
export function isSensitiveKey(key: string): boolean {
  const segs = segments(key)
  if (segs.length === 0) return false
  if (segs.some((seg) => STRONG_SEGMENTS.has(seg))) return true
  const upper = /[A-Z]/.test(key) && key === key.toUpperCase()
  const last = segs[segs.length - 1]
  if (last === 'token') return true
  if (last === 'key') return upper || (segs.length > 1 && KEY_PREFIXES.has(segs[segs.length - 2]))
  if (last === 'pass') return upper
  // `DB_PWD`; alone it is usually the working directory, see isSecret.
  if (last === 'pwd') return segs.length > 1
  return false
}

const PATH_START = /^(?:\.{0,2}[\\/]|~|[A-Za-z]:[\\/]|\$)/

/** Like isSensitiveKey, but `Pwd` alone is a password (SQL connection strings) unless its value is a folder. */
function isSecret(key: string, value: string): boolean {
  return isSensitiveKey(key) || (key.toLowerCase() === 'pwd' && !PATH_START.test(value))
}

function alreadyRedacted(value: string): boolean {
  return value.startsWith('[redacted')
}

// ── Key/value rules ─────────────────────────────────────────────────────────

const KEY = String.raw`[A-Za-z][A-Za-z0-9_.-]*`
const DQ = String.raw`"((?:\\.|[^"\\\n])*)"`
const SQ = String.raw`'((?:\\.|[^'\\\n])*)'`

type Handler = (groups: (string | undefined)[]) => string | null

/**
 * Like String.replace, but when the handler declines (returns null) the scan resumes one character
 * later instead of after the whole match, so a non-secret value can never swallow a following
 * `token=…` (`a=b,token=…`, `https://x/?token=…`).
 */
function replaceEach(text: string, pattern: RegExp, handler: Handler): string {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g')
  let out = ''
  let copied = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const replacement = handler(m.slice(1))
    if (replacement === null) {
      re.lastIndex = m.index + 1
      continue
    }
    out += text.slice(copied, m.index) + replacement
    copied = m.index + m[0].length
    re.lastIndex = copied
  }
  return out + text.slice(copied)
}

/** `"password": "…"` / `'api_key': '…'` (JSON, Python dicts). Quotes are kept so JSON stays valid. */
const QUOTED_KEY = new RegExp(String.raw`(["'])(${KEY})\1(\s*:\s*)(?:${DQ}|${SQ})`, 'g')

function redactQuotedKeys(text: string): string {
  return replaceEach(text, QUOTED_KEY, ([q, key, sep, dq, sq]) => {
    const value = dq ?? sq ?? ''
    if (!value || alreadyRedacted(value) || !isSecret(key!, value)) return null
    const vq = dq !== undefined ? '"' : "'"
    return `${q}${key}${q}${sep}${vq}${REDACTED}${vq}`
  })
}

/** The same within a string, where the quotes are escaped: `\"password\": \"…\"`, with more backslashes when nested deeper. */
const ESCAPED_KEY = new RegExp(String.raw`(\\{1,15}["'])(${KEY})\1(\s*:\s*)\1([^\n]*?)(?<!\\)\1`, 'g')

function redactEscapedKeys(text: string): string {
  return replaceEach(text, ESCAPED_KEY, ([q, key, sep, value]) => (value && !alreadyRedacted(value) && isSecret(key!, value) ? `${q}${key}${q}${sep}${q}${REDACTED}${q}` : null))
}

/** `--password x`, `--api-key=x`, `--token "a b"`. */
const CLI_FLAG = new RegExp(String.raw`(?<![\w-])(--(${KEY}))(=|[ \t]+)(?:${DQ}|${SQ}|([^\s"'-][^\s"']*))`, 'g')

function redactCliFlags(text: string): string {
  return replaceEach(text, CLI_FLAG, ([flag, name, sep, dq, sq, bare]) => {
    const value = dq ?? sq ?? bare ?? ''
    if (!value || alreadyRedacted(value) || !isSecret(name!, value)) return null
    return `${flag}${sep}${REDACTED}`
  })
}

/** `password=…`, `secret: "a b c"`, `export OPENAI_API_KEY="…"`, `?token=…`. */
const ASSIGNMENT = new RegExp(String.raw`(?<![\w.-])(${KEY})(\s*[:=]\s*)(?:${DQ}|${SQ}|([^\s"'&]+))`, 'g')
const MIN_BARE_VALUE = 6

function redactAssignments(text: string): string {
  return replaceEach(text, ASSIGNMENT, ([key, sep, dq, sq, bare]) => {
    if (!isSecret(key!, dq ?? sq ?? bare ?? '')) return null
    if (bare !== undefined) {
      // Short bare values are usually prose ("password: yes"); auth schemes keep their own rule.
      if (bare.length < MIN_BARE_VALUE || alreadyRedacted(bare) || /^(Bearer|Basic)$/i.test(bare)) return null
    } else {
      const value = dq ?? sq ?? ''
      if (!value || alreadyRedacted(value)) return null
    }
    return `${key}${sep}${REDACTED}`
  })
}

// ── Commands that take a password without naming it ─────────────────────────

/** One argument, quoted (also with escaped quotes) or not. */
const ARG = String.raw`(?:\\*"[^"\r\n]*"|'[^'\r\n]*'|[^\s"']+)`
/** The rest of a command, also over lines that end in a backslash. */
const REST = String.raw`(?:\\\r?\n|[^\r\n])*`

const CURL = new RegExp(String.raw`\bcurl\b${REST}`, 'g')
/** `-u name:password`, `-su name:password`, `--user "name:password"`. Hidden whole: an API key can be the name. */
const CURL_LOGIN = /(\s(?:-[A-Za-z]{0,8}[uU]|--user|--proxy-user)\s*=?\s*)(?:\\*"[^":\r\n]*:[^"\r\n]*"|'[^':\r\n]*:[^'\r\n]*'|[^\s"':]+:[^\s"']*)/g

const MYSQL = new RegExp(String.raw`\b(?:mysql(?:dump|admin|import|check|show)?|mariadb(?:-dump|-admin)?)\b${REST}`, 'g')
/** `-pPassword` has no space; `-p 8080:80` and `-p8080:80` are ports of another command on the line. */
const MYSQL_PASSWORD = new RegExp(String.raw`(\s-p)(?!\d+:\d+)${ARG}`, 'g')

/** `net use \\server\share /user:name password`, and the same with the password before `/user:`. */
const NET_USE_AFTER = new RegExp(String.raw`(\bnet(?:\.exe)?\s+use\s[^\r\n]{0,300}?\/user:${ARG}[ \t]+(?:\/\S+[ \t]+)*)(?![\/&|;*])${ARG}`, 'gi')
const NET_USE_BEFORE = new RegExp(String.raw`(\bnet(?:\.exe)?\s+use\s[^\r\n]{0,300}?\\\\\S+[ \t]+)(?![\/&|;*])${ARG}(?=[ \t][^\r\n]{0,300}?\/user:)`, 'gi')

function redactCommands(text: string): string {
  return text
    .replace(CURL, (command) => command.replace(CURL_LOGIN, `$1${REDACTED}`))
    .replace(MYSQL, (command) => command.replace(MYSQL_PASSWORD, `$1${REDACTED}`))
    .replace(NET_USE_AFTER, `$1${REDACTED}`)
    .replace(NET_USE_BEFORE, `$1${REDACTED}`)
}

// ── Public API ──────────────────────────────────────────────────────────────

export function redact(text: string): string {
  let out = text
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement)
  out = redactQuotedKeys(out)
  out = redactEscapedKeys(out)
  out = redactCliFlags(out)
  out = redactAssignments(out)
  out = redactCommands(out)
  return out
}

/** As JSON text. Each string is redacted before JSON escapes its quotes, which would hide `--password "x"` from the rules. */
export function redactJson(value: unknown): string {
  return redact(JSON.stringify(value, (_key, leaf: unknown) => (typeof leaf === 'string' ? redact(leaf) : leaf)))
}

export function redactNullable(text: string | null | undefined): string | null {
  return text == null ? null : redact(text)
}

/** Redacts first, then truncates, so a cut can never leave a partial secret behind. */
export function redactAndTruncate(text: string, max: number): string {
  return truncate(redact(text), max)
}

const KEY_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/
const KEY_END = /-----END [A-Z ]*PRIVATE KEY-----/

/** One word of base64, also with a line number or a frame around it. */
function isKeyBody(line: string): boolean {
  const words = line.split(/[^A-Za-z0-9+/=]+/).filter(Boolean)
  return words.length === 1 || (words.length === 2 && /^\d+$/.test(words[0]))
}

/**
 * For the lines of a terminal: a private key spans lines, and its first or last line can be outside the page that
 * was read. Every other secret is looked for line by line, so "password:" never takes the next line for its value.
 */
export function redactLines(lines: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const begin = lines[i].search(KEY_BEGIN)
    if (begin >= 0) {
      let end = i
      while (end < lines.length && !KEY_END.test(lines[end]) && (end === i || !KEY_BEGIN.test(lines[end]))) end++
      if (end < lines.length && KEY_END.test(lines[end])) {
        out.push(redact(lines.slice(i, end + 1).join('\n')))
        i = end
      } else {
        out.push(redact(lines[i].slice(0, begin)) + REDACTED_KEY)
        while (i + 1 < lines.length && isKeyBody(lines[i + 1])) i++
      }
    } else if (KEY_END.test(lines[i])) {
      while (out.length && isKeyBody(out[out.length - 1])) out.pop()
      out.push(REDACTED_KEY)
    } else out.push(redact(lines[i]))
  }
  return out
}

/** Strips ANSI/OSC escape sequences from terminal output. */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\u001b[@-Z\\-_78=>]/g, '')
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}
