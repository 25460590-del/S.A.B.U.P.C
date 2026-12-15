import { obtenerEstadoColaOffline } from './colaOffline.ts'

export const CLAVES_CACHE_SABUPC_EXACTAS: ReadonlyArray<string> = [
  'sabupc_rebace_version_v1',
]
export const PREFIJO_CACHE_SABUPC = 'sabupc_'

export interface OpcionesRecuperacionCache {
  forzarConPendientes?: boolean
}

export type ResultadoRecuperacionCache =
  | { estado: 'en_curso' }
  | { estado: 'bloqueado_pendientes'; cantidad: number }
  | { estado: 'completado'; errores: string[] }

export interface RegistroSwMinimo {
  unregister: () => Promise<boolean>
}

export interface StorageMinimo {
  length: number
  key: (index: number) => string | null
  removeItem: (key: string) => void
}

export interface CacheStorageMinimo {
  keys: () => Promise<string[]>
  delete: (cacheName: string) => Promise<boolean>
}

export interface DependenciasRecuperacionCache {
  obtenerCantidadPendientes?: () => number
  obtenerServiceWorkers?: () => Promise<ReadonlyArray<RegistroSwMinimo>> | null
  cacheStorage?: CacheStorageMinimo | null
  localStorage?: StorageMinimo | null
  terminarFirestore?: () => Promise<void>
  limpiarPersistenciaFirestore?: () => Promise<void>
  recargarPagina?: (url: string) => void
}

let limpiezaEnCurso = false

function esClaveCacheSabupc(clave: string): boolean {
  return (
    CLAVES_CACHE_SABUPC_EXACTAS.includes(clave) ||
    clave.startsWith(PREFIJO_CACHE_SABUPC)
  )
}

function crearDependenciasPorDefecto(): Required<DependenciasRecuperacionCache> {
  let dbCache: Awaited<typeof import('./firebase.ts')>['db'] | null = null

  async function obtenerDbLocal() {
    if (!dbCache) {
      const mod = await import('./firebase.ts')
      dbCache = mod.db
    }
    return dbCache
  }

  return {
    obtenerCantidadPendientes: () => obtenerEstadoColaOffline().pendientes.length,
    obtenerServiceWorkers: () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        return null
      }
      return navigator.serviceWorker.getRegistrations()
    },
    cacheStorage:
      typeof window !== 'undefined' && 'caches' in window ? window.caches : null,
    localStorage:
      typeof window !== 'undefined' && 'localStorage' in window
        ? window.localStorage
        : null,
    terminarFirestore: async () => {
      const [{ terminate }, db] = await Promise.all([
        import('firebase/firestore'),
        obtenerDbLocal(),
      ])
      await terminate(db)
    },
    limpiarPersistenciaFirestore: async () => {
      const [{ clearIndexedDbPersistence }, db] = await Promise.all([
        import('firebase/firestore'),
        obtenerDbLocal(),
      ])
      await clearIndexedDbPersistence(db)
    },
    recargarPagina: (url: string) => {
      if (typeof window !== 'undefined' && window.location) {
        window.location.replace(url)
      }
    },
  }
}

/**
 * Limpia el caché local de S.A.B.U.P.C. y recarga la aplicación de forma segura
 * con 4 guardias obligatorias (RFC-03B-P2):
 * 1. Anti-reentrada (mutex).
 * 2. Protección de escrituras pendientes offline salvo confirmación explícita.
 * 3. Limpieza tolerante a fallos + recarga dura obligatoria tras `terminate(db)`.
 * 4. Compatibilidad segura ante ausencia de SW / CacheStorage / localStorage / window.
 */
