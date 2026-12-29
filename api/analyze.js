import process from 'node:process'
import { createAnalyzer } from '../server/analyze.js'

export default { fetch: createAnalyzer(process.env) }
