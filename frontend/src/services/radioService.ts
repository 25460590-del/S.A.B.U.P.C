import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type FirestoreError,
  type Timestamp,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore'
import * as XLSX from 'xlsx'
import { SEMILLA_REBACE_V2 } from '../constants/rebaceSeed'
import { estaEnLinea } from '../lib/colaOffline'
import { db } from '../lib/firebase'
import { sanitizarFilaExportacion } from '../lib/sanitizarExportacion'
import type {
  CanalRadio,
  ClaveRebace,
  RegistroBitacoraRadio,
  Usuario,
} from '../types'
import { nombreCompleto } from './authService'

const canalesRef = collection(db, 'canales_radio')
const registrosRef = collection(db, 'bitacora_radio_registros')
const clavesRef = collection(db, 'catalogo_claves')
const catalogosRef = collection(db, 'catalogos')
const auditoriaRef = collection(db, 'auditoria_eventos')

const DOC_VERSION_CLAVES = 'claves_version'
const STORAGE_KEY_REBACE_VERSION = 'sabupc_rebace_version_v1'
let cacheClavesSesion: ClaveRebace[] | null = null

// ── Canales y registros de radio (consulta histórica solo lectura) ───────────

export function escucharCanalesOperativo(
  operativoId: string,
  alCambiar: (canales: CanalRadio[]) => void,
  alFallar: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    query(canalesRef, where('operativo_id', '==', operativoId)),
    (snap) => {
      const lista = snap.docs.map((d) => d.data() as CanalRadio)
      lista.sort((a, b) => (a.creado_en?.toMillis() ?? 0) - (b.creado_en?.toMillis() ?? 0))
      alCambiar(lista)
    },
    alFallar,
  )
}

// ── Registros cronológicos históricos ────────────────────────────────────────

export const LIMITE_REGISTROS_RADIO = 80

export function escucharRegistrosCanal(
  canalId: string,
  alCambiar: (registros: RegistroBitacoraRadio[]) => void,
  alFallar: (error: FirestoreError) => void,
  limite = LIMITE_REGISTROS_RADIO,
): Unsubscribe {
  let ultimaFirma = ''
  return onSnapshot(
    query(
      registrosRef,
      where('canal_id', '==', canalId),
      orderBy('creado_en', 'desc'),
      limit(limite),
    ),
    { includeMetadataChanges: true },
    (snap) => {
      const lista = snap.docs.map((d) => {
        const data = d.data() as RegistroBitacoraRadio
        return {
          ...data,
          sync_status: d.metadata.hasPendingWrites ? ('pendiente' as const) : ('sincronizado' as const),
        }
      })
      // Cronológico descendente (más reciente arriba; registros pendientes sin timestamp quedan primero)
      lista.sort((a, b) => (b.creado_en?.toMillis() ?? Date.now()) - (a.creado_en?.toMillis() ?? Date.now()))

      // Evita re-renders redundantes cuando llegan metadatos sin cambios reales de contenido ni estado de sincronización
      const firma = lista
        .map(
          (r) =>
            `${r.id}|${r.actividades}|${r.fue_editado ? 1 : 0}|${r.sync_status ?? ''}|${r.creado_en?.toMillis() ?? 'p'}`,
        )
        .join('\n')
      if (firma === ultimaFirma && snap.docs.length > 0) return
      ultimaFirma = firma

      alCambiar(lista)
    },
    alFallar,
  )
}

/**
 * Carga paginada hacia atrás ("Cargar más") de mensajes anteriores en un canal de radio.
 */
export async function obtenerRegistrosCanalAnteriores(
  canalId: string,
  antesDe: Timestamp,
  limite = LIMITE_REGISTROS_RADIO,
): Promise<{ registros: RegistroBitacoraRadio[]; hayMas: boolean }> {
  const snap = await getDocs(
    query(
      registrosRef,
      where('canal_id', '==', canalId),
      orderBy('creado_en', 'desc'),
      startAfter(antesDe),
      limit(limite),
    ),
  )
  const registros = snap.docs.map((d) => ({
    ...(d.data() as RegistroBitacoraRadio),
    sync_status: 'sincronizado' as const,
  }))
  return {
    registros,
    hayMas: snap.docs.length === limite,
  }
}

// ── Exportación local CSV (SheetJS / xlsx — funciona 100% offline) ───────────

