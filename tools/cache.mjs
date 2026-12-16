import { sep } from 'node:path'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile() && x.name !== 'sw.js')
  .map((x) => x.parentPath.slice(4).split(sep).join('/') + '/' + x.name)
const hash = createHash('sha256')
for (const url of files) hash.update(url).update(readFileSync('dist' + url))
const body = readFileSync('tools/sw.js', 'utf8')
writeFileSync(
  'dist/sw.js',
  'const version="luma-shell-' +
    hash.update(body).digest('hex').slice(0, 14) +
    '", files=' +
    JSON.stringify(files) +
    ';\n' +
    body,
)
