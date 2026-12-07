// Pruebas de reglas de Firestore para RFC-01: acceso base de S.T.B.U.P.C. (solo lectura).
// Ejecutar junto con reglas.test.js en el emulador local de Cloud Firestore.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';

let env;

const correo = (uid) => `${uid}@ucol.mx`;

const db = (uid) =>
  env.authenticatedContext(uid, { email: correo(uid) }).firestore();

const dbAnon = () => env.unauthenticatedContext().firestore();

function usuarioBase(uid, extra = {}) {
  return {
    uid,
    correo: correo(uid),
    nombres: 'Integrante',
    apellido_paterno: 'Prueba',
    apellido_materno: '',
    fecha_nacimiento: '2001-05-14',
    sexo: 'Prefiero no decir',
    telefono_fijo: '',
    celular: '3121234567',
    celular_con_whatsapp: true,
    nivel_academico: 'Superior',
    escuela_carrera: 'Facultad de Telemática',
    numero_cuenta: '20201234',
    tipo_sangre: 'O+',
    alergias: '',
    padecimientos_medicamentos: '',
    contacto_emergencia_nombre: 'Contacto Prueba',
    contacto_emergencia_telefono: '3127654321',
    grupo_operativo: 'Ninguno',
    ayudantia_slot: 'Ninguna',
    etapa: 'Grupo Operativo',
    subgrupo: '',
    ayudantia: 'Ninguna',
    grupos_a_cargo: [],
    rol_sistema: 'Brigadista',
    autorizado_radio: false,
    clave_personal_radio: null,
    clave_radio: '',
    estatus: 'Activo',
    qr_codigo_unico: null,
    tiene_foto: false,
    creado_en: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
    actualizado_en: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
    ...extra,
  };
}

// Usuario legado v1.0: sin campos 'etapa' ni 'ayudantia'; usa 'grupo_operativo' y 'ayudantia_slot'.
function usuarioLegacyTesla(uid) {
  const docUsuario = usuarioBase(uid, {
    grupo_operativo: 'Ninguno',
    ayudantia_slot: 'Tesla',
    rol_sistema: 'Brigadista',
    estatus: 'Activo',
  });
  delete docUsuario.etapa;
  delete docUsuario.ayudantia;
  delete docUsuario.subgrupo;
  delete docUsuario.grupos_a_cargo;
  delete docUsuario.clave_radio;
  return docUsuario;
}

function operativoBase(id, extra = {}) {
  return {
    id,
    nombre: `Operativo ${id}`,
    categoria: 'Guardias Ordinarias',
    sede: 'Campus Central',
    fecha_inicio: '2026-12-01',
    fecha_fin: '2026-12-01',
    descripcion: 'Operativo de prueba RFC-01',
    estatus: 'Activo',
    recepcion_abierta: true,
    modo_qr: 'dinamico',
    creado_por_uid: 'uAdminCap',
    creado_por_nombre: 'Admin Capacitación',
    creado_en: Timestamp.now(),
    actualizado_en: Timestamp.now(),
    ...extra,
  };
}

