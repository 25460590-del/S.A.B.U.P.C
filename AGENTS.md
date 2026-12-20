# AGENTS.md — `S.A.B.U.P.C.` (Brigada Universitaria de Protección Civil · UdeC)

- **Ecosistema compartido:** Proyecto Firebase **`sabupc-colima`** (Plan Spark `$0`: cero Functions, cero Storage, cero App Hosting). Comparte proyecto y reglas de seguridad con `../S.T.B.U.P.C`.
- **TRAMPA CRÍTICA (Legacy v1.0):** La aplicación compilada y publicada en `https://sabupc-colima.web.app` vive **EXCLUSIVAMENTE en `frontend/`** (`firebase.json` publica `frontend/dist`).
  - **PROHIBIDO editar** `src/`, `index.html`, `package.json`, `vite.config.js` o `DESING.md` en la raíz del repositorio.
  - Todo desarrollo de UI/lógica va en `frontend/src/` y `frontend/tests/`.
- **Reglas compartidas (`firestore.rules`):** Un solo archivo `firestore.rules` en esta raíz gobierna **ambos sistemas** (`S.A.B.U.P.C.` y `S.T.B.U.P.C.`).
  - Mantener paridad con `frontend/src/lib/permisos.ts` y con `../S.T.B.U.P.C/src/shared-contracts/`.
  - **Compuerta obligatoria:** ejecutar las **`396` pruebas de emulador** en `firestore-tests/` (`reglas.test.js`, `reglas-tesla.test.js`, `contrato-stbupc-rfc06b.test.js`) con 100 % en verde antes de `firebase deploy --only firestore:rules`.
- **Seguridad e Identidad:** Imágenes WebP Base64 (`fotos_perfiles`, `evidencias_equipos`), `ADR-02` (`<= 20 get()`), `SEC-1` CSP, `SEC-2` anti-fórmulas Excel, `Montserrat`, `#2E5A27`, máx. 1 CTA `#F06514`, `#0B120E`, cero `bg-gradient-*`, cero `backdrop-blur`, QR y logo BUPC sobre `#FFFFFF`.
- **Verificación frontend (Windows PowerShell 5.1, usar `;` no `&&`):** `cd frontend; npm run lint; npm run build; cd ..`.
- **Despliegue seguro (nunca con operativo activo):** `firestore:indexes` (esperar `Enabled`) → `firestore:rules` → `hosting`.
- **Plugin compartido:** Reglas detalladas, skills, agentes y hooks viven en `../bupc-antigravity-plugin/` (`bupc-ecosistema`).
