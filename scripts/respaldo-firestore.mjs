#!/usr/bin/env node
/**
 * S.A.B.U.P.C. — Script local de respaldo y restauracion de Firestore (Plan Spark $0).
 *
 * Node ESM puro sobre `firebase-admin`. No forma parte del frontend ni requiere
 * Cloud Functions, Cloud Storage ni plan Blaze.
 *
 * Subcomandos:
 *   node scripts/respaldo-firestore.mjs export --out <ruta-json> [--project <id>]
 *   node scripts/respaldo-firestore.mjs restore --in <ruta-json> --confirm-restore [--project <id>]
 *
 * Seguridad:
 *   - En emulador (FIRESTORE_EMULATOR_HOST): no requiere llave de servicio.
 *   - En produccion: requiere GOOGLE_APPLICATION_CREDENTIALS apuntando a una ruta
 *     FUERA del repositorio.
 *   - `restore` exige `--confirm-restore` siempre, y en produccion exige ademas
 *     `ALLOW_PROD_RESTORE=true`.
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

const SCHEMA_VERSION = 1;
const BACKUP_FORMAT = 'sabupc-firestore-backup';
const TYPE_TAG = '__bupcType';
const MAX_WRITES_PER_BATCH = 400;

function compareCodePoint(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function isPathInsideRepo(targetPath) {
  const rel = path.relative(REPO_ROOT, path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function canonicalStringify(value) {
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

function serializeValue(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Timestamp) {
    return {
      [TYPE_TAG]: 'Timestamp',
      seconds: value.seconds,
      nanoseconds: value.nanoseconds,
    };
  }
  if (value instanceof GeoPoint) {
    return {
      [TYPE_TAG]: 'GeoPoint',
      latitude: value.latitude,
      longitude: value.longitude,
    };
  }
  if (value instanceof DocumentReference) {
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
    const ts = Timestamp.fromDate(value);
    return {
      [TYPE_TAG]: 'Timestamp',
      seconds: ts.seconds,
      nanoseconds: ts.nanoseconds,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeValue(item));
  }
  if (typeof value === 'object') {
    const sorted = {};
    const keys = Object.keys(value).sort(compareCodePoint);
    for (const key of keys) {
      if (value[key] === undefined) continue;
      sorted[key] = serializeValue(value[key]);
    }
    return sorted;
  }
  return value;
}

function deserializeValue(value, db) {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deserializeValue(item, db));
  }
  if (typeof value === 'object') {
    if (typeof value[TYPE_TAG] === 'string') {
      const kind = value[TYPE_TAG];
      if (kind === 'Timestamp') {
        if (typeof value.seconds !== 'number' || typeof value.nanoseconds !== 'number') {
          throw new Error(`Envoltorio Timestamp invalido: ${JSON.stringify(value)}`);
        }
        return new Timestamp(value.seconds, value.nanoseconds);
      }
      if (kind === 'GeoPoint') {
        if (typeof value.latitude !== 'number' || typeof value.longitude !== 'number') {
          throw new Error(`Envoltorio GeoPoint invalido: ${JSON.stringify(value)}`);
        }
        return new GeoPoint(value.latitude, value.longitude);
      }
      if (kind === 'DocumentReference') {
        if (typeof value.path !== 'string' || !value.path.trim()) {
          throw new Error(`Envoltorio DocumentReference invalido: ${JSON.stringify(value)}`);
        }
        return db.doc(value.path);
      }
      if (kind === 'Bytes') {
        if (typeof value.base64 !== 'string') {
          throw new Error(`Envoltorio Bytes invalido: ${JSON.stringify(value)}`);
        }
        return Buffer.from(value.base64, 'base64');
      }
      throw new Error(`Tipo envoltorio no soportado: ${kind}`);
    }

    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = deserializeValue(val, db);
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
  if (command !== 'export' && command !== 'restore') {
    throw new Error(`Subcomando no reconocido: '${command}'. Usa 'export' o 'restore'.`);
  }

  const opts = {
    command,
    outPath: '',
    inPath: '',
    projectId: '',
    confirmRestore: false,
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
  node scripts/respaldo-firestore.mjs export --out <ruta-archivo.json> [--project <id>]
  node scripts/respaldo-firestore.mjs restore --in <ruta-archivo.json> --confirm-restore [--project <id>]

Variables de entorno:
  FIRESTORE_EMULATOR_HOST         Si esta definida (ej. 127.0.0.1:8080), usa emulador sin llave.
  GOOGLE_APPLICATION_CREDENTIALS  Obligatoria en produccion; debe apuntar FUERA del repositorio.
  ALLOW_PROD_RESTORE=true         Obligatoria ademas de --confirm-restore para restaurar en produccion.`);
}

function initFirestoreAdmin(cliProjectId) {
  const emulatorHost = (process.env.FIRESTORE_EMULATOR_HOST ?? '').trim();
  const isEmulator = emulatorHost.length > 0;

  let serviceAccount = null;
  if (!isEmulator) {
    const credPathRaw = (process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '').trim();
    if (!credPathRaw) {
      throw new Error(
        'Falta GOOGLE_APPLICATION_CREDENTIALS para conectar a produccion (o define FIRESTORE_EMULATOR_HOST para emulador).',
      );
    }
    const resolvedCredPath = path.resolve(credPathRaw);
    if (isPathInsideRepo(resolvedCredPath)) {
      throw new Error(
        `Bloqueado por seguridad: GOOGLE_APPLICATION_CREDENTIALS apunta dentro del repositorio (${resolvedCredPath}). Mueve la llave fuera del repo.`,
      );
    }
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
  const docRefs = await collectionRef.listDocuments();
  docRefs.sort((a, b) => compareCodePoint(a.id, b.id));

  const docsOut = {};
  let existingCount = 0;

  for (const docRef of docRefs) {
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
        fields: serializeValue(docSnap.data()),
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

  const resolvedOut = path.resolve(opts.outPath);
  if (isPathInsideRepo(resolvedOut)) {
    console.warn(
      `[AVISO] La ruta de salida esta dentro del repositorio (${resolvedOut}). En produccion guarda los respaldos FUERA del repo (ej. %USERPROFILE%\\bupc-backups\\).`,
    );
  }

  const { db, isEmulator, emulatorHost, projectId } = initFirestoreAdmin(opts.projectId);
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
  fs.writeFileSync(resolvedOut, jsonContent, 'utf8');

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
      `Integridad comprometida: SHA-256 calculado (${actualHash}) != esperado (${expectedHash}). Restauracion abortada.`,
    );
  }
  return actualHash;
}

function collectRestoreOperations(collectionMap, parentPath, db, ops, countsByCollection) {
  const colIds = Object.keys(collectionMap).sort(compareCodePoint);
  for (const colId of colIds) {
    const docsMap = collectionMap[colId];
    if (!docsMap || typeof docsMap !== 'object' || Array.isArray(docsMap)) {
      throw new Error(`Coleccion invalida en respaldo: ${parentPath ? `${parentPath}/` : ''}${colId}`);
    }
    const colPath = parentPath ? `${parentPath}/${colId}` : colId;
    const docIds = Object.keys(docsMap).sort(compareCodePoint);

    for (const docId of docIds) {
      const entry = docsMap[docId];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error(`Documento invalido en respaldo: ${colPath}/${docId}`);
      }
      const docPath = `${colPath}/${docId}`;

      if (entry.exists !== false) {
        if (!entry.fields || typeof entry.fields !== 'object' || Array.isArray(entry.fields)) {
          throw new Error(`Campos invalidos en documento: ${docPath}`);
        }
        const restoredFields = deserializeValue(entry.fields, db);
        ops.push({
          docPath,
          ref: db.doc(docPath),
          data: restoredFields,
        });
        countsByCollection[colPath] = (countsByCollection[colPath] ?? 0) + 1;
      }

      if (entry.subcollections && typeof entry.subcollections === 'object') {
        collectRestoreOperations(entry.subcollections, docPath, db, ops, countsByCollection);
      }
    }
  }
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

  // Compuerta 2: doble seguro obligatorio para produccion
  const isEmulator = (process.env.FIRESTORE_EMULATOR_HOST ?? '').trim().length > 0;
  if (!isEmulator && process.env.ALLOW_PROD_RESTORE !== 'true') {
    throw new Error(
      'Restauracion en PRODUCCION bloqueada: define ALLOW_PROD_RESTORE=true (ademas de --confirm-restore) o usa FIRESTORE_EMULATOR_HOST para probar en emulador.',
    );
  }

  const resolvedIn = path.resolve(opts.inPath);
  if (!fs.existsSync(resolvedIn)) {
    throw new Error(`No existe el archivo de respaldo: ${resolvedIn}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resolvedIn, 'utf8'));
  } catch (err) {
    throw new Error(`No se pudo parsear el JSON de respaldo: ${err instanceof Error ? err.message : err}`);
  }

  const verifiedHash = validateBackupPayload(parsed);
  const { db, emulatorHost, projectId } = initFirestoreAdmin(opts.projectId);

  const ops = [];
  const countsByCollection = {};
  collectRestoreOperations(parsed.data, '', db, ops, countsByCollection);

  const totalBatches = Math.ceil(ops.length / MAX_WRITES_PER_BATCH);
  for (let i = 0; i < ops.length; i += MAX_WRITES_PER_BATCH) {
    const chunk = ops.slice(i, i + MAX_WRITES_PER_BATCH);
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(op.ref, op.data);
    }
    await batch.commit();
  }

  const sortedCounts = Object.keys(countsByCollection)
    .sort(compareCodePoint)
    .reduce((acc, key) => {
      acc[key] = countsByCollection[key];
      return acc;
    }, {});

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
  if (opts.command === 'restore') {
    await runRestore(opts);
  }
}

main().catch((err) => {
  console.error('[ERROR respaldo-firestore]:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
