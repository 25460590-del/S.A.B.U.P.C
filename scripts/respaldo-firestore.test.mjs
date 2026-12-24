import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { DocumentReference, GeoPoint, getFirestore, Timestamp } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(__dirname, 'respaldo-firestore.mjs');
const PROJECT_ID = 'demo-sabupc';

const EMULATOR_HOST = (process.env.FIRESTORE_EMULATOR_HOST ?? '').trim();

function runCli(args, envOverrides = {}) {
  const env = { ...process.env };
  for (const [key, val] of Object.entries(envOverrides)) {
    if (val === undefined || val === null) {
      delete env[key];
    } else {
      env[key] = val;
    }
  }
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    cwd: REPO_ROOT,
    env,
    encoding: 'utf8',
  });
}

async function clearEmulatorDatabase() {
  const url = `http://${EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
  const res = await fetch(url, { method: 'DELETE' });
  assert.equal(
    res.ok,
    true,
    `No se pudo limpiar emulador Firestore (${res.status} ${res.statusText})`,
  );
}

describe('respaldo-firestore.mjs — fail-closed y round-trip en emulador', () => {
  let tmpDir;
  let db;
  let app;

  before(() => {
    assert.ok(
      EMULATOR_HOST.length > 0,
      'Esta suite requiere ejecutarse bajo firebase emulators:exec --only firestore',
    );
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sabupc-respaldo-test-'));
    app = getApps().length > 0 ? getApps()[0] : initializeApp({ projectId: PROJECT_ID });
    db = getFirestore(app);
  });

  after(async () => {
    try {
      await clearEmulatorDatabase();
    } catch {
      // ignore cleanup error if emulator already shutting down
    }
    if (app) {
      await deleteApp(app).catch(() => {});
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('a1) export falla (fail-closed) si falta FIRESTORE_EMULATOR_HOST sin --allow-prod/env', () => {
    const outFile = path.join(tmpDir, 'fail-no-emu.json');
    const res = runCli(['export', '--out', outFile, '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: undefined,
      ALLOW_PROD_EXPORT: undefined,
      GOOGLE_APPLICATION_CREDENTIALS: undefined,
    });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /fail-closed|bloqueada/i);
    assert.equal(fs.existsSync(outFile), false);
  });

  test('a2) export falla si FIRESTORE_EMULATOR_HOST no es loopback o puerto invalido', () => {
    const outFile = path.join(tmpDir, 'fail-bad-host.json');
    for (const badHost of ['192.168.1.50:8080', 'firestore.googleapis.com:443', '127.0.0.1:70000', 'localhost:0']) {
      const res = runCli(['export', '--out', outFile, '--project', PROJECT_ID], {
        FIRESTORE_EMULATOR_HOST: badHost,
      });
      assert.equal(res.status, 1, `Debio fallar con host ${badHost}`);
      assert.match(res.stderr, /loopback|Puerto invalido/i);
    }
    assert.equal(fs.existsSync(outFile), false);
  });

  test('a3) restore falla (fail-closed) si falta FIRESTORE_EMULATOR_HOST o no es loopback', () => {
    const dummyIn = path.join(tmpDir, 'dummy-in.json');
    fs.writeFileSync(dummyIn, '{}', 'utf8');

    const resNoEmu = runCli(['restore', '--in', dummyIn, '--confirm-restore', '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: undefined,
      ALLOW_PROD_RESTORE: undefined,
      GOOGLE_APPLICATION_CREDENTIALS: undefined,
    });
    assert.equal(resNoEmu.status, 1);
    assert.match(resNoEmu.stderr, /fail-closed|bloqueada/i);

    const resBadHost = runCli(['restore', '--in', dummyIn, '--confirm-restore', '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: '10.0.0.5:8080',
    });
    assert.equal(resBadHost.status, 1);
    assert.match(resBadHost.stderr, /loopback/i);
  });

  test('a4) export aborta (exit 1) si --out apunta dentro del repositorio', () => {
    const insideRepoOut = path.join(REPO_ROOT, 'scripts', 'respaldo-prohibido-test.json');
    const res = runCli(['export', '--out', insideRepoOut, '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: EMULATOR_HOST,
    });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Bloqueado por seguridad/i);
    assert.equal(fs.existsSync(insideRepoOut), false);
  });

  test('b) round-trip completo: tipos nativos, padre fantasma y subcolecciones BUPC intactos', async () => {
    await clearEmulatorDatabase();

    const tsSample = new Timestamp(1766590000, 123456000);
    const geoSample = new GeoPoint(19.2433, -103.725);
    const refSample = db.doc('operativos/op-1');
    const bytesSample = Buffer.from('BUPC-SPARK-BYTES-2026', 'utf8');

    // 1. Documento con todos los tipos nativos + null + mapas/arreglos
    await db.doc('tipos_prueba/doc-completo').set({
      fecha: tsSample,
      ubicacion: geoSample,
      referencia: refSample,
      binario: bytesSample,
      vacio: null,
      activo: true,
      conteo: 42,
      mapa: {
        nivel: 'verde',
        anidado: { etiqueta: 'UdeC', valor: 3.14 },
      },
      arreglo: ['uno', 2, null, { clave: 'valor' }],
    });

    // 2. Padre fantasma (solo existe el hijo en subcoleccion)
    await db.doc('fantasmas/padre-fantasma/hijos/hijo-1').set({
      origen: 'fantasma',
      creado: tsSample,
    });

    // 3. Subcolecciones criticas del ecosistema BUPC
    await db.doc('triage_registros/tri-1').set({
      folio: 'TRI-001',
      prioridad: 'amarillo',
      creado_en: tsSample,
    });
    await db.doc('triage_registros/tri-1/privado/datos').set({
      nombre_paciente: 'Paciente Prueba LGPDPPSO',
      edad: 21,
      aviso_privacidad_version: 'v1.0',
      signos_vitales: { fc: 80, fr: 16, spo2: 99 },
    });

    await db.doc('operativos/op-1').set({
      nombre: 'Operativo Simulacro',
      activo: true,
    });
    await db.doc('operativos/op-1/presentes/uid-1').set({
      uid: 'uid-1',
      rol: 'brigadista',
      hora_entrada: tsSample,
    });

    await db.doc('tesla_eventos_cecom/ev-1').set({
      titulo: 'Evento CECOM Prueba',
      estado: 'programado',
    });
    await db.doc('tesla_eventos_cecom/ev-1/turnos/t-1').set({
      nombre: 'Turno Matutino',
      cupo: 10,
      coordenadas: geoSample,
    });

    // Export 1
    const export1Path = path.join(tmpDir, 'export-1.json');
    const exp1 = runCli(['export', '--out', export1Path, '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: EMULATOR_HOST,
    });
    assert.equal(exp1.status, 0, `export 1 fallo: ${exp1.stderr}`);
    assert.equal(fs.existsSync(export1Path), true);

    // Verify offline (sin emulador ni credenciales)
    const ver1 = runCli(['verify', '--in', export1Path], {
      FIRESTORE_EMULATOR_HOST: undefined,
      GOOGLE_APPLICATION_CREDENTIALS: undefined,
    });
    assert.equal(ver1.status, 0, `verify fallo: ${ver1.stderr}`);
    assert.match(ver1.stdout, /Verificacion de respaldo OK/);

    // Limpiar emulador y confirmar vacio
    await clearEmulatorDatabase();
    const colsAfterClear = await db.listCollections();
    assert.equal(colsAfterClear.length, 0, 'El emulador debio quedar vacio antes de restore');

    // Restore
    const rest = runCli(['restore', '--in', export1Path, '--confirm-restore', '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: EMULATOR_HOST,
    });
    assert.equal(rest.status, 0, `restore fallo: ${rest.stderr}`);

    // Verificar documentos restaurados directamente en Firestore
    const docCompleto = (await db.doc('tipos_prueba/doc-completo').get()).data();
    assert.ok(docCompleto, 'tipos_prueba/doc-completo debe existir');
    assert.ok(docCompleto.fecha instanceof Timestamp);
    assert.equal(docCompleto.fecha.seconds, tsSample.seconds);
    assert.equal(docCompleto.fecha.nanoseconds, tsSample.nanoseconds);
    assert.ok(docCompleto.ubicacion instanceof GeoPoint);
    assert.equal(docCompleto.ubicacion.latitude, geoSample.latitude);
    assert.equal(docCompleto.ubicacion.longitude, geoSample.longitude);
    assert.ok(docCompleto.referencia instanceof DocumentReference);
    assert.equal(docCompleto.referencia.path, 'operativos/op-1');
    assert.equal(Buffer.from(docCompleto.binario).toString('utf8'), 'BUPC-SPARK-BYTES-2026');
    assert.equal(docCompleto.vacio, null);
    assert.deepEqual(docCompleto.mapa, { nivel: 'verde', anidado: { etiqueta: 'UdeC', valor: 3.14 } });
    assert.deepEqual(docCompleto.arreglo, ['uno', 2, null, { clave: 'valor' }]);

    // Padre fantasma sigue sin existir, pero su hijo si existe
    const phantomSnap = await db.doc('fantasmas/padre-fantasma').get();
    assert.equal(phantomSnap.exists, false);
    const childSnap = await db.doc('fantasmas/padre-fantasma/hijos/hijo-1').get();
    assert.equal(childSnap.exists, true);
    assert.equal(childSnap.data().origen, 'fantasma');

    // Subcolecciones BUPC intactas
    const triagePriv = await db.doc('triage_registros/tri-1/privado/datos').get();
    assert.equal(triagePriv.exists, true);
    assert.equal(triagePriv.data().nombre_paciente, 'Paciente Prueba LGPDPPSO');
    assert.equal(triagePriv.data().aviso_privacidad_version, 'v1.0');

    const presente = await db.doc('operativos/op-1/presentes/uid-1').get();
    assert.equal(presente.exists, true);
    assert.equal(presente.data().rol, 'brigadista');

    const turno = await db.doc('tesla_eventos_cecom/ev-1/turnos/t-1').get();
    assert.equal(turno.exists, true);
    assert.equal(turno.data().cupo, 10);

    // Export 2 y comparacion exacta de conteos, tipos y payloadSha256
    const export2Path = path.join(tmpDir, 'export-2.json');
    const exp2 = runCli(['export', '--out', export2Path, '--project', PROJECT_ID], {
      FIRESTORE_EMULATOR_HOST: EMULATOR_HOST,
    });
    assert.equal(exp2.status, 0, `export 2 fallo: ${exp2.stderr}`);

    const b1 = JSON.parse(fs.readFileSync(export1Path, 'utf8'));
    const b2 = JSON.parse(fs.readFileSync(export2Path, 'utf8'));

    assert.equal(b2.integrity.payloadSha256, b1.integrity.payloadSha256);
    assert.deepEqual(b2.data, b1.data);

    // Normalizar solo marca de tiempo exportedAt en metadata
    const meta1 = { ...b1.metadata, exportedAt: 'NORMALIZED' };
    const meta2 = { ...b2.metadata, exportedAt: 'NORMALIZED' };
    assert.deepEqual(meta2, meta1);
  });

  test('c1) restore rechaza projectId distinto sin --allow-project-mismatch', () => {
    const export1Path = path.join(tmpDir, 'export-1.json');
    assert.equal(fs.existsSync(export1Path), true);

    const res = runCli(
      ['restore', '--in', export1Path, '--confirm-restore', '--project', 'otro-proyecto-distinto'],
      { FIRESTORE_EMULATOR_HOST: EMULATOR_HOST },
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /no coincide con destino|allow-project-mismatch/i);
  });

  test('c2) restore y verify rechazan payloadSha256 alterado', () => {
    const export1Path = path.join(tmpDir, 'export-1.json');
    const tamperedPath = path.join(tmpDir, 'tampered.json');
    const parsed = JSON.parse(fs.readFileSync(export1Path, 'utf8'));
    parsed.integrity.payloadSha256 = '0'.repeat(64);
    fs.writeFileSync(tamperedPath, JSON.stringify(parsed, null, 2), 'utf8');

    const resVerify = runCli(['verify', '--in', tamperedPath], {
      FIRESTORE_EMULATOR_HOST: undefined,
    });
    assert.equal(resVerify.status, 1);
    assert.match(resVerify.stderr, /Integridad comprometida/i);

    const resRestore = runCli(
      ['restore', '--in', tamperedPath, '--confirm-restore', '--project', PROJECT_ID],
      { FIRESTORE_EMULATOR_HOST: EMULATOR_HOST },
    );
    assert.equal(resRestore.status, 1);
    assert.match(resRestore.stderr, /Integridad comprometida/i);
  });
});
