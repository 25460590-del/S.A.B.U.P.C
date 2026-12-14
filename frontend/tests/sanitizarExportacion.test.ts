import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  sanitizarCeldaFormula,
  sanitizarFilaExportacion,
} from '../src/lib/sanitizarExportacion.ts'

describe('sanitizarExportacion (anti Formula Injection)', () => {
  test('neutraliza prefijos peligrosos =, +, -, @ e intentos con tabulador o espacios', () => {
    assert.equal(sanitizarCeldaFormula('=HYPERLINK("https://evil.test","Ver")'), `'=HYPERLINK("https://evil.test","Ver")`)
    assert.equal(sanitizarCeldaFormula('+cmd| /C calc!A0'), `'+cmd| /C calc!A0`)
    assert.equal(sanitizarCeldaFormula('-2+3'), `'-2+3`)
    assert.equal(sanitizarCeldaFormula('@SUM(1+1)*cmd| /C calc!A0'), `'@SUM(1+1)*cmd| /C calc!A0`)
    assert.equal(sanitizarCeldaFormula('\t=1+1'), `'\t=1+1`)
    assert.equal(sanitizarCeldaFormula('  =1+1'), `'  =1+1`)
    assert.equal(sanitizarCeldaFormula('\n-cmd'), `'\n-cmd`)
  })

  test('preserva texto normal, teléfonos sin + y valores null/undefined/number/boolean', () => {
    assert.equal(sanitizarCeldaFormula('Guardia CECOM Colima'), 'Guardia CECOM Colima')
    assert.equal(sanitizarCeldaFormula('3121234567'), '3121234567')
    assert.equal(sanitizarCeldaFormula(''), '')
    assert.equal(sanitizarCeldaFormula(null), '')
    assert.equal(sanitizarCeldaFormula(undefined), '')
    assert.equal(sanitizarCeldaFormula(-42.5), '-42.5')
    assert.equal(sanitizarCeldaFormula(12), '12')
    assert.equal(sanitizarCeldaFormula(true), 'true')
  })

  test('sanitizarFilaExportacion neutraliza strings peligrosos y preserva numbers/booleans intactos', () => {
    const fila = {
      Brigadista: '=IMPORTXML("http://evil.test","//a")',
      Cuenta: '20201234',
      Observaciones: '  +1+1',
      'Horas Totales': 8.5,
      Saldo: -3,
      Activo: true,
    }
    const limpia = sanitizarFilaExportacion(fila)

    assert.equal(limpia.Brigadista, `'=IMPORTXML("http://evil.test","//a")`)
    assert.equal(limpia.Cuenta, '20201234')
    assert.equal(limpia.Observaciones, `'  +1+1`)
    assert.strictEqual(limpia['Horas Totales'], 8.5)
    assert.strictEqual(limpia.Saldo, -3)
    assert.strictEqual(limpia.Activo, true)
  })
})
