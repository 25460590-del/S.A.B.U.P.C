# HANDOFF — S.A.B.U.P.C. (Brigada Universitaria de Protección Civil · UdeC)

Registro operativo de hitos, despliegues y estado vigente de la plataforma `S.A.B.U.P.C.` (`https://sabupc-colima.web.app`, proyecto Firebase `sabupc-colima`) y su interoperabilidad con `S.T.B.U.P.C.` (`https://stbupc-colima.web.app`).

---

## Fase 4 — Corte de Consola de Radio Legada, Operadores Externos y Recuperación de Caché (`RFC-03A` + `RFC-03B`)

### 1. `RFC-03A` — Operadores de Radio fuera de TESLA en CECOM *(Desplegado en producción)*
- **Rama integrada:** `v1.2.1-beta` (merge `--no-ff` commit `db61c51`, origen `rfc-03a-operadores-radio-externos` `65c764b`).
- **Firestore Rules desplegadas:** `firebase deploy --only firestore:rules` en `sabupc-colima`.
- **Verificación emulador:** `330/330` pruebas en verde (`reglas.test.js` + `reglas-tesla.test.js`, incluyendo `R03A-T1`..`R03A-T16`).
- **Resumen técnico:**
  - Nuevas funciones `puedeRadioCecom()` (delega en `puedeUsarRadio()`) y `esOperadorRadioCecomDoc(u)`; actualización de `esOperadorRadioValido(uid)` para aceptar usuarios activos con `autorizado_radio == true` (o `Administrador`) de cualquier ayudantía o etapa.
  - Habilitación exclusiva en bloques CECOM y Radio v2 (`tesla_eventos_cecom`, `…/turnos`, `canales_radio` v2, `bitacora_radio_registros` v2, lectura en `tesla_operadores_radio` y `tesla_config/app`).
  - Colecciones exclusivas de TESLA (`unidades`, `hitos`, `tesla_plantillas_unidades`, `triage_*`, inventario TESLA, `equipos_turno`, `asistencias_personal`) y `puedeRadioTesla()` permanecen intactas.

### 2. `F4-STB` — Adecuación en `S.T.B.U.P.C.` *(En producción)*
- **Commit en producción (`main`):** `5f53d0e`.
- **Suite Vitest:** `215/215` en verde.
- **Acceso desde `S.A.B.U.P.C.`:** operadores de radio externos ingresan con su misma cuenta a `https://stbupc-colima.web.app/cecom` y `https://stbupc-colima.web.app/claves`.

### 3. `RFC-03B` — Corte de Consola Legada y Recuperación Local de Caché en `S.A.B.U.P.C.` *(En validación preview `rfc03b`)*
- **Rama de trabajo:** `rfc-03b-corte-radio-frontend` (desde `v1.2.1-beta` `db61c51`).
- **Lote `RFC-03B-P1` (Corte de consola legada y pantalla puente):**
  - Creados `frontend/src/pages/RadioTrasladadaPage.tsx` (pantalla puente única hacia `/cecom`, `/claves` y bitácoras históricas), `frontend/src/lib/radioVisibilidad.ts` y `frontend/tests/radioVisibilidad.test.ts`.
  - Actualizado `frontend/src/pages/PanelActivoPage.tsx`: conserva destino `'radio'`, renombra entrada lateral/drawer a `Radio · S.T.B.U.P.C.` (`ExternalLink`), elimina el layout `h-[100dvh] overflow-hidden` y retira `"Radio"` de la barra móvil inferior.
  - Retirados `RadioConsolePage.tsx`, `RebacePanel.tsx`, `useWakeLock.ts` y funciones de escritura legada sin consumidores en `radioService.ts` (se conservan las lecturas históricas, `exportarBitacoraCsvLocal`, caché ReBaCE y `poblarCatalogoRebace`).
- **Lote `RFC-03B-P2` (Recuperación local de caché y rescate CSP-safe):**
  - Creado `frontend/src/lib/recuperacionCache.ts` (`limpiarCacheYRecargar`) con las 4 guardias obligatorias (anti-reentrada, protección de escrituras pendientes offline, tolerancia a fallos + limpieza selectiva de `sabupc_rebace_version_v1`/`sabupc_*` preservando `sabupc-tema` + recarga obligatoria tras `terminate(db)`, y compatibilidad en entornos sin SW/CacheStorage) + `frontend/tests/recuperacionCache.test.ts`.
  - Integrado flujo `"Reparar app"` mediante `frontend/src/components/RepararAppModal.tsx` en `PanelActivoPage.tsx` (barra lateral y drawer móvil) y `BarraEstado.tsx`, más enlace directo a `/reparar.html` en `LoginPage.tsx`.
  - Creada página estática de rescate independiente `frontend/public/reparar.html` + `frontend/public/reparar.js` + `frontend/public/reparar.css` (100 % compatible con la CSP de `SEC-1`: 0 `<script>` inline, 0 `onclick=`, 0 `<style>` inline, 0 CDNs externos) y excluida de Workbox (`globIgnores` + `navigateFallbackDenylist`) en `frontend/vite.config.ts`.
- **Pendiente de cierre tras validación en navegador del canal preview `rfc03b`:** commit en `rfc-03b-corte-radio-frontend`, merge `--no-ff` a `v1.2.1-beta`, `git push origin v1.2.1-beta` y deploy de hosting `live` (`sabupc-colima`).