const FOTO_WEBP_VALIDA = `data:image/webp;base64,${'A'.repeat(80)}`;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-sabupc-tesla',
    firestore: {
      rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

    // Usuarios definidos en RFC-01 §2.5
    await setDoc(
      doc(f, 'usuarios/uAdminCap'),
      usuarioBase('uAdminCap', {
        rol_sistema: 'Administrador',
        etapa: 'Grupo Operativo',
        ayudantia: 'Capacitación',
        ayudantia_slot: 'Capacitación',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uJefeTesla'),
      usuarioBase('uJefeTesla', {
        rol_sistema: 'Encargado',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uBrigTesla'),
      usuarioBase('uBrigTesla', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
      }),
    );
    await setDoc(doc(f, 'usuarios/uBrigTeslaLegacy'), usuarioLegacyTesla('uBrigTeslaLegacy'));
    await setDoc(
      doc(f, 'usuarios/uBrigTeslaInactivo'),
      usuarioBase('uBrigTeslaInactivo', {
        estatus: 'Inactivo',
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uBrigTeslaPendiente'),
      usuarioBase('uBrigTeslaPendiente', {
        estatus: 'Pendiente',
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uBrigSocorros'),
      usuarioBase('uBrigSocorros', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Socorros',
        ayudantia_slot: 'Socorros',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uJefeSocorros'),
      usuarioBase('uJefeSocorros', {
        rol_sistema: 'Encargado',
        etapa: 'Grupo Operativo',
        ayudantia: 'Socorros',
        ayudantia_slot: 'Socorros',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uEncAlfa'),
      usuarioBase('uEncAlfa', {
        rol_sistema: 'Encargado',
        etapa: 'Alfa',
        grupo_operativo: 'Alfa',
        subgrupo: 'Alfa 1',
        ayudantia: 'Ninguna',
        ayudantia_slot: 'Ninguna',
        grupos_a_cargo: ['Alfa 1'],
      }),
    );

    // Operativos definidos en RFC-01 §2.5
    await setDoc(doc(f, 'operativos/opActivo'), operativoBase('opActivo', { estatus: 'Activo' }));
    await setDoc(doc(f, 'operativos/opActivo/secretos/vigente'), {
      nonce: 'NONCEVIG1',
      nonce_anterior: null,
      actualizado_en: Timestamp.now(),
    });
    await setDoc(
      doc(f, 'operativos/opFinalizado'),
      operativoBase('opFinalizado', { estatus: 'Finalizado', recepcion_abierta: false }),
    );

    // Fotos de perfil para T14 y T15
    await setDoc(doc(f, 'fotos_perfiles/uBrigTesla'), {
      uid: 'uBrigTesla',
      imagen_webp_base64: FOTO_WEBP_VALIDA,
      actualizado_en: Timestamp.now(),
    });
    await setDoc(doc(f, 'fotos_perfiles/uBrigSocorros'), {
      uid: 'uBrigSocorros',
      imagen_webp_base64: FOTO_WEBP_VALIDA,
      actualizado_en: Timestamp.now(),
    });
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-01 (T01 - T21)
// -----------------------------------------------------------------------------

test('T01: uBrigTesla puede leer su propio documento usuarios/{self}', async () => {
  const snap = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'usuarios/uBrigTesla')));
  assert.equal(snap.exists(), true);
});

test('T02: uBrigTeslaInactivo puede leer su propio documento usuarios/{self}', async () => {
  const snap = await assertSucceeds(
    getDoc(doc(db('uBrigTeslaInactivo'), 'usuarios/uBrigTeslaInactivo')),
  );
  assert.equal(snap.data().estatus, 'Inactivo');
});

test('T03: uBrigTeslaPendiente puede leer su propio documento usuarios/{self}', async () => {
  const snap = await assertSucceeds(
    getDoc(doc(db('uBrigTeslaPendiente'), 'usuarios/uBrigTeslaPendiente')),
  );
  assert.equal(snap.data().estatus, 'Pendiente');
});

test("T04: uJefeTesla puede listar usuarios where ayudantia == 'Tesla'", async () => {
  const snap = await assertSucceeds(
    getDocs(query(collection(db('uJefeTesla'), 'usuarios'), where('ayudantia', '==', 'Tesla'))),
  );
  const ids = snap.docs.map((d) => d.id);
  assert.ok(ids.includes('uJefeTesla'));
  assert.ok(ids.includes('uBrigTesla'));
  assert.ok(!ids.includes('uBrigSocorros'));
});

test("T05: uJefeTesla puede listar usuarios where ayudantia_slot == 'Tesla' (incluye legados)", async () => {
  const snap = await assertSucceeds(
    getDocs(
      query(collection(db('uJefeTesla'), 'usuarios'), where('ayudantia_slot', '==', 'Tesla')),
    ),
  );
  const ids = snap.docs.map((d) => d.id);
  assert.ok(ids.includes('uBrigTeslaLegacy'));
  assert.ok(ids.includes('uBrigTesla'));
  assert.ok(!ids.includes('uBrigSocorros'));
});

test("T06: uJefeTesla NO puede listar usuarios where ayudantia == 'Socorros'", async () => {
  await assertFails(
    getDocs(query(collection(db('uJefeTesla'), 'usuarios'), where('ayudantia', '==', 'Socorros'))),
  );
});

test('T07: uJefeTesla NO puede listar usuarios sin filtro', async () => {
  await assertFails(getDocs(collection(db('uJefeTesla'), 'usuarios')));
});

test("T08: uBrigTesla list usuarios where ayudantia == 'Tesla' mantiene comportamiento actual (denegado)", async () => {
  // Comportamiento observado actual: puedeLeerUsuarioPorTercero() exige Admin o Encargado.
  await assertFails(
    getDocs(query(collection(db('uBrigTesla'), 'usuarios'), where('ayudantia', '==', 'Tesla'))),
  );
});

test("T09: uAdminCap puede listar usuarios where ayudantia == 'Tesla'", async () => {
  const snap = await assertSucceeds(
    getDocs(query(collection(db('uAdminCap'), 'usuarios'), where('ayudantia', '==', 'Tesla'))),
  );
  assert.ok(snap.docs.length >= 2);
});

test('T10: uBrigTesla puede leer operativos/opActivo', async () => {
  const snap = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'operativos/opActivo')));
  assert.equal(snap.data().estatus, 'Activo');
});

test("T11: uBrigTesla puede listar operativos con la consulta vigente de operativos activos (estatus == 'Activo')", async () => {
  const snap = await assertSucceeds(
    getDocs(query(collection(db('uBrigTesla'), 'operativos'), where('estatus', '==', 'Activo'))),
  );
  const ids = snap.docs.map((d) => d.id);
  assert.deepEqual(ids, ['opActivo']);
});

test('T12: uBrigTeslaInactivo NO puede leer operativos/opActivo', async () => {
  await assertFails(getDoc(doc(db('uBrigTeslaInactivo'), 'operativos/opActivo')));
});

test('T13: uBrigTeslaLegacy puede leer operativos/opActivo', async () => {
  const snap = await assertSucceeds(getDoc(doc(db('uBrigTeslaLegacy'), 'operativos/opActivo')));
  assert.equal(snap.exists(), true);
});

test('T14: uBrigTesla puede leer su propia foto fotos_perfiles/{self}', async () => {
  const snap = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'fotos_perfiles/uBrigTesla')));
  assert.equal(snap.exists(), true);
});

test('T15: uBrigTesla get fotos_perfiles/{otro} mantiene comportamiento actual (permitido para usuario Activo)', async () => {
  // Comportamiento observado actual: allow get: if esPropietario(uid) || esActivo(); (allow list sigue en false).
  const snap = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'fotos_perfiles/uBrigSocorros')));
  assert.equal(snap.exists(), true);
});

