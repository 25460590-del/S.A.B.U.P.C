import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  calcularIdsOperativosFaltantes,
  fusionarOperativosExtra,
} from '../src/lib/operativosFaltantes.ts'

interface OperativoMinimo {
  id: string
  nombre: string
}

describe('operativosFaltantes (caché de negativos en HistorialDualPage)', () => {
  test('un operativo_id resuelto como null no se re-solicita en renders posteriores', () => {
    const asistencias = [
      { operativo_id: 'op-cargado' },
      { operativo_id: 'op-inexistente' },
      { operativo_id: 'op-existente' },
      { operativo_id: 'op-inexistente' },
    ]
    const cargados = ['op-cargado']
    const idsConsultados = new Set<string>()
    let extra: Record<string, OperativoMinimo | null> = {}

    // Primer render: detecta ambos faltantes ordenados y sin duplicados
    const faltantesInicial = calcularIdsOperativosFaltantes(
      asistencias,
      cargados,
      extra,
      idsConsultados,
    )
    assert.deepEqual(faltantesInicial, ['op-existente', 'op-inexistente'])

    // Simula resolución: uno existe y el otro devuelve null (inexistente o sin permiso)
    const pares: ReadonlyArray<readonly [string, OperativoMinimo | null]> = [
      ['op-existente', { id: 'op-existente', nombre: 'Operativo Demo' }],
      ['op-inexistente', null],
    ]
    for (const [id] of pares) idsConsultados.add(id)
    extra = fusionarOperativosExtra(extra, pares)

    assert.equal(extra['op-inexistente'], null)
    assert.equal(extra['op-existente']?.id, 'op-existente')

    // Render posterior: aunque no pasemos idsConsultados, extra[id] === null evita re-solicitarlo
    const faltantesDespues = calcularIdsOperativosFaltantes(asistencias, cargados, extra)
    assert.deepEqual(faltantesDespues, [])

    // Render posterior con nueva asistencia: solo pide el nuevo ID, jamás op-inexistente
    const asistenciasNuevas = [...asistencias, { operativo_id: 'op-nuevo' }]
    const faltantesConNuevo = calcularIdsOperativosFaltantes(
      asistenciasNuevas,
      cargados,
      extra,
      idsConsultados,
    )
    assert.deepEqual(faltantesConNuevo, ['op-nuevo'])
  })

  test('fusionarOperativosExtra devuelve prev tal cual cuando no hay entradas nuevas que agregar', () => {
    const prev: Record<string, OperativoMinimo | null> = {
      'op-1': { id: 'op-1', nombre: 'Uno' },
      'op-fallido': null,
    }

    const sinCambiosVacio = fusionarOperativosExtra(prev, [])
    assert.equal(sinCambiosVacio, prev)

    const sinCambiosRepetidos = fusionarOperativosExtra(prev, [
      ['op-fallido', null],
      ['op-1', prev['op-1']],
    ])
    assert.equal(sinCambiosRepetidos, prev)

    const conNuevo = fusionarOperativosExtra(prev, [['op-2', null]])
    assert.notEqual(conNuevo, prev)
    assert.equal(conNuevo['op-2'], null)
  })
})
