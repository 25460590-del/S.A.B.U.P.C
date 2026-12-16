import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const SRC_ROOT = path.resolve(__dirname, '..', 'src')

interface EfectoExtraido {
  linea: number
  cuerpo: string
  depsTexto: string | null
  depsLista: string[]
}

function listarArchivosTs(dir: string): string[] {
  const resultado: string[] = []
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const rutaCompleta = path.join(dir, entrada.name)
    if (entrada.isDirectory()) {
      if (entrada.name === '__tests__' || entrada.name === 'node_modules') continue
      resultado.push(...listarArchivosTs(rutaCompleta))
    } else if (
      (entrada.name.endsWith('.ts') || entrada.name.endsWith('.tsx')) &&
      !entrada.name.endsWith('.test.ts') &&
      !entrada.name.endsWith('.test.tsx') &&
      !entrada.name.endsWith('.d.ts')
    ) {
      resultado.push(rutaCompleta)
    }
  }
  return resultado
}

/**
 * Elimina comentarios y contenido de cadenas/plantillas preservando saltos de línea
 * para que el análisis de delimitadores sea determinista y sin falsos positivos.
 */
function limpiarComentariosYLiterales(codigo: string): string {
  const salida: string[] = []
  let i = 0
  const n = codigo.length

  while (i < n) {
    const ch = codigo[i]
    const next = codigo[i + 1]

    // Comentario de línea
    if (ch === '/' && next === '/') {
      while (i < n && codigo[i] !== '\n') {
        salida.push(' ')
        i += 1
      }
      continue
    }

    // Comentario de bloque
    if (ch === '/' && next === '*') {
      salida.push(' ', ' ')
      i += 2
      while (i < n && !(codigo[i] === '*' && codigo[i + 1] === '/')) {
        salida.push(codigo[i] === '\n' ? '\n' : ' ')
        i += 1
      }
      if (i < n) {
        salida.push(' ', ' ')
        i += 2
      }
      continue
    }

    // Cadenas simples o dobles
    if (ch === "'" || ch === '"') {
      const comilla = ch
      salida.push(comilla)
      i += 1
      while (i < n && codigo[i] !== comilla) {
        if (codigo[i] === '\\' && i + 1 < n) {
          salida.push(' ', codigo[i + 1] === '\n' ? '\n' : ' ')
          i += 2
          continue
        }
        salida.push(codigo[i] === '\n' ? '\n' : ' ')
        i += 1
      }
      if (i < n) {
        salida.push(comilla)
        i += 1
      }
      continue
    }

    // Plantilla literal (reemplaza texto interno preservando saltos de línea)
    if (ch === '`') {
      salida.push('`')
      i += 1
      while (i < n && codigo[i] !== '`') {
        if (codigo[i] === '\\' && i + 1 < n) {
          salida.push(' ', codigo[i + 1] === '\n' ? '\n' : ' ')
          i += 2
          continue
        }
        salida.push(codigo[i] === '\n' ? '\n' : ' ')
        i += 1
      }
      if (i < n) {
        salida.push('`')
        i += 1
      }
      continue
    }

    salida.push(ch)
    i += 1
  }

  return salida.join('')
}

function lineaEnIndice(texto: string, indice: number): number {
  let linea = 1
  for (let i = 0; i < indice && i < texto.length; i += 1) {
    if (texto[i] === '\n') linea += 1
  }
  return linea
}

function encontrarCierreBalanceado(texto: string, inicio: number, abre: string, cierra: string): number {
  let profundidad = 0
  for (let i = inicio; i < texto.length; i += 1) {
    if (texto[i] === abre) profundidad += 1
    else if (texto[i] === cierra) {
      profundidad -= 1
      if (profundidad === 0) return i
    }
  }
  return -1
}

function dividirArgumentosNivelSuperior(texto: string): string[] {
  const partes: string[] = []
  let inicio = 0
  let p = 0
  let c = 0
  let l = 0

  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto[i]
    if (ch === '(') p += 1
    else if (ch === ')') p -= 1
    else if (ch === '[') c += 1
    else if (ch === ']') c -= 1
    else if (ch === '{') l += 1
    else if (ch === '}') l -= 1
    else if (ch === ',' && p === 0 && c === 0 && l === 0) {
      partes.push(texto.slice(inicio, i).trim())
      inicio = i + 1
    }
  }

  const ultimo = texto.slice(inicio).trim()
  if (ultimo.length > 0) partes.push(ultimo)
  return partes
}

