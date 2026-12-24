#!/usr/bin/env node
/**
 * S.A.B.U.P.C. — Script local de respaldo, verificacion y restauracion de Firestore (Plan Spark $0).
 *
 * Node ESM puro sobre `firebase-admin`. No forma parte del frontend ni requiere
 * Cloud Functions, Cloud Storage ni plan Blaze.
 *
 * Subcomandos:
 *   node scripts/respaldo-firestore.mjs export --out <ruta-json> [--project <id>] [--allow-prod]
 *   node scripts/respaldo-firestore.mjs verify --in <ruta-json>
 *   node scripts/respaldo-firestore.mjs restore --in <ruta-json> --confirm-restore [--project <id>] [--allow-prod] [--allow-project-mismatch]
 *
 * Seguridad (fail-closed por defecto):
 *   - Por defecto exige FIRESTORE_EMULATOR_HOST apuntando estrictamente a loopback
 *     (127.0.0.1, localhost o [::1]) con puerto numerico valido (1-65535).
 *   - En produccion (sin emulador):
 *       * `export` exige `--allow-prod` + `ALLOW_PROD_EXPORT=true` + GOOGLE_APPLICATION_CREDENTIALS.
 *       * `restore` exige `--allow-prod` + `ALLOW_PROD_RESTORE=true` + `--confirm-restore` + GOOGLE_APPLICATION_CREDENTIALS.
 *   - Prohibido guardar respaldos (`--out`) o credenciales (`GOOGLE_APPLICATION_CREDENTIALS`)
 *     dentro de S.A.B.U.P.C. o del repositorio hermano ../S.T.B.U.P.C/.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { DocumentReference, GeoPoint, getFirestore, Timestamp } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SIBLING_STBUPC_ROOT = path.resolve(REPO_ROOT, '..', 'S.T.B.U.P.C');

const SCHEMA_VERSION = 1;
const BACKUP_FORMAT = 'sabupc-firestore-backup';
const TYPE_TAG = '__bupcType';
const MAX_WRITES_PER_BATCH = 400;

function compareCodePoint(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function resolveRealPath(targetPath) {
  const absPath = path.resolve(targetPath);
  const missingSegments = [];
  let cursor = absPath;

  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      break;
    }
    missingSegments.unshift(path.basename(cursor));
    cursor = parent;
  }

  const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
  return missingSegments.length > 0 ? path.join(realBase, ...missingSegments) : realBase;
}

function getForbiddenRepoRoots() {
  const roots = [fs.realpathSync(REPO_ROOT)];
  if (fs.existsSync(SIBLING_STBUPC_ROOT)) {
    roots.push(fs.realpathSync(SIBLING_STBUPC_ROOT));
  }
  return roots;
}

function isPathInsideDir(targetRealPath, dirRealPath) {
  const targetNorm = process.platform === 'win32' ? targetRealPath.toLowerCase() : targetRealPath;
  const dirNorm = process.platform === 'win32' ? dirRealPath.toLowerCase() : dirRealPath;
  const rel = path.relative(dirNorm, targetNorm);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function assertPathOutsideRepos(targetPath, label) {
  const absTarget = path.resolve(targetPath);
  const realParent = resolveRealPath(path.dirname(absTarget));
  const realTarget = path.join(realParent, path.basename(absTarget));
  const forbiddenRoots = getForbiddenRepoRoots();

  for (const repoRoot of forbiddenRoots) {
    if (isPathInsideDir(realTarget, repoRoot) || isPathInsideDir(realParent, repoRoot)) {
      throw new Error(
        `Bloqueado por seguridad: ${label} apunta dentro de un repositorio (${realTarget}). Usa una ruta externa fuera de S.A.B.U.P.C. y S.T.B.U.P.C.`,
      );
    }
  }
  return realTarget;
}

function parseLoopbackEmulatorHost(rawHost) {
  const trimmed = (rawHost ?? '').trim();
  if (!trimmed) {
    return null;
  }
  const match = /^(127\.0\.0\.1|localhost|\[::1\]):([1-9][0-9]{0,4})$/i.exec(trimmed);
  if (!match) {
    throw new Error(
      `FIRESTORE_EMULATOR_HOST invalido o fuera de loopback: '${trimmed}'. Solo se permite 127.0.0.1, localhost o [::1] con puerto 1-65535.`,
    );
  }
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `Puerto invalido en FIRESTORE_EMULATOR_HOST: '${trimmed}'. Debe estar entre 1 y 65535.`,
    );
  }
  return `${match[1].toLowerCase()}:${port}`;
}

function assertValidSegment(segment, kind, contextPath) {
  if (typeof segment !== 'string' || segment.length === 0) {
    throw new Error(`Segmento ${kind} vacio o invalido en '${contextPath}'.`);
  }
  if (
    segment.includes('/') ||
    segment.includes('\0') ||
    segment === '.' ||
    segment.includes('..') ||
    segment === '__name__'
  ) {
    throw new Error(
      `Segmento ${kind} prohibido ('${segment}') en '${contextPath}'. No se permiten '/', '..', '.' ni '__name__'.`,
    );
  }
}

function assertValidDocumentPath(docPath, contextPath) {
  if (typeof docPath !== 'string' || !docPath.trim()) {
    throw new Error(`Ruta de documento invalida en '${contextPath}'.`);
  }
  const segments = docPath.split('/');
  if (segments.length < 2 || segments.length % 2 !== 0) {
    throw new Error(
      `Ruta de DocumentReference invalida ('${docPath}') en '${contextPath}': debe tener numero par de segmentos.`,
    );
  }
  for (let i = 0; i < segments.length; i += 1) {
    assertValidSegment(segments[i], i % 2 === 0 ? 'colId' : 'docId', `${contextPath} -> ${docPath}`);
  }
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function canonicalStringify(value) {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`Numero no finito no permitido en respaldo: ${String(value)}`);
  }
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalStringify(item)).join(',') + ']';
  }
  const keys = Object.keys(value).sort(compareCodePoint);
  const entries = [];
  for (const key of keys) {
    if (value[key] === undefined) continue;
    entries.push(`${JSON.stringify(key)}:${canonicalStringify(value[key])}`);
  }
  return '{' + entries.join(',') + '}';
}

function serializeValue(value, contextPath = 'root') {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Valor numerico no finito (${String(value)}) en '${contextPath}'.`);
    }
    return value;
  }
  if (value instanceof Timestamp) {
    if (!Number.isFinite(value.seconds) || !Number.isFinite(value.nanoseconds)) {
      throw new Error(`Timestamp no finito en '${contextPath}'.`);
    }
    return {
      [TYPE_TAG]: 'Timestamp',
      seconds: value.seconds,
      nanoseconds: value.nanoseconds,
    };
  }
  if (value instanceof GeoPoint) {
    if (!Number.isFinite(value.latitude) || !Number.isFinite(value.longitude)) {
      throw new Error(`GeoPoint no finito en '${contextPath}'.`);
    }
    return {
      [TYPE_TAG]: 'GeoPoint',
      latitude: value.latitude,
      longitude: value.longitude,
    };
  }
  if (value instanceof DocumentReference) {
    assertValidDocumentPath(value.path, contextPath);
    return {
      [TYPE_TAG]: 'DocumentReference',
      path: value.path,
    };
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return {
      [TYPE_TAG]: 'Bytes',
      base64: Buffer.from(value).toString('base64'),
    };
  }
  if (typeof value === 'object' && typeof value.toBase64 === 'function') {
    return {
      [TYPE_TAG]: 'Bytes',
      base64: value.toBase64(),
    };
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) {
      throw new Error(`Date invalido en '${contextPath}'.`);
    }
    const ts = Timestamp.fromDate(value);
    return {
      [TYPE_TAG]: 'Timestamp',
      seconds: ts.seconds,
      nanoseconds: ts.nanoseconds,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) => serializeValue(item, `${contextPath}[${idx}]`));
  }
  if (typeof value === 'object') {
    const sorted = {};
    const keys = Object.keys(value).sort(compareCodePoint);
    for (const key of keys) {
      if (value[key] === undefined) continue;
      sorted[key] = serializeValue(value[key], `${contextPath}.${key}`);
    }
    return sorted;
  }
  return value;
}

function validateAndDeserializeValue(value, db, contextPath = 'root') {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Valor numerico no finito (${String(value)}) en '${contextPath}'.`);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) => validateAndDeserializeValue(item, db, `${contextPath}[${idx}]`));
  }
  if (typeof value === 'object') {
    if (Object.prototype.hasOwnProperty.call(value, TYPE_TAG)) {
      const kind = value[TYPE_TAG];
      if (kind === 'Timestamp') {
        if (
          typeof value.seconds !== 'number' ||
          typeof value.nanoseconds !== 'number' ||
          !Number.isFinite(value.seconds) ||
          !Number.isFinite(value.nanoseconds) ||
          !Number.isInteger(value.seconds) ||
          !Number.isInteger(value.nanoseconds)
        ) {
          throw new Error(`Envoltorio Timestamp invalido en '${contextPath}': ${JSON.stringify(value)}`);
        }
        return db ? new Timestamp(value.seconds, value.nanoseconds) : value;
      }
      if (kind === 'GeoPoint') {
        if (
          typeof value.latitude !== 'number' ||
          typeof value.longitude !== 'number' ||
          !Number.isFinite(value.latitude) ||
          !Number.isFinite(value.longitude) ||
          value.latitude < -90 ||
          value.latitude > 90 ||
          value.longitude < -180 ||
          value.longitude > 180
        ) {
          throw new Error(`Envoltorio GeoPoint invalido en '${contextPath}': ${JSON.stringify(value)}`);
        }
        return db ? new GeoPoint(value.latitude, value.longitude) : value;
      }
      if (kind === 'DocumentReference') {
        assertValidDocumentPath(value.path, contextPath);
        return db ? db.doc(value.path) : value;
      }
      if (kind === 'Bytes') {
        if (typeof value.base64 !== 'string') {
          throw new Error(`Envoltorio Bytes invalido en '${contextPath}': ${JSON.stringify(value)}`);
        }
        return db ? Buffer.from(value.base64, 'base64') : value;
      }
      throw new Error(`Tipo envoltorio no soportado en '${contextPath}': ${String(kind)}`);
    }

    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = validateAndDeserializeValue(val, db, `${contextPath}.${key}`);
    }
    return out;
  }
  return value;
}

function parseArgs(argv) {
  const command = argv[0];
  if (!command || command === '--help' || command === '-h') {
    return { command: 'help' };
  }
  if (command !== 'export' && command !== 'restore' && command !== 'verify') {
    throw new Error(`Subcomando no reconocido: '${command}'. Usa 'export', 'verify' o 'restore'.`);
  }

  const opts = {
    command,
    outPath: '',
    inPath: '',
    projectId: '',
    confirmRestore: false,
    allowProd: false,
    allowProjectMismatch: false,
  };

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      opts.outPath = argv[++i] ?? '';
    } else if (arg.startsWith('--out=')) {
      opts.outPath = arg.slice('--out='.length);
    } else if (arg === '--in') {
      opts.inPath = argv[++i] ?? '';
    } else if (arg.startsWith('--in=')) {
      opts.inPath = arg.slice('--in='.length);
    } else if (arg === '--project') {
      opts.projectId = argv[++i] ?? '';
    } else if (arg.startsWith('--project=')) {
      opts.projectId = arg.slice('--project='.length);
    } else if (arg === '--confirm-restore') {
      opts.confirmRestore = true;
    } else if (arg === '--allow-prod') {
      opts.allowProd = true;
    } else if (arg === '--allow-project-mismatch') {
      opts.allowProjectMismatch = true;
    } else if (arg === '--help' || arg === '-h') {
      return { command: 'help' };
    } else {
      throw new Error(`Argumento no reconocido: '${arg}'.`);
    }
  }

  return opts;
}

function printUsage() {
  console.log(`Uso:
  node scripts/respaldo-firestore.mjs export --out <ruta-archivo.json> [--project <id>] [--allow-prod]
  node scripts/respaldo-firestore.mjs verify --in <ruta-archivo.json>
  node scripts/respaldo-firestore.mjs restore --in <ruta-archivo.json> --confirm-restore [--project <id>] [--allow-prod] [--allow-project-mismatch]

Seguridad fail-closed:
  - Por defecto exige FIRESTORE_EMULATOR_HOST en loopback (127.0.0.1, localhost o [::1]:1-65535).
  - Produccion export:  --allow-prod + ALLOW_PROD_EXPORT=true + GOOGLE_APPLICATION_CREDENTIALS (fuera de repos).
  - Produccion restore: --allow-prod + ALLOW_PROD_RESTORE=true + --confirm-restore + GOOGLE_APPLICATION_CREDENTIALS (fuera de repos).
  - --out y GOOGLE_APPLICATION_CREDENTIALS nunca pueden residir dentro de S.A.B.U.P.C. ni ../S.T.B.U.P.C/.`);
}

function initFirestoreAdmin({ cliProjectId, mode, allowProd }) {
  const rawEmulatorHost = (process.env.FIRESTORE_EMULATOR_HOST ?? '').trim();
  const emulatorHost = parseLoopbackEmulatorHost(rawEmulatorHost);
  const isEmulator = emulatorHost !== null;

  let serviceAccount = null;
  if (!isEmulator) {
    if (mode === 'export') {
      if (!allowProd || process.env.ALLOW_PROD_EXPORT !== 'true') {
        throw new Error(
          'Exportacion en PRODUCCION bloqueada (fail-closed): define FIRESTORE_EMULATOR_HOST en loopback (127.0.0.1/localhost/[::1]:puerto), o pasa --allow-prod junto con ALLOW_PROD_EXPORT=true.',
        );
      }
    } else if (mode === 'restore') {
      if (!allowProd || process.env.ALLOW_PROD_RESTORE !== 'true') {
        throw new Error(
          'Restauracion en PRODUCCION bloqueada (fail-closed): define FIRESTORE_EMULATOR_HOST en loopback (127.0.0.1/localhost/[::1]:puerto), o pasa --allow-prod junto con ALLOW_PROD_RESTORE=true y --confirm-restore.',
        );
      }
    }

    const credPathRaw = (process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '').trim();
    if (!credPathRaw) {
      throw new Error(
        'Falta GOOGLE_APPLICATION_CREDENTIALS para conectar a produccion.',
      );
    }
    const resolvedCredPath = assertPathOutsideRepos(credPathRaw, 'GOOGLE_APPLICATION_CREDENTIALS');
    if (!fs.existsSync(resolvedCredPath)) {
      throw new Error(`No existe el archivo de credenciales: ${resolvedCredPath}`);
    }
    serviceAccount = JSON.parse(fs.readFileSync(resolvedCredPath, 'utf8'));
  }

  const projectId =
    cliProjectId.trim() ||
    (process.env.GCLOUD_PROJECT ?? '').trim() ||
    (process.env.FIREBASE_PROJECT_ID ?? '').trim() ||
    (typeof serviceAccount?.project_id === 'string' ? serviceAccount.project_id.trim() : '') ||
    (isEmulator ? 'demo-sabupc' : 'sabupc-colima');

  if (getApps().length === 0) {
    if (isEmulator) {
      initializeApp({ projectId });
    } else {
      initializeApp({ credential: cert(serviceAccount), projectId });
    }
  }

  return { db: getFirestore(), isEmulator, emulatorHost, projectId };
}

async function exportCollectionRecursive(collectionRef, countsByCollection) {
  assertValidSegment(collectionRef.id, 'colId', collectionRef.path);
  const docRefs = await collectionRef.listDocuments();
  docRefs.sort((a, b) => compareCodePoint(a.id, b.id));

  const docsOut = {};
  let existingCount = 0;

  for (const docRef of docRefs) {
    assertValidSegment(docRef.id, 'docId', docRef.path);
    const docSnap = await docRef.get();
    const subCollections = await docRef.listCollections();
    subCollections.sort((a, b) => compareCodePoint(a.id, b.id));

    const subOut = {};
    for (const subCol of subCollections) {
      const subData = await exportCollectionRecursive(subCol, countsByCollection);
      if (Object.keys(subData).length > 0) {
        subOut[subCol.id] = subData;
      }
    }

    if (docSnap.exists) {
      existingCount += 1;
      docsOut[docRef.id] = {
        exists: true,
        fields: serializeValue(docSnap.data(), docRef.path),
        subcollections: subOut,
      };
    } else if (Object.keys(subOut).length > 0) {
      docsOut[docRef.id] = {
        exists: false,
        fields: null,
        subcollections: subOut,
      };
    }
  }

  if (existingCount > 0 || Object.keys(docsOut).length > 0) {
    countsByCollection[collectionRef.path] = existingCount;
  }

  return docsOut;
}

async function runExport(opts) {
  if (!opts.outPath.trim()) {
    throw new Error('Falta el argumento obligatorio --out <ruta-archivo.json>.');
  }

  const resolvedOut = assertPathOutsideRepos(opts.outPath, '--out');

  const { db, isEmulator, emulatorHost, projectId } = initFirestoreAdmin({
    cliProjectId: opts.projectId,
    mode: 'export',
    allowProd: opts.allowProd,
  });

  const rootCollections = await db.listCollections();
  rootCollections.sort((a, b) => compareCodePoint(a.id, b.id));

  const countsByCollection = {};
  const data = {};

  for (const colRef of rootCollections) {
    const colData = await exportCollectionRecursive(colRef, countsByCollection);
    if (Object.keys(colData).length > 0) {
      data[colRef.id] = colData;
    }
  }

  const sortedCounts = {};
  let totalDocuments = 0;
  for (const colPath of Object.keys(countsByCollection).sort(compareCodePoint)) {
    sortedCounts[colPath] = countsByCollection[colPath];
    totalDocuments += countsByCollection[colPath];
  }

  const canonicalData = canonicalStringify(data);
  const payloadSha256 = sha256Hex(canonicalData);

  const backupObject = {
    schemaVersion: SCHEMA_VERSION,
    format: BACKUP_FORMAT,
    metadata: {
      exportedAt: new Date().toISOString(),
      projectId,
      source: isEmulator ? `emulator (${emulatorHost})` : 'production',
      totalCollections: Object.keys(sortedCounts).length,
      totalDocuments,
      countsByCollection: sortedCounts,
    },
    integrity: {
      algorithm: 'sha256',
      payloadSha256,
    },
    data,
  };

  const jsonContent = JSON.stringify(backupObject, null, 2) + '\n';
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, jsonContent, { encoding: 'utf8', mode: 0o600 });
  if (process.platform !== 'win32') {
    fs.chmodSync(resolvedOut, 0o600);
  }

  const fileSha256 = sha256Hex(jsonContent);

  console.log('=================================================================');
  console.log('S.A.B.U.P.C. · Respaldo Firestore completado');
  console.log(`Origen:         ${backupObject.metadata.source} · proyecto=${projectId}`);
  console.log(`Archivo:        ${resolvedOut}`);
  console.log(`Colecciones:    ${backupObject.metadata.totalCollections}`);
  console.log(`Documentos:     ${totalDocuments}`);
  console.log(`SHA-256 datos:  ${payloadSha256}`);
  console.log(`SHA-256 archivo:${fileSha256}`);
  console.log('-----------------------------------------------------------------');
  if (Object.keys(sortedCounts).length === 0) {
    console.log('  (Base de datos vacia: 0 colecciones)');
  } else {
    for (const [colPath, count] of Object.entries(sortedCounts)) {
      console.log(`  - ${colPath}: ${count} doc(s)`);
    }
  }
  console.log('=================================================================');
}

function validateBackupPayload(rawJson) {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw new Error('El archivo de respaldo no es un objeto JSON valido.');
  }
  if (rawJson.format !== BACKUP_FORMAT) {
    throw new Error(
      `Formato de respaldo invalido: esperado '${BACKUP_FORMAT}', recibido '${String(rawJson.format)}'.`,
    );
  }
  if (rawJson.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `Version de esquema no soportada: esperada ${SCHEMA_VERSION}, recibida ${String(rawJson.schemaVersion)}.`,
    );
  }
  if (!rawJson.metadata || typeof rawJson.metadata !== 'object' || Array.isArray(rawJson.metadata)) {
    throw new Error('El respaldo no contiene una seccion "metadata" valida.');
  }
  if (!rawJson.data || typeof rawJson.data !== 'object' || Array.isArray(rawJson.data)) {
    throw new Error('El respaldo no contiene una seccion "data" valida.');
  }
  const expectedHash = rawJson.integrity?.payloadSha256;
  if (typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
    throw new Error('El respaldo no contiene un hash integrity.payloadSha256 valido.');
  }
  const actualHash = sha256Hex(canonicalStringify(rawJson.data));
  if (actualHash !== expectedHash.toLowerCase()) {
    throw new Error(
      `Integridad comprometida: SHA-256 calculado (${actualHash}) != esperado (${expectedHash}). Operacion abortada.`,
    );
  }
  return actualHash;
}

function walkBackupTree(collectionMap, parentPath, db, ops, countsByCollection) {
  const colIds = Object.keys(collectionMap).sort(compareCodePoint);
  for (const colId of colIds) {
    const colPath = parentPath ? `${parentPath}/${colId}` : colId;
    assertValidSegment(colId, 'colId', colPath);

    const docsMap = collectionMap[colId];
    if (!docsMap || typeof docsMap !== 'object' || Array.isArray(docsMap)) {
      throw new Error(`Coleccion invalida en respaldo: ${colPath}`);
    }

    const docIds = Object.keys(docsMap).sort(compareCodePoint);
    if (docIds.length > 0 && !Object.prototype.hasOwnProperty.call(countsByCollection, colPath)) {
      countsByCollection[colPath] = 0;
    }

    for (const docId of docIds) {
      const docPath = `${colPath}/${docId}`;
      assertValidSegment(docId, 'docId', docPath);

      const entry = docsMap[docId];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error(`Documento invalido en respaldo: ${docPath}`);
      }

      if (entry.exists !== false) {
        if (!entry.fields || typeof entry.fields !== 'object' || Array.isArray(entry.fields)) {
          throw new Error(`Campos invalidos en documento: ${docPath}`);
        }
        const restoredFields = validateAndDeserializeValue(entry.fields, db, docPath);
        if (db && ops) {
          ops.push({
            docPath,
            ref: db.doc(docPath),
            data: restoredFields,
          });
        }
        countsByCollection[colPath] = (countsByCollection[colPath] ?? 0) + 1;
      }

      if (entry.subcollections !== undefined) {
        if (!entry.subcollections || typeof entry.subcollections !== 'object' || Array.isArray(entry.subcollections)) {
          throw new Error(`Subcolecciones invalidas en documento: ${docPath}`);
        }
        walkBackupTree(entry.subcollections, docPath, db, ops, countsByCollection);
      }
    }
  }
}

function verifyMetadataCounts(parsed, countsByCollection) {
  const sortedCounts = {};
  let totalDocuments = 0;
  for (const colPath of Object.keys(countsByCollection).sort(compareCodePoint)) {
    sortedCounts[colPath] = countsByCollection[colPath];
    totalDocuments += countsByCollection[colPath];
  }
  const totalCollections = Object.keys(sortedCounts).length;

  const meta = parsed.metadata;
  if (typeof meta.totalDocuments === 'number' && meta.totalDocuments !== totalDocuments) {
    throw new Error(
      `Conteo de documentos inconsistente: metadata.totalDocuments=${meta.totalDocuments}, real=${totalDocuments}.`,
    );
  }
  if (typeof meta.totalCollections === 'number' && meta.totalCollections !== totalCollections) {
    throw new Error(
      `Conteo de colecciones inconsistente: metadata.totalCollections=${meta.totalCollections}, real=${totalCollections}.`,
    );
  }
  if (meta.countsByCollection && typeof meta.countsByCollection === 'object' && !Array.isArray(meta.countsByCollection)) {
    const metaKeys = Object.keys(meta.countsByCollection).sort(compareCodePoint);
    const actualKeys = Object.keys(sortedCounts);
    if (
      metaKeys.length !== actualKeys.length ||
      metaKeys.some((k, idx) => k !== actualKeys[idx] || meta.countsByCollection[k] !== sortedCounts[k])
    ) {
      throw new Error('Conteo metadata.countsByCollection no coincide con los datos del respaldo.');
    }
  }

  return { sortedCounts, totalCollections, totalDocuments };
}

function readBackupFile(inPath) {
  if (!inPath.trim()) {
    throw new Error('Falta el argumento obligatorio --in <ruta-archivo.json>.');
  }
  const resolvedIn = resolveRealPath(inPath);
  if (!fs.existsSync(resolvedIn)) {
    throw new Error(`No existe el archivo de respaldo: ${resolvedIn}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resolvedIn, 'utf8'));
  } catch (err) {
    throw new Error(`No se pudo parsear el JSON de respaldo: ${err instanceof Error ? err.message : err}`);
  }
  return { resolvedIn, parsed };
}

async function runVerify(opts) {
  const { resolvedIn, parsed } = readBackupFile(opts.inPath);
  const verifiedHash = validateBackupPayload(parsed);

  const countsByCollection = {};
  walkBackupTree(parsed.data, '', null, null, countsByCollection);
  const { sortedCounts, totalCollections, totalDocuments } = verifyMetadataCounts(parsed, countsByCollection);

  console.log('=================================================================');
  console.log('S.A.B.U.P.C. · Verificacion de respaldo OK');
  console.log(`Archivo:        ${resolvedIn}`);
  console.log(`Proyecto:       ${parsed.metadata.projectId ?? '(sin definir)'}`);
  console.log(`Colecciones:    ${totalCollections}`);
  console.log(`Documentos:     ${totalDocuments}`);
  console.log(`SHA-256 OK:     ${verifiedHash}`);
  console.log('-----------------------------------------------------------------');
  if (totalCollections === 0) {
    console.log('  (Respaldo vacio: 0 colecciones)');
  } else {
    for (const [colPath, count] of Object.entries(sortedCounts)) {
      console.log(`  - ${colPath}: ${count} doc(s)`);
    }
  }
  console.log('=================================================================');
}

async function runRestore(opts) {
  if (!opts.inPath.trim()) {
    throw new Error('Falta el argumento obligatorio --in <ruta-archivo.json>.');
  }

  // Compuerta 1: confirmacion explicita obligatoria en cualquier entorno
  if (!opts.confirmRestore) {
    throw new Error(
      'Restauracion bloqueada: debes pasar la bandera explicita --confirm-restore para escribir en Firestore.',
    );
  }

  // Compuerta 2: fail-closed por defecto (emulador loopback o --allow-prod + ALLOW_PROD_RESTORE=true)
  const { db, isEmulator, emulatorHost, projectId } = initFirestoreAdmin({
    cliProjectId: opts.projectId,
    mode: 'restore',
    allowProd: opts.allowProd,
  });

  const { resolvedIn, parsed } = readBackupFile(opts.inPath);
  const verifiedHash = validateBackupPayload(parsed);

  // Compuerta 3: coincidencia de projectId salvo --allow-project-mismatch
  const backupProjectId =
    typeof parsed.metadata?.projectId === 'string' ? parsed.metadata.projectId.trim() : '';
  if (!opts.allowProjectMismatch && (!backupProjectId || backupProjectId !== projectId)) {
    throw new Error(
      `Proyecto de respaldo ('${backupProjectId || '(sin definir)'}') no coincide con destino ('${projectId}'). Usa --allow-project-mismatch para confirmar restauracion entre proyectos.`,
    );
  }

  const ops = [];
  const countsByCollection = {};
  walkBackupTree(parsed.data, '', db, ops, countsByCollection);
  const { sortedCounts } = verifyMetadataCounts(parsed, countsByCollection);

  const totalBatches = Math.ceil(ops.length / MAX_WRITES_PER_BATCH);
  for (let i = 0; i < ops.length; i += MAX_WRITES_PER_BATCH) {
    const chunk = ops.slice(i, i + MAX_WRITES_PER_BATCH);
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(op.ref, op.data);
    }
    await batch.commit();
  }

  console.log('=================================================================');
  console.log('S.A.B.U.P.C. · Restauracion Firestore completada');
  console.log(
    `Destino:        ${isEmulator ? `emulator (${emulatorHost})` : 'PRODUCCION'} · proyecto=${projectId}`,
  );
  console.log(`Archivo:        ${resolvedIn}`);
  console.log(`SHA-256 OK:     ${verifiedHash}`);
  console.log(`Lotes escritos: ${totalBatches} (max ${MAX_WRITES_PER_BATCH} ops/lote)`);
  console.log(`Documentos:     ${ops.length}`);
  console.log('-----------------------------------------------------------------');
  for (const [colPath, count] of Object.entries(sortedCounts)) {
    console.log(`  - ${colPath}: ${count} doc(s)`);
  }
  console.log('=================================================================');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.command === 'help') {
    printUsage();
    return;
  }
  if (opts.command === 'export') {
    await runExport(opts);
    return;
  }
  if (opts.command === 'verify') {
    await runVerify(opts);
    return;
  }
  if (opts.command === 'restore') {
    await runRestore(opts);
  }
}

main().catch((err) => {
  console.error('[ERROR respaldo-firestore]:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
