import { randomBytes } from 'node:crypto'
process.env.HOST = '127.0.0.1'
process.env.LUMA_ADMIN_KEY = randomBytes(32).toString('hex')
console.log('Open http://127.0.0.1:' + (process.env.PORT || 3000) + '/admin/')
console.log(
  'Temporary local admin key (valid until exit)\n' + process.env.LUMA_ADMIN_KEY,
)
await import('./server.mjs')
