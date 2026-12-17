import { writeFileSync } from 'node:fs'
import { inlinePlayer } from './inline-player.mjs'
writeFileSync('Luma-Offline.html', inlinePlayer(true))
