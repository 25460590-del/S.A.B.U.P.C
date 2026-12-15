import { esAdmin, esEncargadoTesla, puedeUsarRadio } from './permisos.ts'
import type { Usuario } from '../types/index.ts'

/**
 * Determina si el usuario debe ver la entrada puente "Radio · S.T.B.U.P.C."
 * en el menú de S.A.B.U.P.C. (RFC-03B-P1).
 */
export function puedeVerEntradaRadio(usuario?: Usuario | null): boolean {
  return puedeUsarRadio(usuario) || esEncargadoTesla(usuario) || esAdmin(usuario)
}