export function exportarBitacoraCsvLocal(
  nombreOperativo: string,
  nombreCanal: string,
  registros: RegistroBitacoraRadio[],
): void {
  const filas = [...registros].reverse().map((r) =>
    sanitizarFilaExportacion({
      Hora: r.hora_original,
      ORIGEN: r.origen,
      DESTINO: r.destinos.join(', '),
      Actividades: r.actividades,
      'Registrado por': r.registrado_por,
      Editado: r.fue_editado ? 'Sí' : 'No',
      'Respaldo original': r.actividad_original_respaldo ?? '',
      'Editado por': r.editado_por ?? '',
    }),
  )

  const hoja = XLSX.utils.json_to_sheet(filas)
  const csv = XLSX.utils.sheet_to_csv(hoja)
  // BOM UTF-8 para que Excel abra acentos (á, é, í, ó, ú, ñ) correctamente sin internet
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  const slug = `${nombreOperativo}-${nombreCanal}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
  enlace.href = url
  enlace.download = `bitacora-radio-${slug || 'cecom'}.csv`
  enlace.click()
  URL.revokeObjectURL(url)
}

// ── Catálogo de Claves ReBaCE v2 (carga puntual con caché + versión ligera) ──

export function invalidarCacheCatalogoRebace(): void {
  cacheClavesSesion = null
  try {
    window.localStorage.removeItem(STORAGE_KEY_REBACE_VERSION)
  } catch {
    // Sin acceso a localStorage en contextos restringidos
  }
}

export function actualizarVersionCatalogoRebaceEnLote(lote: WriteBatch, adminUid: string): void {
  lote.set(doc(catalogosRef, DOC_VERSION_CLAVES), {
    id: DOC_VERSION_CLAVES,
    nombre: 'Versión catálogo ReBaCE',
    items: [String(Date.now())],
    actualizado_en: serverTimestamp(),
    actualizado_por_uid: adminUid,
  })
}

/**
 * Carga el catálogo `catalogo_claves` una sola vez por sesión (sin `onSnapshot` permanente):
 * 1. Si ya se cargó en esta sesión y no se fuerza recarga, devuelve memoria sin lecturas.
 * 2. Verifica `catalogos/claves_version` (1 lectura ligera) si existe conexión.
 * 3. Si la versión coincide o no hay red, lee desde `getDocsFromCache` (0 lecturas remotas)
 *    con fallback a `getDocs` en servidor si la caché local está vacía.
 */
export async function cargarCatalogoRebaceConCache(
  forzarServidor = false,
): Promise<ClaveRebace[]> {
  if (!forzarServidor && cacheClavesSesion !== null) {
    return cacheClavesSesion
  }

  const ordenar = (docs: Array<{ data: () => unknown }>): ClaveRebace[] => {
    const lista = docs.map((d) => d.data() as ClaveRebace)
    lista.sort((a, b) => a.orden - b.orden)
    return lista
  }

  let versionLocal: string | null = null
  try {
    versionLocal = window.localStorage.getItem(STORAGE_KEY_REBACE_VERSION)
  } catch {
    versionLocal = null
  }

  let versionRemota: string | null = null
  if (!forzarServidor && estaEnLinea()) {
    try {
      const verSnap = await getDoc(doc(catalogosRef, DOC_VERSION_CLAVES))
      if (verSnap.exists()) {
        const data = verSnap.data() as { items?: string[]; actualizado_en?: Timestamp }
        versionRemota = data.items?.[0] ?? String(data.actualizado_en?.toMillis() ?? '')
      }
    } catch {
      // Si el documento de versión aún no existe o hay intermitencia, continuamos con caché -> servidor
    }
  }

  const versionDesactualizada =
    forzarServidor ||
    (versionRemota !== null && versionLocal !== null && versionRemota !== versionLocal)

  if (!versionDesactualizada) {
    try {
      const snapCache = await getDocsFromCache(clavesRef)
      if (!snapCache.empty) {
        const lista = ordenar(snapCache.docs)
        cacheClavesSesion = lista
        if (versionRemota && versionLocal !== versionRemota) {
          try {
            window.localStorage.setItem(STORAGE_KEY_REBACE_VERSION, versionRemota)
          } catch {
            // Ignorar error de cuota de almacenamiento
          }
        }
        return lista
      }
    } catch {
      // Caché vacía o aún no inicializada: fallback al servidor
    }
  }

  try {
    const snapSrv = await getDocs(clavesRef)
    const lista = ordenar(snapSrv.docs)
    cacheClavesSesion = lista
    try {
      window.localStorage.setItem(
        STORAGE_KEY_REBACE_VERSION,
        versionRemota ?? String(Date.now()),
      )
    } catch {
      // Ignorar error de cuota de almacenamiento
    }
    return lista
  } catch (err) {
    try {
      const snapCache = await getDocsFromCache(clavesRef)
      if (!snapCache.empty) {
        const lista = ordenar(snapCache.docs)
        cacheClavesSesion = lista
        return lista
      }
    } catch {
      // Sin caché previa disponible
    }
    throw err
  }
}

/**
 * Pobla `catalogo_claves` en Firestore con las 5 tablas oficiales ReBaCE v2 (solo Administrador).
 */
export async function poblarCatalogoRebace(admin: Usuario): Promise<number> {
  if (!estaEnLinea()) {
    throw new Error('Se requiere conexión a internet para poblar el catálogo ReBaCE en el servidor.')
  }
  const lote = writeBatch(db)
  for (const clave of SEMILLA_REBACE_V2) {
    lote.set(doc(clavesRef, clave.id), clave)
  }
  actualizarVersionCatalogoRebaceEnLote(lote, admin.uid)
  lote.set(doc(auditoriaRef), {
    tipo: 'SEED_CLAVES_REBACE',
    actor_uid: admin.uid,
    actor_nombre: nombreCompleto(admin),
    objetivo_uid: 'catalogo_claves',
    objetivo_nombre: 'Catálogo ReBaCE v2',
    detalle: `${SEMILLA_REBACE_V2.length} claves cargadas en 5 tablas oficiales`,
    creado_en: serverTimestamp(),
  })
  await lote.commit()
  invalidarCacheCatalogoRebace()
  return SEMILLA_REBACE_V2.length
}
