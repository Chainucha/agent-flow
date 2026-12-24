import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isSensitiveKey, redact, redactAndTruncate, redactJson, redactLines, redactNullable, stripAnsi, truncate } from '../src/shared/redact.ts'

describe('redact', () => {
  it('redacts Anthropic and OpenAI style keys', () => {
    assert.equal(redact('key sk-ant-api03-abcdefghijklmnop end'), 'key [redacted-key] end')
    assert.equal(redact('sk-abcdefghijklmnopqrstuvwx'), '[redacted-key]')
  })

  it('redacts GitHub tokens', () => {
    assert.equal(redact('ghp_' + 'a'.repeat(36)), '[redacted-token]')
    assert.equal(redact('gho_' + 'B'.repeat(24)), '[redacted-token]')
    assert.equal(redact('github_pat_' + '1'.repeat(30)), '[redacted-token]')
  })

  it('redacts Slack, AWS and Google keys', () => {
    assert.equal(redact('xoxb-1234567890-abc'), '[redacted-token]')
    assert.equal(redact('AKIAABCDEFGHIJKLMNOP'), '[redacted-aws-key]')
    assert.equal(redact('AIza' + 'x'.repeat(35)), '[redacted-key]')
  })

  it('redacts JWTs', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'
    assert.equal(redact(`token ${jwt}`), 'token [redacted-jwt]')
  })

  it('redacts a bare bearer token', () => {
    assert.equal(redact('Bearer abcdefghijklmnop123'), 'Bearer [redacted]')
  })

  it('redacts the token in an "Authorization: Bearer <token>" header', () => {
    const out = redact('Authorization: Bearer abcdefghijklmnop123')
    assert.ok(!out.includes('abcdefghijklmnop123'), `token leaked: ${out}`)
  })

  it('redacts password=, secret: and api_key= assignments', () => {
    assert.equal(redact('password=hunter22'), 'password=[redacted]')
    assert.equal(redact('PASSWORD: "hunter22"'), 'PASSWORD: [redacted]')
    assert.equal(redact("secret='abcdef12'"), 'secret=[redacted]')
    assert.equal(redact('api_key=abcdef123'), 'api_key=[redacted]')
    assert.equal(redact('api-key: abcdef123'), 'api-key: [redacted]')
    assert.equal(redact('password=abc'), 'password=abc', 'short values are left alone')
  })

  it('redacts private key blocks', () => {
    const block = '-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA\nabc\n-----END RSA PRIVATE KEY-----'
    assert.equal(redact(`before\n${block}\nafter`), 'before\n[redacted-private-key]\nafter')
    assert.equal(redact('-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----'), '[redacted-private-key]')
  })

  it('leaves ordinary text alone', () => {
    const text = 'Refactor the task-runner and run npm test; skip ghp_short.'
    assert.equal(redact(text), text)
  })

  it('redactNullable passes null through', () => {
    assert.equal(redactNullable(null), null)
    assert.equal(redactNullable(undefined), null)
    assert.equal(redactNullable('password=hunter22'), 'password=[redacted]')
  })
})

describe('stripAnsi', () => {
  it('strips SGR colour codes', () => assert.equal(stripAnsi('\u001b[31mred\u001b[0m \u001b[1;32mok\u001b[m'), 'red ok'))
  it('strips cursor and private-mode CSI', () => assert.equal(stripAnsi('\u001b[2K\u001b[1A\u001b[?25lhi\u001b[?25h'), 'hi'))
  it('strips OSC with BEL terminator', () => assert.equal(stripAnsi('\u001b]0;window title\u0007text'), 'text'))
  it('strips OSC with ST terminator (hyperlinks)', () => assert.equal(stripAnsi('\u001b]8;;https://x.dev\u001b\\link\u001b]8;;\u001b\\'), 'link'))
  it('strips two-byte Fe escapes', () => assert.equal(stripAnsi('a\u001bMb\u001bDc'), 'abc'))
  it('keeps plain text', () => assert.equal(stripAnsi('plain [brackets] text'), 'plain [brackets] text'))
})