export async function limpiarCacheYRecargar(
  opciones: OpcionesRecuperacionCache = {},
  depsPersonalizadas: DependenciasRecuperacionCache = {},
): Promise<ResultadoRecuperacionCache> {
  // Guardia 1: anti-reentrada (mutex)
  if (limpiezaEnCurso) {
    return { estado: 'en_curso' }
  }

  const porDefecto = crearDependenciasPorDefecto()
  const obtenerCantidadPendientes =
    depsPersonalizadas.obtenerCantidadPendientes ?? porDefecto.obtenerCantidadPendientes

  // Guardia 2: protección de escrituras pendientes offline antes de tocar nada
  let cantidadPendientes = 0
  try {
    cantidadPendientes = obtenerCantidadPendientes()
  } catch {
    cantidadPendientes = 0
  }

  if (cantidadPendientes > 0 && !opciones.forzarConPendientes) {
    return {
      estado: 'bloqueado_pendientes',
      cantidad: cantidadPendientes,
    }
  }

  limpiezaEnCurso = true
  const errores: string[] = []
  let dbTerminada = false

  const obtenerServiceWorkers =
    depsPersonalizadas.obtenerServiceWorkers !== undefined
      ? depsPersonalizadas.obtenerServiceWorkers
      : porDefecto.obtenerServiceWorkers
  const cacheStorage =
    depsPersonalizadas.cacheStorage !== undefined
      ? depsPersonalizadas.cacheStorage
      : porDefecto.cacheStorage
  const storage =
    depsPersonalizadas.localStorage !== undefined
      ? depsPersonalizadas.localStorage
      : porDefecto.localStorage
  const terminarFirestore =
    depsPersonalizadas.terminarFirestore ?? porDefecto.terminarFirestore
  const limpiarPersistenciaFirestore =
    depsPersonalizadas.limpiarPersistenciaFirestore ??
    porDefecto.limpiarPersistenciaFirestore
  const recargarPagina =
    depsPersonalizadas.recargarPagina ?? porDefecto.recargarPagina

  try {
    // 1. Desregistrar Service Workers (Guardia 4: seguro si no existe)
    try {
      const registros = await obtenerServiceWorkers()
      if (registros && registros.length > 0) {
        const resultados = await Promise.allSettled(
          registros.map((reg) => reg.unregister()),
        )
        for (const r of resultados) {
          if (r.status === 'rejected') {
            errores.push('serviceWorker.unregister')
          }
        }
      }
    } catch {
      errores.push('serviceWorker')
    }

    // 2. Eliminar cachés de CacheStorage (Guardia 4: seguro si no existe)
    if (cacheStorage) {
      try {
        const llaves = await cacheStorage.keys()
        const resultados = await Promise.allSettled(
          llaves.map((llave) => cacheStorage.delete(llave)),
        )
        for (const r of resultados) {
          if (r.status === 'rejected') {
            errores.push('caches.delete')
          }
        }
      } catch {
        errores.push('caches')
      }
    }

    // 3. Limpiar selectivamente claves de caché local de S.A.B.U.P.C.
    // Preserva 'sabupc-tema' y cualquier clave ajena.
    if (storage) {
      try {
        const clavesAEliminar: string[] = []
        for (let i = 0; i < storage.length; i++) {
          const clave = storage.key(i)
          if (clave && esClaveCacheSabupc(clave)) {
            clavesAEliminar.push(clave)
          }
        }
        for (const clave of clavesAEliminar) {
          try {
            storage.removeItem(clave)
          } catch {
            errores.push(`localStorage:${clave}`)
          }
        }
      } catch {
        errores.push('localStorage')
      }
    }

    // 4. Terminar instancia de Firestore y limpiar IndexedDB (pasos independientes)
    try {
      dbTerminada = true
      await terminarFirestore()
    } catch {
      errores.push('firestore.terminate')
    }

    try {
      await limpiarPersistenciaFirestore()
    } catch {
      errores.push('firestore.clearIndexedDbPersistence')
    }

    return { estado: 'completado', errores }
  } finally {
    // Guardia 3: si se ejecutó la limpieza (y siempre que se invocó terminate(db)),
    // forzar recarga dura para no dejar una instancia db terminada viva en la SPA.
    if (dbTerminada || limpiezaEnCurso) {
      try {
        recargarPagina(`/?reparado=${Date.now()}`)
      } catch {
        // En entornos sin window.location no propagar fallo
      }
    }
    limpiezaEnCurso = false
  }
}