test('T16: anónimo NO puede leer operativos/opActivo', async () => {
  await assertFails(getDoc(doc(dbAnon(), 'operativos/opActivo')));
});

test('T17: uBrigTesla NO puede leer operativos/opActivo/secretos/vigente', async () => {
  await assertFails(getDoc(doc(db('uBrigTesla'), 'operativos/opActivo/secretos/vigente')));
});

test('T18: uJefeTesla NO puede auto-actualizar clave_radio en usuarios/{self}', async () => {
  await assertFails(
    updateDoc(doc(db('uJefeTesla'), 'usuarios/uJefeTesla'), {
      clave_radio: 'TESLA-999',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test("T19: uEncAlfa NO puede listar usuarios where ayudantia == 'Tesla'", async () => {
  await assertFails(
    getDocs(query(collection(db('uEncAlfa'), 'usuarios'), where('ayudantia', '==', 'Tesla'))),
  );
});

test("T20: uJefeSocorros NO puede listar usuarios where ayudantia == 'Tesla'", async () => {
  await assertFails(
    getDocs(query(collection(db('uJefeSocorros'), 'usuarios'), where('ayudantia', '==', 'Tesla'))),
  );
});

test('T21: uJefeTesla NO puede escribir en colección no declarada tesla_config/app', async () => {
  await assertFails(
    setDoc(doc(db('uJefeTesla'), 'tesla_config/app'), {
      habilitado: true,
      actualizado_en: serverTimestamp(),
    }),
  );
});