describe('truncate', () => {
  it('keeps short text and cuts long text with an ellipsis', () => {
    assert.equal(truncate('abc', 3), 'abc')
    assert.equal(truncate('abcdef', 4), 'abc…')
    assert.equal(truncate('abcdef', 4).length, 4)
  })
})

describe('redact: JSON and quoted keys', () => {
  it('redacts JSON-quoted keys and keeps the JSON valid', () => {
    assert.equal(redact('{"password":"hunter2"}'), '{"password":"[redacted]"}')
    assert.equal(redact('{"api_key": "abc123", "name": "x"}'), '{"api_key": "[redacted]", "name": "x"}')
    assert.equal(redact('"token":"t0k"'), '"token":"[redacted]"')
    assert.equal(redact('"secret": "a b c"'), '"secret": "[redacted]"')
    assert.equal(redact(`{'client_secret': 'xyz'}`), `{'client_secret': '[redacted]'}`)
    assert.equal(redact('{"accessToken":"abc","refresh_token":"def"}'), '{"accessToken":"[redacted]","refresh_token":"[redacted]"}')
    assert.equal(redact('{"pw":"x\\"y"}'), '{"pw":"x\\"y"}', 'non-sensitive keys untouched')
    assert.equal(redact('{"password":"a\\"b"}'), '{"password":"[redacted]"}', 'escaped quotes stay inside the value')
    JSON.parse(redact(JSON.stringify({ password: 'p"w', nested: { apiKey: 'k' } })))
  })

  it('leaves non-sensitive JSON keys alone', () => {
    const text = '{"keyboard":"qwerty","token_count":"12345678","max_tokens":"4096","name":"Ada"}'
    assert.equal(redact(text), text)
  })
})

describe('redact: env-style names', () => {
  it('redacts names containing SECRET/TOKEN/KEY/PASSWORD/PASSWD/CREDENTIAL', () => {
    assert.equal(redact('AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG'), 'AWS_SECRET_ACCESS_KEY=[redacted]')
    assert.equal(redact('GITHUB_TOKEN=abcdef123456'), 'GITHUB_TOKEN=[redacted]')
    assert.equal(redact('export OPENAI_API_KEY="abc def"'), 'export OPENAI_API_KEY=[redacted]')
    assert.equal(redact('DB_PASSWD=topsecret'), 'DB_PASSWD=[redacted]')
    assert.equal(redact('GOOGLE_CREDENTIALS=/path/to/creds.json'), 'GOOGLE_CREDENTIALS=[redacted]')
    assert.equal(redact('STRIPE_KEY=rk_live_123456'), 'STRIPE_KEY=[redacted]')
    assert.equal(redact('A=1\nNPM_TOKEN=abcdef123\nB=2'), 'A=1\nNPM_TOKEN=[redacted]\nB=2')
  })

  it('redacts query-string tokens without eating the next parameter', () => {
    assert.equal(redact('https://x.dev/cb?token=abcdef123&page=2'), 'https://x.dev/cb?token=[redacted]&page=2')
  })
})

describe('redact: URL credentials', () => {
  it('keeps the user and hides the password', () => {
    assert.equal(redact('https://user:pass@host.example/path'), 'https://user:[redacted]@host.example/path')
    assert.equal(redact('DATABASE_URL=postgres://admin:s3cr3t@db:5432/app'), 'DATABASE_URL=postgres://admin:[redacted]@db:5432/app')
    assert.equal(redact('git clone https://oauth2:abc@gitlab.example/x.git'), 'git clone https://oauth2:[redacted]@gitlab.example/x.git')
  })

  it('leaves URLs without credentials alone', () => {
    for (const url of ['https://host.example:8080/a', 'https://user@host.example/a', 'http://127.0.0.1:47900/?x=1']) assert.equal(redact(url), url)
  })
})

