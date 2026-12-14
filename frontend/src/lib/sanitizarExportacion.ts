const PREFIJO_FORMULA_REGEX = /^[\t\r\n ]*[=+\-@]/

/**
 * Neutraliza posible Formula Injection (CSV / Excel) anteponiendo un apóstrofo
 * cuando una cadena inicia con =, +, -, @ (incluso tras espacios/tabs/saltos).
 * Los números y booleanos nativos se convierten a texto sin prefijo extra.
 */
export function sanitizarCeldaFormula(valor: unknown): string {
  if (valor === null || valor === undefined) {
    return ''
  }
  if (typeof valor === 'string') {
    return PREFIJO_FORMULA_REGEX.test(valor) ? `'${valor}` : valor
  }
  if (typeof valor === 'number' || typeof valor === 'boolean') {
    return String(valor)
  }
  const texto = String(valor)
  return PREFIJO_FORMULA_REGEX.test(texto) ? `'${texto}` : texto
}

/**
 * Sanitiza únicamente las propiedades string de una fila para exportación,
 * preservando valores numéricos y booleanos intactos para no romper sumas en Excel.
 */
export function sanitizarFilaExportacion<T extends Record<string, unknown>>(fila: T): T {
  const resultado: Record<string, unknown> = {}
  for (const [clave, valor] of Object.entries(fila)) {
    resultado[clave] = typeof valor === 'string' ? sanitizarCeldaFormula(valor) : valor
  }
  return resultado as T
}
