import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  limpiarCacheYRecargar,
  type StorageMinimo,
} from '../src/lib/recuperacionCache.ts'

function crearStorageMemoria(inicial: Record<string, string> = {}): {
  storage: StorageMinimo
  datos: Map<string, string>
} {
  const datos = new Map<string, string>(Object.entries(inicial))
  const storage: StorageMinimo = {
    get length() {
      return datos.size
    },
    key(index: number) {
      return Array.from(datos.keys())[index] ?? null
    },
    removeItem(key: string) {
      datos.delete(key)
    },
  }
  return { storage, datos }
}

describe('limpiarCacheYRecargar (4 guardias RFC-03B-P2)', () => {
  test('Guardia 1 (anti-reentrada): segunda invocación simultánea retorna en_curso sin duplicar limpieza ni recarga', async () => {
    let resolverSw!: () => void
    const promesaSw = new Promise<void>((resolve) => {
      resolverSw = resolve
    })

    let vecesSw = 0
    let vecesRecarga = 0

    const p1 = limpiarCacheYRecargar(
      {},
      {
        obtenerCantidadPendientes: () => 0,
        obtenerServiceWorkers: async () => {
          vecesSw++
          await promesaSw
          return [{ unregister: async () => true }]
        },
        cacheStorage: null,
        localStorage: null,
        terminarFirestore: async () => undefined,
        limpiarPersistenciaFirestore: async () => undefined,
        recargarPagina: () => {
          vecesRecarga++
        },
      },
    )

    const r2 = await limpiarCacheYRecargar(
      {},
      {
        obtenerCantidadPendientes: () => 0,
        obtenerServiceWorkers: async () => {
          vecesSw++
          return []
        },
        recargarPagina: () => {
          vecesRecarga++
        },
      },
    )

    assert.deepEqual(r2, { estado: 'en_curso' })

    resolverSw()
    const r1 = await p1
    assert.equal(r1.estado, 'completado')
    assert.equal(vecesSw, 1)
    assert.equal(vecesRecarga, 1)
  })

  test('Guardia 2 (escrituras pendientes): bloquea sin tocar SW/caches/Firestore salvo forzarConPendientes: true', async () => {
    let swTocado = false
    let cacheTocado = false
    let dbTerminada = false
    let recargado = false

    const deps = {
      obtenerCantidadPendientes: () => 3,
      obtenerServiceWorkers: async () => {
        swTocado = true
        return [{ unregister: async () => true }]
      },
      cacheStorage: {
        keys: async () => {
          cacheTocado = true
          return ['workbox-precache-v2']
        },
        delete: async () => true,
      },
      localStorage: null,
      terminarFirestore: async () => {
        dbTerminada = true
      },
      limpiarPersistenciaFirestore: async () => undefined,
      recargarPagina: () => {
        recargado = true
      },
    }

    const bloqueado = await limpiarCacheYRecargar({ forzarConPendientes: false }, deps)
    assert.deepEqual(bloqueado, { estado: 'bloqueado_pendientes', cantidad: 3 })
    assert.equal(swTocado, false)
    assert.equal(cacheTocado, false)
    assert.equal(dbTerminada, false)
    assert.equal(recargado, false)

    const forzado = await limpiarCacheYRecargar({ forzarConPendientes: true }, deps)
    assert.equal(forzado.estado, 'completado')
    assert.equal(swTocado, true)
    assert.equal(cacheTocado, true)
    assert.equal(dbTerminada, true)
    assert.equal(recargado, true)
  })

  test('Guardia 3 (tolerancia a fallos + limpieza selectiva + recarga obligatoria tras terminate)', async () => {
    const { storage, datos } = crearStorageMemoria({
      sabupc_rebace_version_v1: '1700000000',
      sabupc_cache_extra: 'temporal',
      'sabupc-tema': 'oscuro',
      otra_app_token: 'conservar',
    })

    let urlRecarga: string | null = null
    let terminateLlamado = false

    const resultado = await limpiarCacheYRecargar(
      {},
      {
        obtenerCantidadPendientes: () => 0,
        obtenerServiceWorkers: async () => [{ unregister: async () => true }],
        cacheStorage: {
          keys: async () => ['cache-roto'],
          delete: async () => {
            throw new Error('fallo simulado caches.delete')
          },
        },
        localStorage: storage,
        terminarFirestore: async () => {
          terminateLlamado = true
        },
        limpiarPersistenciaFirestore: async () => {
          throw new Error('failed-precondition simulada')
        },
        recargarPagina: (url) => {
          urlRecarga = url
        },
      },
    )

    assert.equal(resultado.estado, 'completado')
    if (resultado.estado === 'completado') {
      assert.ok(resultado.errores.includes('caches.delete'))
      assert.ok(resultado.errores.includes('firestore.clearIndexedDbPersistence'))
    }
    assert.equal(datos.has('sabupc_rebace_version_v1'), false)
    assert.equal(datos.has('sabupc_cache_extra'), false)
    assert.equal(datos.get('sabupc-tema'), 'oscuro')
    assert.equal(datos.get('otra_app_token'), 'conservar')
    assert.equal(terminateLlamado, true)
    assert.ok(urlRecarga !== null && String(urlRecarga).startsWith('/?reparado='))
  })

  test('Guardia 4 (entorno mínimo sin SW ni CacheStorage): completa limpiamente sin lanzar excepciones', async () => {
    let recargado = false

    const resultado = await limpiarCacheYRecargar(
      {},
      {
        obtenerCantidadPendientes: () => 0,
        obtenerServiceWorkers: () => null,
        cacheStorage: null,
        localStorage: null,
        terminarFirestore: async () => undefined,
        limpiarPersistenciaFirestore: async () => undefined,
        recargarPagina: () => {
          recargado = true
        },
      },
    )

    assert.deepEqual(resultado, { estado: 'completado', errores: [] })
    assert.equal(recargado, true)
  })
})
