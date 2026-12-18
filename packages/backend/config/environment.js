import { config } from 'dotenv'

const { error } = config({ path: new URL('../../../.env', import.meta.url), quiet: true })
if (error && error.code !== 'ENOENT') throw error
