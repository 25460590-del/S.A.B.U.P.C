# Respaldo, Restauración y Reversión en Plan Spark (`S.A.B.U.P.C.`)

Guía operativa para respaldar/restaurar Cloud Firestore sin depender de Cloud Storage ni Plan Blaze (`$0`), y revertir `firestore.rules` en un solo comando usando PowerShell 5.1 (sin `&&` ni `||`).

> **Regla de seguridad:** Nunca guardes llaves de cuenta de servicio (`*serviceAccount*.json`, `*firebase-adminsdk*.json`) ni archivos de respaldo JSON dentro del repositorio. Usa siempre rutas externas (ej. `$env:USERPROFILE\bupc-backups\`).

---

## 1. Respaldo de producción (fuera del repositorio)

Requisitos previos:
- Tener la llave de cuenta de servicio en una ruta externa (ej. `$env:USERPROFILE\bupc-secrets\sabupc-serviceAccount.json`).
- Ejecutar desde la raíz de `S.A.B.U.P.C`.

```powershell
$fecha = Get-Date -Format "yyyyMMdd-HHmmss"
$carpetaRespaldo = "$env:USERPROFILE\bupc-backups"
New-Item -ItemType Directory -Force -Path $carpetaRespaldo | Out-Null

$env:FIRESTORE_EMULATOR_HOST = $null
$env:GOOGLE_APPLICATION_CREDENTIALS = "$env:USERPROFILE\bupc-secrets\sabupc-serviceAccount.json"

node scripts/respaldo-firestore.mjs export --out "$carpetaRespaldo\sabupc-$fecha.json" --project sabupc-colima
```

Al finalizar, el script imprime el conteo por colección/subcolección y el hash `SHA-256` de integridad (`payloadSha256` y del archivo).

---

## 2. Probar la restauración en emulador local

El emulador no requiere llave de servicio (`GOOGLE_APPLICATION_CREDENTIALS`).

### Opción A: En una sola ejecución aislada (`firebase emulators:exec`)

```powershell
$archivo = "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json"
npx firebase-tools emulators:exec --only firestore --project demo-sabupc "node scripts/respaldo-firestore.mjs restore --in `"$archivo`" --confirm-restore --project demo-sabupc"
```

### Opción B: Contra un emulador ya encendido en `127.0.0.1:8080`

```powershell
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
$archivo = "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json"

node scripts/respaldo-firestore.mjs restore --in $archivo --confirm-restore --project demo-sabupc
```

### Restauración de emergencia en producción (doble seguro)

El script rechaza escribir en producción salvo que se pasen **ambos** candados (`--confirm-restore` y `ALLOW_PROD_RESTORE=true`):

```powershell
$env:FIRESTORE_EMULATOR_HOST = $null
$env:GOOGLE_APPLICATION_CREDENTIALS = "$env:USERPROFILE\bupc-secrets\sabupc-serviceAccount.json"
$env:ALLOW_PROD_RESTORE = "true"

node scripts/respaldo-firestore.mjs restore --in "$env:USERPROFILE\bupc-backups\sabupc-YYYYMMDD-HHmmss.json" --confirm-restore --project sabupc-colima

$env:ALLOW_PROD_RESTORE = $null
```

---

## 3. Reversión rápida de `firestore.rules` en 1 comando

La etiqueta Git `backup/pre-h1a-rules` conserva la versión previa conocida y estable de `firestore.rules`.

### Restaurar `firestore.rules` localmente desde la etiqueta:

```powershell
git checkout backup/pre-h1a-rules -- firestore.rules
```

### Re-desplegar las reglas revertidas a Firebase (solo fuera de operativo activo):

```powershell
git checkout backup/pre-h1a-rules -- firestore.rules; firebase deploy --only firestore:rules --project sabupc-colima
```
