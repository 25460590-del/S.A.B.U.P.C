import { ExternalLink, FolderArchive, KeyRound, Radio } from 'lucide-react'
import { ayudantiaEfectiva, esAdmin } from '../lib/permisos'
import type { Usuario } from '../types'

interface RadioTrasladadaPageProps {
  perfil: Usuario
  alVerBitacorasHistoricas?: () => void
}

const URL_STBUPC_CECOM = 'https://stbupc-colima.web.app/cecom'
const URL_STBUPC_CLAVES = 'https://stbupc-colima.web.app/claves'

/**
 * Pantalla puente única hacia S.T.B.U.P.C. tras el corte de la consola
 * de radio legada en S.A.B.U.P.C. (RFC-03B-P1).
 */
export function RadioTrasladadaPage({
  perfil,
  alVerBitacorasHistoricas,
}: RadioTrasladadaPageProps) {
  const esTeslaOAdmin = esAdmin(perfil) || ayudantiaEfectiva(perfil) === 'Tesla'

  return (
    <section
      aria-labelledby="radio-trasladada-titulo"
      className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center"
    >
      <article className="tarjeta flex flex-col gap-5 p-6">
        <div className="flex items-start gap-3.5">
          <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-salvia text-udec dark:bg-noche-campo dark:text-activo-claro">
            <Radio size={24} strokeWidth={2} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              id="radio-trasladada-titulo"
              className="text-lg font-bold text-tinta dark:text-noche-tinta"
            >
              La Consola de Radio se trasladó a S.T.B.U.P.C.
            </h2>
            <p className="text-sm font-medium text-tinta-suave dark:text-noche-tinta-suave">
              La Consola de Radio se trasladó a S.T.B.U.P.C. Entra con tu misma cuenta.
            </p>
            {!esTeslaOAdmin && (
              <p className="text-xs font-semibold text-udec dark:text-activo-claro">
                Tu acceso ahí es solo para Radio y Claves
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <a
            href={URL_STBUPC_CECOM}
            target="_blank"
            rel="noopener noreferrer"
            className="btn min-h-12 w-full bg-naranja text-sm font-bold text-white hover:bg-naranja-hover"
          >
            <ExternalLink size={18} strokeWidth={2} aria-hidden="true" />
            <span>Abrir CECOM en S.T.B.U.P.C.</span>
          </a>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <a
              href={URL_STBUPC_CLAVES}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-salvia min-h-11 flex-1 text-xs font-bold"
            >
              <KeyRound size={16} strokeWidth={2} aria-hidden="true" />
              <span>Consultar claves</span>
            </a>

            {alVerBitacorasHistoricas && (
              <button
                type="button"
                onClick={alVerBitacorasHistoricas}
                className="btn-salvia min-h-11 flex-1 text-xs font-bold"
              >
                <FolderArchive size={16} strokeWidth={2} aria-hidden="true" />
                <span>Ver bitácoras históricas</span>
              </button>
            )}
          </div>
        </div>
      </article>
    </section>
  )
}
