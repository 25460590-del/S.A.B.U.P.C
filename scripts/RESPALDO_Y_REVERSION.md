# Respaldo, Verificación, Restauración y Reversión en Plan Spark (`S.A.B.U.P.C.`)

Guía operativa para respaldar, verificar y restaurar Cloud Firestore sin depender de Cloud Storage ni Plan Blaze (`$0`), y revertir `firestore.rules` en un solo comando usando PowerShell 5.1 (sin `&&` ni `||`).

> **Regla de seguridad (fail-closed):** Nunca guardes llaves de cuenta de servicio (`*serviceAccount*.json`, `*firebase-adminsdk*.json`, `*.pem`, `*.key`) ni archivos de respaldo JSON dentro de `S.A.B.U.P.C.` ni del repositorio hermano `../S.T.B.U.P.C/`. El script valida las rutas reales con `fs.realpathSync` y **aborta (`exit 1`)** si `--out` o `GOOGLE_APPLICATION_CREDENTIALS` apuntan dentro de cualquiera de los dos repositorios. Usa siempre rutas externas (ej. `$env:USERPROFILE\bupc-backups\`).

> **Aviso de privacidad (`LGPDPPSO`):** Los respaldos completos incluyen la subcolección `triage_registros/{id}/privado/datos` con datos personales sensibles de pacientes. **Resguarda los archivos fuera de cualquier repositorio Git, con permisos restringidos (`chmod 0600` en POSIX / ACL restringida en Windows), cifrados en reposo y bajo custodia controlada.** Elimina copias temporales al concluir pruebas o auditorías.

---

## 0. Requisitos previos

- Instalar dependencias de raíz (donde reside `firebase-admin`):
  ```powershell
  npm ci
  ```
- Ejecutar siempre desde la raíz de `S.A.B.U.P.C`.
- **Modo seguro por defecto (fail-closed):** `export` y `restore` exigen `FIRESTORE_EMULATOR_HOST` apuntando estrictamente a loopback (`127.0.0.1`, `localhost` o `[::1]`) con puerto numérico válido (`1–65535`). Si falta emulador o apunta a otro host, el script aborta con `exit 1`.

---

## 1. Respaldo de producción (candado explícito + ruta externa)

Para exportar producción se requieren **todos** los candados:
1. `FIRESTORE_EMULATOR_HOST` vacío/no definido.
2. Bandera `--allow-prod`.
3. Variable de entorno `ALLOW_PROD_EXPORT=true`.
4. `GOOGLE_APPLICATION_CREDENTIALS` apuntando a una llave de cuenta de servicio **fuera** de `S.A.B.U.P.C.` y `../S.T.B.U.P.C/`.
5. `--out` apuntando a una ruta **fuera** de ambos repositorios.

```powershell
$fecha = Get-Date -Format "yyyyMMdd-HHmmss"
$carpetaRespaldo = "$env:USERPROFILE\bupc-backups"
New-Item -ItemType Directory -Force -Path $carpetaRespaldo | Out-Null

$env:FIRESTORE_EMULATOR_HOST = $null
$env:GOOGLE_APPLICATION_CREDENTIALS = "$env:USERPROFILE\bupc-secrets\sabupc-serviceAccount.json"
$env:ALLOW_PROD_EXPORT = "true"

node scripts/respaldo-firestore.mjs export --out "$carpetaRespaldo\sabupc-$fecha.json" --project sabupc-colima --allow-prod

$env:ALLOW_PROD_EXPORT = $null
```

Al finalizar, el script imprime el conteo por colección/subcolección y el hash `SHA-256` de integridad (`payloadSha256` y del archivo). En sistemas POSIX aplica `chmod 0600` al archivo generado.

---

## 2. Verificar integridad sin escribir en Firestore (`verify`)

El subcomando `verify` valida de forma offline (sin conectar ni escribir en Firestore) la estructura del respaldo, los segmentos de colección/documento, los tipos `__bupcType`, los números finitos, el hash `payloadSha256` y los conteos en `metadata`:

```powershell
$archivo = "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json"
node scripts/respaldo-firestore.mjs verify --in $archivo
```

---

## 3. Probar la restauración en emulador local

El emulador no requiere llave de servicio (`GOOGLE_APPLICATION_CREDENTIALS`) ni `--allow-prod`, pero `restore` siempre exige `--confirm-restore` y que `metadata.projectId` coincida con `--project` (usa `--allow-project-mismatch` si restauras un respaldo de `sabupc-colima` en el emulador `demo-sabupc`).

### Opción A: En una sola ejecución aislada (`firebase emulators:exec`)

```powershell
$archivo = "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json"
npx firebase-tools emulators:exec --only firestore --project demo-sabupc "node scripts/respaldo-firestore.mjs restore --in `"$archivo`" --confirm-restore --project demo-sabupc --allow-project-mismatch"
```

### Opción B: Contra un emulador ya encendido en `127.0.0.1:8080`

```powershell
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
$archivo = "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json"

node scripts/respaldo-firestore.mjs restore --in $archivo --confirm-restore --project demo-sabupc --allow-project-mismatch
```

### Restauración de emergencia en producción (triple candado)

El script rechaza escribir en producción salvo que se pasen **todos** los candados (`--allow-prod`, `--confirm-restore`, `ALLOW_PROD_RESTORE=true` y `GOOGLE_APPLICATION_CREDENTIALS` fuera de los repositorios):

```powershell
$env:FIRESTORE_EMULATOR_HOST = $null
$env:GOOGLE_APPLICATION_CREDENTIALS = "$env:USERPROFILE\bupc-secrets\sabupc-serviceAccount.json"
$env:ALLOW_PROD_RESTORE = "true"

node scripts/respaldo-firestore.mjs restore --in "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json" --confirm-restore --allow-prod --project sabupc-colima

$env:ALLOW_PROD_RESTORE = $null
```

---

## 4. Reversión rápida de `firestore.rules` en 1 comando

La etiqueta Git `backup/pre-h1a-rules` conserva la versión previa conocida y estable de `firestore.rules`.

### Restaurar `firestore.rules` localmente desde la etiqueta:

```powershell
git checkout backup/pre-h1a-rules -- firestore.rules
```

### Re-desplegar las reglas revertidas a Firebase (solo fuera de operativo activo):

```powershell
git checkout backup/pre-h1a-rules -- firestore.rules; firebase deploy --only firestore:rules --project sabupc-colima
```
