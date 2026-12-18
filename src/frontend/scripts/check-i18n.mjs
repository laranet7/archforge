import {es,en} from '../src/locales/dict.ts'
import assert from 'node:assert/strict'
assert.deepEqual(Object.keys(es).sort(),Object.keys(en).sort())
console.log('ES/EN parity OK:',Object.keys(es).length)
