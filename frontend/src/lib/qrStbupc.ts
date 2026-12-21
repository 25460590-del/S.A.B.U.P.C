export type ModoQrStbupc = 'sal' | 'con' | 'ver'

export interface ResultadoQrStbupcActivo {
  tipo: 'stbupc_activo'
  activoId: string
  modo: ModoQrStbupc
  etiquetaModo: string
  urlDestino: string
}

export interface ResultadoQrStbupcMaquinaria {
  tipo: 'stbupc_maquinaria'
  unidadId: string
  etiquetaModo: string
  urlDestino: string
}

export type ResultadoQrStbupc = ResultadoQrStbupcActivo | ResultadoQrStbupcMaquinaria

const HOST_CANONICO_STBUPC = 'stbupc-colima.web.app'
const PREVIEW_HOST_REGEX = /^stbupc-colima--[a-z0-9-]+\.web\.app$/i
const RUTA_ACTIVO_REGEX = /^\/q\/act\/([A-Za-z0-9_-]{1,128})\/?$/
const RUTA_MAQUINARIA_REGEX = /^\/q\/maq\/([A-Za-z0-9_-]{1,128})\/?$/
const LEGACY_V1_REGEX =
  /^STBUPC:ACT:v1:([A-Za-z0-9_-]{1,128}):([^:\s]{1,64}):([1-9]\d{0,3})$/
const VERSION_REGEX = /^[1-9]\d{0,3}$/
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/

const ETIQUETAS_MODO: Record<ModoQrStbupc, string> = {
  sal: 'Caja TESLA · Lateral (Salida a operativo)',
  con: 'Caja TESLA · Tapa (Ver contenido)',
  ver: 'Equipo TESLA · Ficha de inventario',
}

const ETIQUETA_MAQUINARIA = 'Maquinaria TESLA · Ficha de unidad'

function esHostStbupcPermitido(hostname: string): boolean {
  const normalizado = hostname.toLowerCase()
  return normalizado === HOST_CANONICO_STBUPC || PREVIEW_HOST_REGEX.test(normalizado)
}

function normalizarModo(valor: string | null): ModoQrStbupc {
  if (valor === 'sal' || valor === 'con' || valor === 'ver') {
    return valor
  }
  return 'ver'
}

function construirUrlSegura(activoId: string, modo: ModoQrStbupc, version: string | null): string {
  const base = `https://${HOST_CANONICO_STBUPC}/q/act/${encodeURIComponent(activoId)}`
  const params = new URLSearchParams()
  if (version && VERSION_REGEX.test(version)) {
    params.set('v', version)
  }
  params.set('m', modo)
  return `${base}?${params.toString()}`
}

function construirUrlMaquinariaSegura(unidadId: string): string {
  return `https://${HOST_CANONICO_STBUPC}/q/maq/${encodeURIComponent(unidadId)}`
}

/**
 * Detecta etiquetas QR físicas del Inventario y Maquinaria TESLA (S.T.B.U.P.C.)
 * en formato URL universal (`/q/act/:id`, `/q/maq/:id`) o legado v1, validando
 * estrictamente origen y protocolo para evitar redirecciones abiertas.
 */
export function detectarQrStbupc(textoCrudo: string): ResultadoQrStbupc | null {
  if (typeof textoCrudo !== 'string') return null
  const texto = textoCrudo.trim()
  if (!texto || CONTROL_CHARS_REGEX.test(texto)) {
    return null
  }

  // 1. Formato legacy v1: STBUPC:ACT:v1:<activoId>:<codigo>:<qrVersion>
  const matchLegacy = LEGACY_V1_REGEX.exec(texto)
  if (matchLegacy) {
    const activoId = matchLegacy[1]
    const qrVersion = matchLegacy[3]
    const modo: ModoQrStbupc = 'ver'
    return {
      tipo: 'stbupc_activo',
      activoId,
      modo,
      etiquetaModo: ETIQUETAS_MODO[modo],
      urlDestino: construirUrlSegura(activoId, modo, qrVersion),
    }
  }

  // 2. Formato URL universal:
  //    - Activos: https://stbupc-colima.web.app/q/act/<activoId>?v=<qrVersion>&m=sal|con|ver
  //    - Maquinaria: https://stbupc-colima.web.app/q/maq/<unidadId>
  let url: URL
  try {
    url = new URL(texto)
  } catch {
    return null
  }

  if (url.protocol !== 'https:' || !esHostStbupcPermitido(url.hostname)) {
    return null
  }

  const matchActivo = RUTA_ACTIVO_REGEX.exec(url.pathname)
  if (matchActivo) {
    const activoId = matchActivo[1]
    const modo = normalizarModo(url.searchParams.get('m'))
    const versionParam = url.searchParams.get('v')
    const version = versionParam && VERSION_REGEX.test(versionParam) ? versionParam : null

    return {
      tipo: 'stbupc_activo',
      activoId,
      modo,
      etiquetaModo: ETIQUETAS_MODO[modo],
      urlDestino: construirUrlSegura(activoId, modo, version),
    }
  }

  const matchMaquinaria = RUTA_MAQUINARIA_REGEX.exec(url.pathname)
  if (matchMaquinaria) {
    const unidadId = matchMaquinaria[1]
    return {
      tipo: 'stbupc_maquinaria',
      unidadId,
      etiquetaModo: ETIQUETA_MAQUINARIA,
      urlDestino: construirUrlMaquinariaSegura(unidadId),
    }
  }

  return null
}
