import { Lock, Package } from 'lucide-react'
import { normalizarNombrePropio } from '../lib/nombres'
import {
  esEquipoOrigenTesla,
  esJefeTeslaOAdmin,
  MENSAJE_LIBERACION_EXCLUSIVA_TESLA,
} from '../lib/permisosEquipoTesla'
import type { EquipoTurno, Usuario } from '../types'

interface CandadoDuroModalProps {
  pendientes: EquipoTurno[]
  modo?: 'brigadista' | 'encargado'
  encargado?: Usuario | null
  usuarioNombre?: string
  alEntendido: () => void
  alVerEquipo?: () => void
  alAbrirResguardo?: () => void
}

export function CandadoDuroModal({
  pendientes,
  modo = 'brigadista',
  encargado,
  usuarioNombre,
  alEntendido,
  alVerEquipo,
  alAbrirResguardo,
}: CandadoDuroModalProps) {
  const esMando = modo === 'encargado'
  const nombreMostrado = usuarioNombre ? normalizarNombrePropio(usuarioNombre) : 'Este brigadista'
  const hayEquiposTesla = pendientes.some(esEquipoOrigenTesla)
  const todosSonTesla = pendientes.length > 0 && pendientes.every(esEquipoOrigenTesla)
  const puedeGestionarTesla = esJefeTeslaOAdmin(encargado)
  const puedeAbrirResguardo =
    esMando && Boolean(alAbrirResguardo) && (!todosSonTesla || puedeGestionarTesla)

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="candado-duro-titulo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <article className="tarjeta flex w-full max-w-md flex-col overflow-hidden border-2 border-alerta">
        <header className="flex items-center gap-3 bg-alerta px-4 py-4 text-white">
          <Lock size={26} strokeWidth={2} className="shrink-0" />
          <div>
            <span className="block text-[11px] font-bold tracking-wider uppercase">
              DEVOLUCIÓN PENDIENTE
            </span>
            <h2 id="candado-duro-titulo" className="text-lg font-bold">
              Imposible Registrar Salida
            </h2>
          </div>
        </header>

        <div className="flex flex-col gap-4 p-5">
          <p className="text-sm text-tinta dark:text-noche-tinta">
            {esMando
              ? `${nombreMostrado} tiene material BUPC bajo resguardo pendiente de devolución. ${
                  hayEquiposTesla
                    ? 'Los equipos marcados como TESLA requieren devolución en S.T.B.U.P.C. o liberación exclusiva por TESLA antes de cerrar la salida.'
                    : 'Abre su resguardo para recibir el equipo OK o levantar un Acta de Incidencia antes de cerrar la salida.'
                }`
              : hayEquiposTesla
                ? 'Tienes material BUPC bajo resguardo pendiente de entrega. Los equipos marcados como TESLA requieren devolución en S.T.B.U.P.C. o liberación exclusiva por TESLA.'
                : 'Tienes material BUPC bajo resguardo pendiente de entrega. Para liberar tu salida debes devolverlo con el Encargado o solicitar el levantamiento de un Acta de Incidencia.'}
          </p>

          <div className="flex flex-col gap-2 rounded-lg border border-alerta bg-alerta-suave p-4 dark:bg-noche-rojo-suave">
            <span className="text-xs font-bold tabular-nums text-tinta dark:text-noche-tinta">
              Material pendiente de devolución ({pendientes.length}):
            </span>
            <ul className="flex flex-col gap-1.5">
              {pendientes.map((eq) => {
                const esTesla = esEquipoOrigenTesla(eq)
                return (
                  <li
                    key={eq.id}
                    className="flex items-center justify-between gap-2 text-sm text-tinta dark:text-noche-tinta"
                  >
                    <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <span>
                        • {eq.cantidad && eq.cantidad > 1 ? `${eq.cantidad}× ` : ''}
                        {eq.nombre_articulo}
                      </span>
                      {esTesla && (
                        <span className="rounded bg-udec px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase">
                          TESLA
                        </span>
                      )}
                    </span>
                    {eq.codigo_inventario && (
                      <span className="shrink-0 text-xs font-bold tabular-nums text-tinta-suave dark:text-noche-rojo-texto">
                        Folio {eq.codigo_inventario}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>

          {esMando && todosSonTesla && !puedeGestionarTesla && (
            <p className="rounded-lg border border-borde bg-superficie-suave px-3 py-2 text-xs font-semibold text-tinta dark:border-noche-borde dark:bg-noche-campo dark:text-noche-tinta">
              {MENSAJE_LIBERACION_EXCLUSIVA_TESLA} · Devolver en S.T.B.U.P.C.
            </p>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            {esMando ? (
              <>
                {puedeAbrirResguardo && alAbrirResguardo && (
                  <button
                    type="button"
                    onClick={alAbrirResguardo}
                    className="btn-naranja min-h-12 w-full"
                  >
                    <Package size={18} strokeWidth={2} />
                    <span>
                      {todosSonTesla
                        ? 'Abrir resguardo (Acta / liberación TESLA)'
                        : 'Abrir resguardo para recibir material'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={alEntendido}
                  className={puedeAbrirResguardo ? 'btn-salvia min-h-11 w-full' : 'btn-naranja min-h-12 w-full'}
                >
                  Entendido · Cerrar aviso
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={alEntendido} className="btn-naranja min-h-12 w-full">
                  {todosSonTesla
                    ? 'Entendido · Devolver en S.T.B.U.P.C.'
                    : 'Entendido · Entregar al Encargado'}
                </button>
                {alVerEquipo && (
                  <button type="button" onClick={alVerEquipo} className="btn-salvia min-h-11 w-full">
                    Ver material asignado
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </article>
    </div>
  )
}