describe('redact: CLI flags', () => {
  it('redacts space-separated and = flag values', () => {
    assert.equal(redact('mysql --password x --user root'), 'mysql --password [redacted] --user root')
    assert.equal(redact('cli --token abcdef'), 'cli --token [redacted]')
    assert.equal(redact('cli --api-key k1 --verbose'), 'cli --api-key [redacted] --verbose')
    assert.equal(redact('cli --password=hunter2'), 'cli --password=[redacted]')
    assert.equal(redact('cli --secret "a b c" next'), 'cli --secret [redacted] next')
  })

  it('does not treat the next flag as a value', () => {
    assert.equal(redact('cli --token --verbose'), 'cli --token --verbose')
    assert.equal(redact('cli --keyboard us --model opus'), 'cli --keyboard us --model opus')
  })
})

describe('redact: quoted values with spaces', () => {
  it('redacts the whole quoted value', () => {
    assert.equal(redact('secret: "a b c"'), 'secret: [redacted]')
    assert.equal(redact("password = 'correct horse battery'"), 'password = [redacted]')
  })
})

describe('redact: prose is not over-redacted', () => {
  it('keeps ordinary sentences', () => {
    for (const text of [
      'the token count is high',
      'press any key on the keyboard',
      'max_tokens=4096',
      'token_count: 123456789',
      'keyboard: logitech',
      'Use the password field below.',
      'Notes on secrets: rotate weekly',
      'PWD=/home/user/project',
      'run --model opus --worktree new-child'
    ]) assert.equal(redact(text), text)
  })
})