function extraerEfectosUseEffect(codigoLimpio: string): EfectoExtraido[] {
  const efectos: EfectoExtraido[] = []
  const regex = /\buseEffect\s*\(/g
  let match: RegExpExecArray | null

  while ((match = regex.exec(codigoLimpio)) !== null) {
    const idxAbreParen = codigoLimpio.indexOf('(', match.index)
    if (idxAbreParen === -1) continue
    const idxCierraParen = encontrarCierreBalanceado(codigoLimpio, idxAbreParen, '(', ')')
    if (idxCierraParen === -1) continue

    const contenidoArgs = codigoLimpio.slice(idxAbreParen + 1, idxCierraParen)
    const args = dividirArgumentosNivelSuperior(contenidoArgs)
    const cuerpo = args[0] ?? ''
    const depsRaw = args[1] ?? null

    let depsLista: string[] = []
    if (depsRaw && depsRaw.startsWith('[') && depsRaw.endsWith(']')) {
      depsLista = dividirArgumentosNivelSuperior(depsRaw.slice(1, -1))
    }

    efectos.push({
      linea: lineaEnIndice(codigoLimpio, match.index),
      cuerpo,
      depsTexto: depsRaw,
      depsLista,
    })
  }

  return efectos
}

function detectarOnSnapshotSinGuardarORetornar(codigoLimpio: string): number[] {
  const violaciones: number[] = []
  const regex = /\bonSnapshot\s*\(/g
  let match: RegExpExecArray | null

  while ((match = regex.exec(codigoLimpio)) !== null) {
    // Busca el carácter no blanco inmediatamente anterior a `onSnapshot(`
    let prevIdx = match.index - 1
    while (prevIdx >= 0 && /\s/.test(codigoLimpio[prevIdx])) {
      prevIdx -= 1
    }
    const prevChar = prevIdx >= 0 ? codigoLimpio[prevIdx] : ''

    // Permitido si viene después de `=`, `return`, `=>`, `(`, `,`, `:`, `?`, `[`
    const esInicioExpresionCapturada =
      prevChar === '=' ||
      prevChar === '(' ||
      prevChar === ',' ||
      prevChar === ':' ||
      prevChar === '?' ||
      prevChar === '[' ||
      (prevChar === '>' && prevIdx > 0 && codigoLimpio[prevIdx - 1] === '=')

    const prefijoPalabra = codigoLimpio.slice(Math.max(0, prevIdx - 10), prevIdx + 1)
    const vieneDeReturn = /\breturn$/.test(prefijoPalabra)

    if (!esInicioExpresionCapturada && !vieneDeReturn) {
      violaciones.push(lineaEnIndice(codigoLimpio, match.index))
    }
  }

  return violaciones
}

function efectoTieneCleanupReturn(cuerpoEfecto: string): boolean {
  // Requiere un `return` con expresión de limpieza (no `return;` vacío ni `return\n}`)
  return /\breturn\s+(?!;|}|\))[\w(]/.test(cuerpoEfecto)
}

function detectarEfectosListenerSinCleanup(codigoLimpio: string): number[] {
  const violaciones: number[] = []
  const efectos = extraerEfectosUseEffect(codigoLimpio)

  for (const efecto of efectos) {
    const usaOnSnapshot = /\bonSnapshot\s*\(/.test(efecto.cuerpo)
    const usaEscuchar = /\bescuchar[A-Z]\w*\s*\(/.test(efecto.cuerpo)
    if ((usaOnSnapshot || usaEscuchar) && !efectoTieneCleanupReturn(efecto.cuerpo)) {
      violaciones.push(efecto.linea)
    }
  }

  return violaciones
}

const ARCHIVOS_ESTABILIZADOS_SABUPC: ReadonlyArray<string> = [
  'pages/HistorialDualPage.tsx',
  'context/DirectorioContext.tsx',
  'components/bitacora/useBitacoraDatos.ts',
  'components/IncidenciasPersonalPanel.tsx',
  'components/ExpedienteUnificadoModal.tsx',
  'pages/BrigadistaDashboardPage.tsx',
]

const OBJETOS_COMPLETOS_PROHIBIDOS = new Set([
  'perfil',
  'encargado',
  'actor',
  'operativosActivos',
  'misAsistencias',
])

function detectarObjetosInestablesEnEfectosFirestore(codigoLimpio: string): Array<{
  linea: number
  dependencia: string
}> {
  const violaciones: Array<{ linea: number; dependencia: string }> = []
  const efectos = extraerEfectosUseEffect(codigoLimpio)
  const regexLecturaFirestore =
    /\b(onSnapshot|escuchar[A-Z]\w*|getDoc|getDocs|obtenerOperativoPorId|obtenerMiPrerregistro|obtenerConteoPrerregistros)\s*\(/

  for (const efecto of efectos) {
    if (!regexLecturaFirestore.test(efecto.cuerpo)) continue
    for (const dep of efecto.depsLista) {
      if (OBJETOS_COMPLETOS_PROHIBIDOS.has(dep)) {
        violaciones.push({ linea: efecto.linea, dependencia: dep })
      }
    }
  }

  return violaciones
}

describe('ADR-04 · Guard automatizado anti-bucles de Firestore (S.A.B.U.P.C.)', () => {
  test('auto-verificación: detecta onSnapshot descartado, useEffect sin cleanup y objetos completos en deps', () => {
    const muestraMala = limpiarComentariosYLiterales(`
      useEffect(() => {
        onSnapshot(ref, () => {})
      }, [perfil])
      useEffect(() => {
        const unsub = escucharDirectorio(encargado, setLista)
      }, [encargado, operativosActivos])
    `)
    assert.ok(detectarOnSnapshotSinGuardarORetornar(muestraMala).length >= 1)
    assert.ok(detectarEfectosListenerSinCleanup(muestraMala).length >= 2)
    const malasDeps = detectarObjetosInestablesEnEfectosFirestore(muestraMala).map(
      (v) => v.dependencia,
    )
    assert.deepEqual(malasDeps.sort(), ['encargado', 'operativosActivos', 'perfil'])
  })

  test('ningún archivo en frontend/src llama onSnapshot sin guardar/retornar su Unsubscribe ni omite cleanup en useEffect', () => {
    const archivos = listarArchivosTs(SRC_ROOT)
    assert.ok(archivos.length > 0, 'Debe escanear archivos fuente de frontend/src')

    const errores: string[] = []

    for (const archivo of archivos) {
      const relativo = path.relative(SRC_ROOT, archivo).replaceAll('\\', '/')
      const contenido = readFileSync(archivo, 'utf8')
      const limpio = limpiarComentariosYLiterales(contenido)

      for (const linea of detectarOnSnapshotSinGuardarORetornar(limpio)) {
        errores.push(`${relativo}:${linea} -> onSnapshot() sin guardar o retornar Unsubscribe`)
      }

      for (const linea of detectarEfectosListenerSinCleanup(limpio)) {
        errores.push(
          `${relativo}:${linea} -> useEffect con onSnapshot/escuchar* sin return de cleanup`,
        )
      }
    }

    assert.deepEqual(errores, [], `Violaciones ADR-04 detectadas:\n${errores.join('\n')}`)
  })

  test('los 6 archivos estabilizados no reintroducen objetos completos (perfil, encargado, actor, operativosActivos, misAsistencias) en deps de efectos Firestore', () => {
    const errores: string[] = []

    for (const relativo of ARCHIVOS_ESTABILIZADOS_SABUPC) {
      const ruta = path.join(SRC_ROOT, relativo)
      const contenido = readFileSync(ruta, 'utf8')
      const limpio = limpiarComentariosYLiterales(contenido)

      for (const violacion of detectarObjetosInestablesEnEfectosFirestore(limpio)) {
        errores.push(
          `${relativo}:${violacion.linea} -> dependencia de objeto completo prohibida "${violacion.dependencia}" en useEffect Firestore`,
        )
      }
    }

    assert.deepEqual(errores, [], `Regresiones ADR-04 detectadas:\n${errores.join('\n')}`)
  })
})
