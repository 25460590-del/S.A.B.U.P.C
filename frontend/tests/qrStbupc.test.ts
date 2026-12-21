import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { detectarQrStbupc } from '../src/lib/qrStbupc.ts'

describe('detectarQrStbupc', () => {
  test('detecta URL universal con m=sal, m=con y m=ver', () => {
    const sal = detectarQrStbupc('https://stbupc-colima.web.app/q/act/actCaja1?v=3&m=sal')
    assert.deepEqual(sal, {
      tipo: 'stbupc_activo',
      activoId: 'actCaja1',
      modo: 'sal',
      etiquetaModo: 'Caja TESLA · Lateral (Salida a operativo)',
      urlDestino: 'https://stbupc-colima.web.app/q/act/actCaja1?v=3&m=sal',
    })

    const con = detectarQrStbupc('https://stbupc-colima.web.app/q/act/actCaja1?v=3&m=con')
    assert.deepEqual(con, {
      tipo: 'stbupc_activo',
      activoId: 'actCaja1',
      modo: 'con',
      etiquetaModo: 'Caja TESLA · Tapa (Ver contenido)',
      urlDestino: 'https://stbupc-colima.web.app/q/act/actCaja1?v=3&m=con',
    })

    const ver = detectarQrStbupc('https://stbupc-colima.web.app/q/act/actRad1?m=ver')
    assert.deepEqual(ver, {
      tipo: 'stbupc_activo',
      activoId: 'actRad1',
      modo: 'ver',
      etiquetaModo: 'Equipo TESLA · Ficha de inventario',
      urlDestino: 'https://stbupc-colima.web.app/q/act/actRad1?m=ver',
    })
  })

  test('normaliza host preview de Firebase Hosting hacia el origen canónico', () => {
    const preview = detectarQrStbupc(
      'https://stbupc-colima--f7v2.web.app/q/act/act_99-A?v=1&m=sal',
    )
    assert.deepEqual(preview, {
      tipo: 'stbupc_activo',
      activoId: 'act_99-A',
      modo: 'sal',
      etiquetaModo: 'Caja TESLA · Lateral (Salida a operativo)',
      urlDestino: 'https://stbupc-colima.web.app/q/act/act_99-A?v=1&m=sal',
    })
  })

  test('convierte payload legacy STBUPC:ACT:v1 a URL universal segura', () => {
    const legacy = detectarQrStbupc('STBUPC:ACT:v1:act123:CAJA-OPERATIVA:2')
    assert.deepEqual(legacy, {
      tipo: 'stbupc_activo',
      activoId: 'act123',
      modo: 'ver',
      etiquetaModo: 'Equipo TESLA · Ficha de inventario',
      urlDestino: 'https://stbupc-colima.web.app/q/act/act123?v=2&m=ver',
    })
  })

  test('detecta URL universal de maquinaria /q/maq/:id y normaliza host preview', () => {
    const maq = detectarQrStbupc('https://stbupc-colima.web.app/q/maq/maq_01-A')
    assert.deepEqual(maq, {
      tipo: 'stbupc_maquinaria',
      unidadId: 'maq_01-A',
      etiquetaModo: 'Maquinaria TESLA · Ficha de unidad',
      urlDestino: 'https://stbupc-colima.web.app/q/maq/maq_01-A',
    })

    const maqConBarra = detectarQrStbupc('https://stbupc-colima.web.app/q/maq/unidad99/')
    assert.deepEqual(maqConBarra, {
      tipo: 'stbupc_maquinaria',
      unidadId: 'unidad99',
      etiquetaModo: 'Maquinaria TESLA · Ficha de unidad',
      urlDestino: 'https://stbupc-colima.web.app/q/maq/unidad99',
    })

    const maqPreview = detectarQrStbupc(
      'https://stbupc-colima--maq-v1.web.app/q/maq/gen_02?foo=bar',
    )
    assert.deepEqual(maqPreview, {
      tipo: 'stbupc_maquinaria',
      unidadId: 'gen_02',
      etiquetaModo: 'Maquinaria TESLA · Ficha de unidad',
      urlDestino: 'https://stbupc-colima.web.app/q/maq/gen_02',
    })
  })

  test('rechaza /q/maq/ con ID o prefijo inválido, protocolo inseguro u origen externo', () => {
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app/q/maq/'), null)
    assert.equal(
      detectarQrStbupc(`https://stbupc-colima.web.app/q/maq/${'a'.repeat(129)}`),
      null,
    )
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app/q/maq/maq01/extra'), null)
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app/q/maq/id%20con%20espacio'), null)
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app/q/maquinaria/maq01'), null)
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app/maq/maq01'), null)
    assert.equal(detectarQrStbupc('http://stbupc-colima.web.app/q/maq/maq01'), null)
    assert.equal(detectarQrStbupc('https://sabupc-colima.web.app/q/maq/maq01'), null)
    assert.equal(detectarQrStbupc('https://evil.com/q/maq/maq01'), null)
  })

  test('rechaza credenciales BUPC, URLs de S.A.B.U.P.C., dominios maliciosos y texto aleatorio', () => {
    assert.equal(
      detectarQrStbupc(
        JSON.stringify({ v: 1, tipo: 'credencial_bupc', uid: 'u1', cuenta: '20201234', qr: 'abc' }),
      ),
      null,
    )
    assert.equal(
      detectarQrStbupc(
        JSON.stringify({ tipo: 'credencial_bupc', uid: 'u1', cuenta: '20201234', qr: 'abc' }),
      ),
      null,
    )
    assert.equal(detectarQrStbupc('https://sabupc-colima.web.app/q/act/act123'), null)
    assert.equal(detectarQrStbupc('https://evil.com/q/act/act123'), null)
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app.evil.com/q/act/act123'), null)
    assert.equal(detectarQrStbupc('http://stbupc-colima.web.app/q/act/act123'), null)
    assert.equal(detectarQrStbupc('javascript:alert(1)'), null)
    assert.equal(detectarQrStbupc('data:text/html,<script>alert(1)</script>'), null)
    assert.equal(detectarQrStbupc('https://stbupc-colima.web.app/q/act/act1\n23'), null)
    assert.equal(detectarQrStbupc('texto-cualquiera-sin-formato'), null)
    assert.equal(detectarQrStbupc(''), null)
  })
})