describe('redact: tokens and logins of other tools', () => {
  it('redacts GitLab, npm, Hugging Face and temporary AWS keys', () => {
    assert.equal(redact('glpat-' + 'a1'.repeat(10)), '[redacted-token]')
    assert.equal(redact('npm_' + 'a1'.repeat(18)), '[redacted-token]')
    assert.equal(redact('hf_' + 'a1'.repeat(17)), '[redacted-token]')
    assert.equal(redact('ASIA' + 'AB12'.repeat(4)), '[redacted-aws-key]')
  })

  it('redacts AWS secrets printed as a table', () => {
    assert.equal(redact('aws_secret_access_key     wJalrXUtnFEMI/K7MDENG'), 'aws_secret_access_key     [redacted]')
    assert.equal(redact('|  SecretAccessKey |  wJalrXUtnFEMI/K7MDENG  |'), '|  SecretAccessKey |  [redacted]  |')
  })

  it('redacts passwords in connection strings', () => {
    assert.doesNotMatch(redact('Server=db;Uid=sa;Pwd=hunter22;'), /hunter22/)
    assert.doesNotMatch(redact('DRIVER={SQL Server};UID=sa;PWD=hunter22'), /hunter22/)
    assert.doesNotMatch(redact('AccountName=a;AccountKey=aHVudGVyMjI=;'), /aHVudGVy/)
    assert.equal(redact('DB_PWD=hunter22'), 'DB_PWD=[redacted]')
    assert.equal(redact('{"pwd":"hunter22"}'), '{"pwd":"[redacted]"}')
  })

  it('keeps PWD when it is the working directory', () => {
    for (const text of ['PWD=/home/user/project', 'PWD=C:\\work\\project', 'OLDPWD=/home/user', '{"pwd":"/home/user"}', 'PWD=~/project', 'pwd=$(pwd)/dist']) assert.equal(redact(text), text)
  })

  it('redacts Basic logins and cookies', () => {
    assert.equal(redact('Authorization: Basic YWRtaW46aHVudGVyMjI='), 'Authorization: Basic [redacted]')
    assert.equal(redact('Cookie: session=abc123; theme=dark'), 'Cookie: [redacted]')
    assert.equal(redact('set-cookie: id="a b"; HttpOnly'), 'set-cookie: [redacted]')
    assert.equal(redact("curl -H 'Cookie: session=abc123' https://x.dev"), "curl -H 'Cookie: [redacted]' https://x.dev")
    assert.equal(redact('{"cookie":"session=abc123"}'), '{"cookie":"[redacted]"}')
  })

  it('redacts passwords given to curl, mysql and net use', () => {
    assert.equal(redact('curl -u admin:hunter22 https://x.dev'), 'curl -u [redacted] https://x.dev')
    assert.equal(redact('curl -sSu "admin:hunter 22" https://x.dev'), 'curl -sSu [redacted] https://x.dev')
    assert.equal(redact("curl https://x.dev --user='admin:hunter22'"), 'curl https://x.dev --user=[redacted]')
    assert.equal(redact('curl https://x.dev \\\n  -u admin:hunter22'), 'curl https://x.dev \\\n  -u [redacted]')
    assert.equal(redact('mysql -uroot -phunter22 shop'), 'mysql -uroot -p[redacted] shop')
    assert.equal(redact("mysqldump -p'hunter 22' shop"), 'mysqldump -p[redacted] shop')
    assert.equal(redact('net use \\\\srv\\c$ /user:SYN\\adm hunter22 /persistent:no'), 'net use \\\\srv\\c$ /user:SYN\\adm [redacted] /persistent:no')
    assert.equal(redact('net use Z: \\\\srv\\c$ hunter22 /user:adm'), 'net use Z: \\\\srv\\c$ [redacted] /user:adm')
  })

  it('keeps a tool call valid JSON', () => {
    for (const command of ['curl -u "admin:hunter22" https://x.dev', 'curl -u admin:hunter22', 'mysql -phunter22', 'net use \\\\srv\\c$ /user:adm hunter22', 'net use \\\\srv\\c$ /user:adm', "curl -H 'Authorization: Basic aHVudGVyMjI='", 'curl -b x -H "Cookie: a=hunter22"']) {
      for (const text of [redactJson({ command, description: 'Map the drive' }), redact(JSON.stringify({ command, description: 'Map the drive' }))]) {
        assert.doesNotMatch(text, /hunter22|aHVudGVy/, command)
        assert.equal((JSON.parse(text) as { description: string }).description, 'Map the drive', command)
      }
    }
    assert.deepEqual(JSON.parse(redactJson({ command: 'sqlcmd "Uid=sa;Pwd=hunter22"' })), { command: 'sqlcmd "Uid=sa;Pwd=[redacted]"' })
  })

  it('keeps commands and sentences without a secret', () => {
    for (const text of [
      'curl -o out.txt https://x.dev:8080/a',
      'curl docs: -u takes a user name',
      'docker run -u 1000:1000 -p 8080:80 nginx',
      'docker run --name mysql -p3306:3306 mysql:8',
      'mysql -u root -p shop',
      'mysql -h db -P3306',
      'net use \\\\srv\\share',
      'net use Z: \\\\srv\\share /user:adm',
      'net use Z: /delete',
      'Basic authentication is off',
      'Cookie: the banner is hidden',
      'npm_config_registry and npm_lifecycle_event are set',
      'accounts and keys'
    ]) assert.equal(redact(text), text)
  })
})

describe('isSensitiveKey', () => {
  it('classifies key names', () => {
    for (const key of ['password', 'PASSWORD', 'passwd', 'secret', 'client_secret', 'token', 'GITHUB_TOKEN', 'accessToken', 'api_key', 'api-key', 'apiKey', 'apikey', 'AWS_SECRET_ACCESS_KEY', 'MY_KEY', 'privateKey', 'credentials', 'authorization', 'DB_PASS']) {
      assert.equal(isSensitiveKey(key), true, key)
    }
    for (const key of ['keyboard', 'key', 'monkey', 'token_count', 'max_tokens', 'tokens', 'secretary', 'PWD', 'pass', 'name', 'sort_key']) {
      assert.equal(isSensitiveKey(key), false, key)
    }
  })
})

describe('redactAndTruncate', () => {
  it('redacts before cutting, so no partial key survives', () => {
    const key = 'sk-ant-api03-' + 'a'.repeat(40)
    const out = redactAndTruncate(`key ${key} trailing text`, 12)
    assert.ok(!out.includes('sk-ant'), out)
    assert.ok(!out.includes('aaaa'), out)
    assert.ok(out.length <= 12)
    // Truncating first would have cut the key below the pattern's minimum length and leaked it.
    assert.ok(redact(truncate(`key ${key}`, 20)).includes('sk-ant'), 'sanity: the naive order leaks')
  })

  it('keeps short text as is after redaction', () => {
    assert.equal(redactAndTruncate('password=hunter22', 100), 'password=[redacted]')
  })
})

