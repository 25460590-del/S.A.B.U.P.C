/**
 * Utilidades puras para resolver metadatos de operativos faltantes en HistorialDualPage
 * con caché de negativos (`null`) y preservación de identidad referencial.
 */

/**
 * Devuelve los `operativo_id` únicos que aún no están cargados ni resueltos
 * (incluyendo los resueltos como `null` por inexistencia o falta de permiso)
 * en orden estable para construir una clave primitiva en `useEffect`.
 */
export function calcularIdsOperativosFaltantes<T>(
  asistencias: ReadonlyArray<{ operativo_id: string }>,
  idsOperativosCargados: Iterable<string>,
  operativosExtra: Readonly<Record<string, T | null>>,
  idsConsultados?: ReadonlySet<string>,
): string[] {
  const presentes = new Set<string>(idsOperativosCargados)
  for (const id of Object.keys(operativosExtra)) {
    presentes.add(id)
  }
  if (idsConsultados) {
    for (const id of idsConsultados) {
      presentes.add(id)
    }
  }

  const faltantes = new Set<string>()
  for (const a of asistencias) {
    const id = a.operativo_id
    if (id && !presentes.has(id)) {
      faltantes.add(id)
    }
  }

  return Array.from(faltantes).sort()
}

/**
 * Fusiona pares `[id, operativo | null]` en `prev`.
 * Si no hay ninguna entrada nueva o distinta que agregar, devuelve `prev` tal cual
 * (sin clonar `{ ...prev }`) para evitar re-renders y ciclos de efectos.
 */
export function fusionarOperativosExtra<T>(
  prev: Record<string, T | null>,
  pares: ReadonlyArray<readonly [string, T | null]>,
): Record<string, T | null> {
  let copia: Record<string, T | null> | null = null
  for (const [id, op] of pares) {
    const yaExiste = Object.prototype.hasOwnProperty.call(prev, id)
    if (yaExiste && prev[id] === op) continue
    if (!copia) copia = { ...prev }
    copia[id] = op
  }
  return copia ?? prev
}
