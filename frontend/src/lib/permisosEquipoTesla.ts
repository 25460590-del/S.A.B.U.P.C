import {
  ayudantiaEfectiva,
  esAdmin,
  esEncargado,
  esJefeAyudantia,
  esUsuarioActivo,
  etapaEfectiva,
} from './permisos.ts'
import type { EquipoTurno, EstatusOperativo, Usuario } from '../types/index.ts'

export const MENSAJE_LIBERACION_EXCLUSIVA_TESLA = 'Liberación exclusiva por TESLA'

type PerfilEquipo = Pick<
  Usuario,
  'uid' | 'estatus' | 'rol_sistema' | 'grupo_operativo' | 'ayudantia_slot'
> & {
  etapa?: Usuario['etapa']
  ayudantia?: Usuario['ayudantia']
}

type EquipoPermisoMinimo = Pick<
  EquipoTurno,
  'origen_sistema' | 'ayudantia_slot' | 'devuelto' | 'acta_incidencia'
>

/**
 * Paridad 1:1 con `esTeslaActivoDePerfil(p)` en `firestore.rules`:
 * estatus `'Activo'` + ayudantía efectiva `'Tesla'` + etapa efectiva `'Grupo Operativo'`.
 */
export function esTeslaActivoDePerfil(perfil?: PerfilEquipo | null): boolean {
  if (!perfil || perfil.estatus !== 'Activo') return false
  return ayudantiaEfectiva(perfil) === 'Tesla' && etapaEfectiva(perfil) === 'Grupo Operativo'
}

/**
 * Paridad 1:1 con `esJefeTeslaDePerfil(p)` en `firestore.rules`:
 * `esTeslaActivoDePerfil(p) && esJefeAyudantiaDePerfil(p)` (rol `'Encargado'`, no `'Administrador'`).
 */
export function esJefeTeslaDePerfil(perfil?: Usuario | null): boolean {
  return esTeslaActivoDePerfil(perfil) && esJefeAyudantia(perfil)
}

/** `Jefe de Ayudantía Tesla` activo o `Administrador` activo (roles autorizados para D2/D4). */
export function esJefeTeslaOAdmin(perfil?: Usuario | null): boolean {
  return esAdmin(perfil) || esJefeTeslaDePerfil(perfil)
}

/** Paridad 1:1 con `esEquipoOrigenTesla(d)` en `firestore.rules`. */
export function esEquipoOrigenTesla(
  equipo?: Pick<EquipoTurno, 'origen_sistema'> | null,
): boolean {
  return equipo?.origen_sistema === 'TESLA'
}

function esEstadoOperativoCerrado(estadoOperativo?: EstatusOperativo | null): boolean {
  return estadoOperativo === 'Finalizado' || estadoOperativo === 'Cancelado'
}

function encargadoPuedeGestionarNoTesla(
  perfil: Usuario,
  equipo: Pick<EquipoTurno, 'ayudantia_slot'>,
): boolean {
  if (esAdmin(perfil)) return true
  if (!esEncargado(perfil)) return false
  if (!esJefeAyudantia(perfil)) return true
  if (!equipo.ayudantia_slot) return true
  return equipo.ayudantia_slot === ayudantiaEfectiva(perfil)
}

/**
 * Determina si `perfil` puede marcar `devuelto: true` sobre `equipo` dentro de S.A.B.U.P.C.:
 * - Para `origen_sistema === 'TESLA'`: la devolución ordinaria ocurre en `S.T.B.U.P.C.`;
 *   en `S.A.B.U.P.C.` solo se habilita liberación de emergencia en operativo cerrado (D4)
 *   para `JefeTesla` o `Admin`.
 * - Para equipos no-TESLA: mantiene intactas las reglas de S.A.B.U.P.C. (Encargado/Admin en
 *   operativo abierto; solo Admin en operativo cerrado).
 */
export function puedeDevolverEquipoEnSabupc(
  perfil?: Usuario | null,
  equipo?: EquipoPermisoMinimo | null,
  estadoOperativo?: EstatusOperativo | null,
): boolean {
  if (!esUsuarioActivo(perfil) || !equipo) return false
  if (equipo.devuelto || equipo.acta_incidencia !== null) return false

  const cerrado = esEstadoOperativoCerrado(estadoOperativo)
  if (esEquipoOrigenTesla(equipo)) {
    return cerrado && esJefeTeslaOAdmin(perfil)
  }

  if (cerrado) {
    return esAdmin(perfil)
  }
  return encargadoPuedeGestionarNoTesla(perfil, equipo)
}

/**
 * Determina si `perfil` puede levantar `ActaIncidencia` sobre `equipo` dentro de S.A.B.U.P.C.:
 * - Para `origen_sistema === 'TESLA'`: EXCLUSIVO de `JefeTesla` o `Admin` (D2),
 *   tanto en operativo activo como cerrado (`Finalizado` / `Cancelado`, D4).
 * - Para equipos no-TESLA: Encargado/Admin en operativo abierto; solo Admin en operativo cerrado.
 */
export function puedeLevantarActaEquipo(
  perfil?: Usuario | null,
  equipo?: EquipoPermisoMinimo | null,
  estadoOperativo?: EstatusOperativo | null,
): boolean {
  if (!esUsuarioActivo(perfil) || !equipo) return false
  if (equipo.devuelto || equipo.acta_incidencia !== null) return false

  if (esEquipoOrigenTesla(equipo)) {
    return esJefeTeslaOAdmin(perfil)
  }

  const cerrado = esEstadoOperativoCerrado(estadoOperativo)
  if (cerrado) {
    return esAdmin(perfil)
  }
  return encargadoPuedeGestionarNoTesla(perfil, equipo)
}

/**
 * Mantiene habilitado que el propio brigadista dueño reporte `estado_reporte: 'Con_Falla' | 'OK'`
 * en operativo abierto, incluso sobre un equipo de origen TESLA (R06B-15).
 */
export function puedeReportarFallaEquipo(
  perfil?: Usuario | null,
  equipo?: Pick<EquipoTurno, 'usuario_uid' | 'devuelto' | 'acta_incidencia'> | null,
  estadoOperativo?: EstatusOperativo | null,
): boolean {
  if (!esUsuarioActivo(perfil) || !equipo) return false
  if (esEstadoOperativoCerrado(estadoOperativo)) return false
  if (equipo.devuelto || equipo.acta_incidencia !== null) return false
  return equipo.usuario_uid === perfil.uid
}

/**
 * Fusiona y deduplica por `id` dos listas de `EquipoTurno` (suscripción base + suscripción
 * de origen TESLA), conservando el orden descendente por `creado_en`.
 */
export function fusionarEquiposPorId<T extends Pick<EquipoTurno, 'id' | 'creado_en'>>(
  base: readonly T[],
  adicionales: readonly T[],
): T[] {
  const porId = new Map<string, T>()
  for (const eq of base) {
    porId.set(eq.id, eq)
  }
  for (const eq of adicionales) {
    porId.set(eq.id, eq)
  }
  const lista = Array.from(porId.values())
  lista.sort(
    (a, b) =>
      (b.creado_en?.toMillis() ?? Number.MAX_SAFE_INTEGER) -
      (a.creado_en?.toMillis() ?? Number.MAX_SAFE_INTEGER),
  )
  return lista
}