describe('redactLines', () => {
  it('catches private key blocks split across lines', () => {
    const lines = ['before', '-----BEGIN OPENSSH PRIVATE KEY-----', 'b3BlbnNzaC1rZXk', '-----END OPENSSH PRIVATE KEY-----', 'after']
    const out = redactLines(lines)
    assert.ok(!out.join('\n').includes('b3BlbnNzaC1rZXk'))
    assert.deepEqual(out, ['before', '[redacted-private-key]', 'after'])
  })

  const END = '-----END OPENSSH PRIVATE KEY-----'
  const BEGIN = '-----BEGIN OPENSSH PRIVATE KEY-----'

  it('hides a private key whose first or last lines are not on the page', () => {
    assert.deepEqual(redactLines(['b3BlbnNzaC1rZXk', 'AAAAB3Nz+/a=', END, '$ ls']), ['[redacted-private-key]', '$ ls'])
    assert.deepEqual(redactLines(['│ b3BlbnNzaC1rZXk │', '│ AAAAB3Nz │', `│ ${END} │`]), ['[redacted-private-key]'])
    assert.deepEqual(redactLines([' 12  b3BlbnNzaC1rZXk', ` 13  ${END}`]), ['[redacted-private-key]'], 'with line numbers')
    assert.deepEqual(redactLines(['$ cat key', BEGIN, 'b3BlbnNzaC1rZXk', 'AAAAB3Nz']), ['$ cat key', '[redacted-private-key]'])
    assert.deepEqual(redactLines(['AAAAB3Nz', END, 'then', BEGIN, 'b3BlbnNzaC1rZXk', END, 'ok']), ['[redacted-private-key]', 'then', '[redacted-private-key]', 'ok'])
  })

  it('keeps the output around a key that is cut off', () => {
    assert.deepEqual(redactLines(['npm test passed', 'cat id_rsa now', 'b3BlbnNzaC1rZXk', END]), ['npm test passed', 'cat id_rsa now', '[redacted-private-key]'])
    assert.deepEqual(redactLines([BEGIN, 'b3BlbnNzaC1rZXk', '$ npm test', 'passed']), ['[redacted-private-key]', '$ npm test', 'passed'])
  })

  it('does not read a value from the next line', () => {
    assert.deepEqual(redactLines(['Enter password:', 'Connected to db']), ['Enter password:', 'Connected to db'])
  })

  it('hides a secret in JSON whose quotes are escaped, however deep', () => {
    let text = JSON.stringify({ user: 'ann', password: 'hunt"er22', token_count: '12' })
    for (let depth = 1; depth <= 3; depth++) {
      text = JSON.stringify(text)
      const out = redact(text)
      assert.doesNotMatch(out, /hunt|er22/)
      let value: unknown = out
      for (let i = 0; i <= depth; i++) value = JSON.parse(value as string)
      assert.deepEqual(value, { user: 'ann', password: '[redacted]', token_count: '12' })
    }
  })

  it('redacts per-line secrets and keeps line structure', () => {
    assert.deepEqual(redactLines(['ok', 'GITHUB_TOKEN=abcdef123', '']), ['ok', 'GITHUB_TOKEN=[redacted]', ''])
    assert.deepEqual(redactLines([]), [])
  })
})

describe('redact: a non-secret value never hides a following secret', () => {
  it('finds tokens after other assignments', () => {
    assert.equal(redact('a=b,token=abcdef123'), 'a=b,token=[redacted]')
    assert.equal(redact('name: x password: hunter22'), 'name: x password: [redacted]')
    assert.equal(redact('{"user":"ada","password":"pw"}'), '{"user":"ada","password":"[redacted]"}')
    assert.equal(redact('cli --user ada --token abc'), 'cli --user ada --token [redacted]')
  })
})
