import { AlertTriangle, RotateCcw, Wrench, X } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import {
  obtenerEstadoColaOffline,
  suscribirColaOffline,
} from '../lib/colaOffline'
import { limpiarCacheYRecargar } from '../lib/recuperacionCache'

interface RepararAppModalProps {
  abierto: boolean
  alCerrar: () => void
}

/**
 * Diálogo sobrio de confirmación para "Reparar app" (RFC-03B-P2).
 * Advierte explícitamente si existen escrituras locales pendientes antes de
 * limpiar caché, Service Worker e IndexedDB de Firestore.
 */
export function RepararAppModal({ abierto, alCerrar }: RepararAppModalProps) {
  const colaOffline = useSyncExternalStore(
    suscribirColaOffline,
    obtenerEstadoColaOffline,
    obtenerEstadoColaOffline,
  )
  const [pendientesDetectados, setPendientesDetectados] = useState<number | null>(null)
  const [confirmoDescartar, setConfirmoDescartar] = useState(false)
  const [reparando, setReparando] = useState(false)
  const [errorLocal, setErrorLocal] = useState<string | null>(null)

  if (!abierto) return null

  const cantidadPendientes = Math.max(
    colaOffline.pendientes.length,
    pendientesDetectados ?? 0,
  )

  function cerrarSeguro() {
    if (reparando) return
    setPendientesDetectados(null)
    setConfirmoDescartar(false)
    setErrorLocal(null)
    alCerrar()
  }

  async function manejarReparar() {
    if (reparando) return
    if (cantidadPendientes > 0 && !confirmoDescartar) return

    setReparando(true)
    setErrorLocal(null)

    try {
      const resultado = await limpiarCacheYRecargar({
        forzarConPendientes: cantidadPendientes > 0 && confirmoDescartar,
      })

      if (resultado.estado === 'bloqueado_pendientes') {
        setPendientesDetectados(resultado.cantidad)
        setReparando(false)
        return
      }
      if (resultado.estado === 'en_curso') {
        setReparando(false)
      }
    } catch {
      setErrorLocal(
        'No se pudo completar la limpieza automática. Puedes usar la página de rescate /reparar.html.',
      )
      setReparando(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reparar-app-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <div className="tarjeta flex w-full max-w-md flex-col gap-4 p-5 text-tinta dark:text-noche-tinta">
        <div className="flex items-start justify-between gap-3 border-b border-borde pb-3 dark:border-noche-borde">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-salvia text-udec dark:bg-noche-campo dark:text-activo-claro">
              <Wrench size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            <h2 id="reparar-app-titulo" className="text-base font-bold">
              Reparar app
            </h2>
          </div>
          <button
            type="button"
            onClick={cerrarSeguro}
            disabled={reparando}
            aria-label="Cerrar diálogo de reparación"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-tinta-suave hover:bg-superficie-suave disabled:opacity-50 dark:text-noche-tinta-suave dark:hover:bg-noche-campo"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-tinta-suave dark:text-noche-tinta-suave">
          Limpia caché local y Service Worker para resolver problemas de carga. Tus datos guardados
          en la nube no se borran.
        </p>

        {errorLocal && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-alerta bg-alerta-suave p-3 text-xs font-semibold text-alerta-texto dark:bg-noche-rojo-suave dark:text-noche-rojo-texto"
          >
            <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
            <span>{errorLocal}</span>
          </div>
        )}

        {cantidadPendientes > 0 && (
          <div className="flex flex-col gap-3">
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-ambar bg-ambar-suave p-3 text-xs font-semibold text-ambar-texto dark:border-ambar/70 dark:bg-noche-ambar dark:text-noche-ambar-texto"
            >
              <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
              <span>
                {cantidadPendientes === 1
                  ? 'Hay 1 cambio local sin sincronizar en este dispositivo.'
                  : `Hay ${cantidadPendientes} cambios locales sin sincronizar en este dispositivo.`}{' '}
                Si continúas ahora, esos cambios pendientes se descartarán.
              </span>
            </div>

            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-borde bg-superficie-suave px-3 py-2 text-xs font-semibold text-tinta select-none dark:border-noche-borde dark:bg-noche-campo dark:text-noche-tinta">
              <input
                type="checkbox"
                checked={confirmoDescartar}
                onChange={(e) => setConfirmoDescartar(e.target.checked)}
                disabled={reparando}
                className="h-4 w-4 shrink-0 accent-udec"
              />
              <span>Entiendo que los cambios locales sin sincronizar se descartarán.</span>
            </label>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={cerrarSeguro}
            disabled={reparando}
            className="btn-salvia min-h-10 px-4 text-xs font-bold"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void manejarReparar()}
            disabled={reparando || (cantidadPendientes > 0 && !confirmoDescartar)}
            className={`btn min-h-10 px-4 text-xs font-bold text-white disabled:opacity-50 ${
              cantidadPendientes > 0
                ? 'bg-alerta hover:bg-alerta-oscuro'
                : 'bg-udec hover:bg-udec-oscuro'
            }`}
          >
            <RotateCcw
              size={15}
              strokeWidth={2}
              className={reparando ? 'animate-spin' : ''}
              aria-hidden="true"
            />
            <span>{reparando ? 'Reparando...' : 'Limpiar caché y recargar'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
