// Pruebas de reglas de Firestore para RFC-01: acceso base de S.T.B.U.P.C. (solo lectura).
// Ejecutar junto con reglas.test.js en el emulador local de Cloud Firestore.
import { describe, test, before, after, beforeEach } from 'node:test';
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
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  writeBatch,
  arrayUnion,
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

// -----------------------------------------------------------------------------
// Suite RFC-02: Núcleo CECOM, Turnos y Radio v2 (T22 - T59)
// -----------------------------------------------------------------------------

function eventoCecomBase(id, extra = {}) {
  return {
    id,
    tipo: 'Guardia',
    titulo: `Guardia CECOM ${id}`,
    operativo_id: null,
    operativo_nombre: null,
    estado: 'Abierta',
    turno_activo_id: null,
    respaldo_confirmado: false,
    abierto_por_uid: 'uJefeTesla',
    abierto_por_nombre: 'Jefe Tesla',
    abierto_en: serverTimestamp(),
    cerrado_por_uid: null,
    cerrado_por_nombre: null,
    cerrado_en: null,
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function turnoCecomBase(eventoId, turnoId, extra = {}) {
  return {
    id: turnoId,
    evento_id: eventoId,
    estado: 'Activo',
    operadores_uids: ['uBrigTeslaRadio'],
    operadores_claves: ['TESLA-101'],
    relevo_de: null,
    entrega: null,
    abierto_por_uid: 'uBrigTeslaRadio',
    abierto_en: serverTimestamp(),
    cerrado_por_uid: null,
    cerrado_en: null,
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function entregaTurnoValida(actorUid, actorNombre) {
  return {
    pendientes: 'Sin novedades críticas',
    notas: 'Entrega normal de frecuencia',
    entregado_por_uid: actorUid,
    entregado_por_nombre: actorNombre,
    entregado_en: serverTimestamp(),
  };
}

function canalRadioV2Base(id, extra = {}) {
  return {
    id,
    operativo_id: null,
    nombre_canal: 'CECOM Guardia',
    frecuencia_etiqueta: 'CH-1',
    unidades_participantes: ['CECOM', 'TESLA-101'],
    creado_por: 'Operador Tesla',
    creado_por_uid: 'uBrigTeslaRadio',
    creado_en: serverTimestamp(),
    actualizado_en: serverTimestamp(),
    evento_id: 'evGuardia',
    app_origen: 'STBUPC',
    ...extra,
  };
}

function registroRadioV2Base(id, extra = {}) {
  return {
    id,
    canal_id: 'canalV2Guardia',
    operativo_id: null,
    hora_original: '14:30:00',
    origen: 'TESLA-101',
    destinos: ['CECOM'],
    actividades: '70 51R en base',
    registrado_por: 'Operador Tesla',
    registrado_por_uid: 'uBrigTeslaRadio',
    fue_editado: false,
    actividad_original_respaldo: null,
    editado_en: null,
    editado_por: null,
    creado_en: serverTimestamp(),
    actualizado_en: serverTimestamp(),
    evento_id: 'evGuardia',
    turno_id: 'turnoGuardia1',
    operador_clave: 'TESLA-101',
    claves_detectadas: ['70', '51R'],
    requiere_seguimiento: false,
    atendido_en: null,
    atendido_por: null,
    atendido_por_uid: null,
    triage_pendiente: false,
    triage_id: null,
    editado_por_uid: null,
    motivo_edicion: null,
    extras: null,
    version_esquema: 2,
    app_origen: 'STBUPC',
    ...extra,
  };
}

async function sembrarRfc02() {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

    // Operadores Tesla adicionales con autorizado_radio == true
    await setDoc(
      doc(f, 'usuarios/uBrigTeslaRadio'),
      usuarioBase('uBrigTeslaRadio', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
        autorizado_radio: true,
        clave_radio: 'TESLA-101',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uBrigTeslaRadio2'),
      usuarioBase('uBrigTeslaRadio2', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
        autorizado_radio: true,
        clave_radio: 'TESLA-102',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uBrigTeslaRadio3'),
      usuarioBase('uBrigTeslaRadio3', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
        autorizado_radio: true,
        clave_radio: 'TESLA-103',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uJefeTeslaRadio'),
      usuarioBase('uJefeTeslaRadio', {
        rol_sistema: 'Encargado',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
        autorizado_radio: true,
        clave_radio: 'TESLA-01',
      }),
    );
    await setDoc(
      doc(f, 'usuarios/uBrigSocorrosRadio'),
      usuarioBase('uBrigSocorrosRadio', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Socorros',
        ayudantia_slot: 'Socorros',
        autorizado_radio: true,
        clave_radio: 'SOC-01',
      }),
    );

    // Eventos CECOM base
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evGuardia'),
      eventoCecomBase('evGuardia', {
        turno_activo_id: 'turnoGuardia1',
        abierto_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'),
      turnoCecomBase('evGuardia', 'turnoGuardia1', {
        abierto_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'),
      eventoCecomBase('evGuardiaSinTurno', {
        turno_activo_id: null,
        abierto_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evOpAbierto'),
      eventoCecomBase('evOpAbierto', {
        tipo: 'Operativo',
        titulo: 'CECOM Operativo Activo',
        operativo_id: 'opActivo',
        operativo_nombre: 'Operativo opActivo',
        turno_activo_id: null,
        abierto_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evOpYaFinalizado'),
      eventoCecomBase('evOpYaFinalizado', {
        tipo: 'Operativo',
        titulo: 'CECOM Operativo ya finalizado en SABUPC',
        operativo_id: 'opFinalizado',
        operativo_nombre: 'Operativo opFinalizado',
        turno_activo_id: 'turnoOpFin1',
        abierto_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evOpYaFinalizado/turnos/turnoOpFin1'),
      turnoCecomBase('evOpYaFinalizado', 'turnoOpFin1', {
        abierto_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evCerrado'),
      eventoCecomBase('evCerrado', {
        estado: 'Cerrada',
        respaldo_confirmado: true,
        turno_activo_id: null,
        abierto_en: ahora,
        cerrado_por_uid: 'uJefeTesla',
        cerrado_por_nombre: 'Jefe Tesla',
        cerrado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    // Canales y registros v2
    await setDoc(
      doc(f, 'canales_radio/canalV2Guardia'),
      canalRadioV2Base('canalV2Guardia', { creado_en: ahora, actualizado_en: ahora }),
    );
    await setDoc(
      doc(f, 'canales_radio/canalV2Cerrado'),
      canalRadioV2Base('canalV2Cerrado', {
        evento_id: 'evCerrado',
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'bitacora_radio_registros/regV2Guardia'),
      registroRadioV2Base('regV2Guardia', { creado_en: ahora, actualizado_en: ahora }),
    );
    await setDoc(
      doc(f, 'bitacora_radio_registros/regV2Cerrado'),
      registroRadioV2Base('regV2Cerrado', {
        canal_id: 'canalV2Cerrado',
        evento_id: 'evCerrado',
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    // Catálogo ReBaCE y versión
    await setDoc(doc(f, 'catalogo_claves/clave_70'), {
      id: 'clave_70',
      tabla: 'codigos_1_100',
      codigo: '70',
      significado: 'Sin novedad',
      categoria: 'General',
      es_basico: true,
      orden: 70,
    });
    await setDoc(doc(f, 'catalogos/subgrupos'), {
      id: 'subgrupos',
      nombre: 'Subgrupos',
      items: ['Alfa 1'],
      actualizado_en: ahora,
      actualizado_por_uid: 'uAdminCap',
    });

    // Config app y proyección inicial
    await setDoc(doc(f, 'tesla_config/app'), {
      version_minima: '0.1.0',
      mantenimiento: false,
      mensaje_aviso: '',
      actualizado_por_uid: 'uAdminCap',
      actualizado_en: ahora,
    });
  });
}

// ── Eventos CECOM (8: T22–T29) ───────────────────────────────────────────────

test('T22: uJefeTesla abre evento CECOM tipo Guardia y registra auditoría APERTURA_EVENTO_CECOM', async () => {
  await sembrarRfc02();
  const f = db('uJefeTesla');
  const b = writeBatch(f);
  b.set(doc(f, 'tesla_eventos_cecom/evNuevaGuardia'), eventoCecomBase('evNuevaGuardia'));
  b.set(doc(f, 'auditoria_eventos/audEv1'), {
    tipo: 'APERTURA_EVENTO_CECOM',
    actor_uid: 'uJefeTesla',
    actor_nombre: 'Jefe Tesla',
    objetivo_uid: 'evNuevaGuardia',
    objetivo_nombre: 'Guardia CECOM evNuevaGuardia',
    detalle: 'Apertura de guardia',
    creado_en: serverTimestamp(),
  });
  await assertSucceeds(b.commit());
});

test('T23: uAdminCap abre evento CECOM tipo Operativo vinculado a opActivo', async () => {
  await sembrarRfc02();
  await assertSucceeds(
    setDoc(
      doc(db('uAdminCap'), 'tesla_eventos_cecom/evNuevoOp'),
      eventoCecomBase('evNuevoOp', {
        tipo: 'Operativo',
        titulo: 'CECOM Carrera',
        operativo_id: 'opActivo',
        operativo_nombre: 'Operativo opActivo',
        abierto_por_uid: 'uAdminCap',
        abierto_por_nombre: 'Admin Cap',
      }),
    ),
  );
});

test('T24: uBrigTeslaRadio NO puede abrir un evento CECOM', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evBrigIntento'),
      eventoCecomBase('evBrigIntento', {
        abierto_por_uid: 'uBrigTeslaRadio',
        abierto_por_nombre: 'Operador Tesla',
      }),
    ),
  );
});

test('T25: uJefeTesla NO puede abrir evento Operativo sobre opFinalizado ni Guardia con operativo_id', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(
      doc(db('uJefeTesla'), 'tesla_eventos_cecom/evOpFinBad'),
      eventoCecomBase('evOpFinBad', {
        tipo: 'Operativo',
        operativo_id: 'opFinalizado',
        operativo_nombre: 'Operativo opFinalizado',
      }),
    ),
  );
  await assertFails(
    setDoc(
      doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardiaBad'),
      eventoCecomBase('evGuardiaBad', {
        tipo: 'Guardia',
        operativo_id: 'opActivo',
      }),
    ),
  );
});

test('T26: uBrigSocorros y uJefeSocorros NO pueden leer ni listar tesla_eventos_cecom', async () => {
  await sembrarRfc02();
  await assertFails(getDoc(doc(db('uBrigSocorros'), 'tesla_eventos_cecom/evGuardia')));
  await assertFails(getDocs(collection(db('uJefeSocorros'), 'tesla_eventos_cecom')));
});

test('T27: uBrigTesla (activo, sin radio) puede leer y listar tesla_eventos_cecom filtrando por estado', async () => {
  await sembrarRfc02();
  const snapDoc = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'tesla_eventos_cecom/evGuardia')));
  assert.equal(snapDoc.data().estado, 'Abierta');
  const snapList = await assertSucceeds(
    getDocs(
      query(
        collection(db('uBrigTesla'), 'tesla_eventos_cecom'),
        where('estado', '==', 'Abierta'),
        orderBy('abierto_en', 'desc'),
      ),
    ),
  );
  assert.ok(snapList.docs.length >= 1);
});

test('T28: uJefeTesla NO puede cerrar evento sin respaldo_confirmado=true ni sin cerrar el turno activo', async () => {
  await sembrarRfc02();
  await assertFails(
    updateDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardiaSinTurno'), {
      estado: 'Cerrada',
      respaldo_confirmado: false,
      turno_activo_id: null,
      cerrado_por_uid: 'uJefeTesla',
      cerrado_por_nombre: 'Jefe Tesla',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    }),
  );
  // Con turno activo abierto sin cerrarlo en el mismo batch
  await assertFails(
    updateDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardia'), {
      estado: 'Cerrada',
      respaldo_confirmado: true,
      turno_activo_id: null,
      cerrado_por_uid: 'uJefeTesla',
      cerrado_por_nombre: 'Jefe Tesla',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T29: uJefeTesla cierra irreversiblemente evento Operativo (aun con opFinalizado) + auditoría CIERRE_EVENTO_CECOM y evento Cerrada bloquea mutaciones', async () => {
  await sembrarRfc02();
  const fJefe = db('uJefeTesla');
  const b = writeBatch(fJefe);
  b.update(doc(fJefe, 'tesla_eventos_cecom/evOpYaFinalizado'), {
    estado: 'Cerrada',
    respaldo_confirmado: true,
    turno_activo_id: null,
    cerrado_por_uid: 'uJefeTesla',
    cerrado_por_nombre: 'Jefe Tesla',
    cerrado_en: serverTimestamp(),
    actualizado_en: serverTimestamp(),
  });
  b.update(doc(fJefe, 'tesla_eventos_cecom/evOpYaFinalizado/turnos/turnoOpFin1'), {
    estado: 'Cerrado',
    entrega: entregaTurnoValida('uJefeTesla', 'Jefe Tesla'),
    cerrado_por_uid: 'uJefeTesla',
    cerrado_en: serverTimestamp(),
    actualizado_en: serverTimestamp(),
  });
  b.set(doc(fJefe, 'auditoria_eventos/audCierre1'), {
    tipo: 'CIERRE_EVENTO_CECOM',
    actor_uid: 'uJefeTesla',
    actor_nombre: 'Jefe Tesla',
    objetivo_uid: 'evOpYaFinalizado',
    objetivo_nombre: 'CECOM Operativo ya finalizado en SABUPC',
    detalle: 'Cierre con respaldo confirmado',
    creado_en: serverTimestamp(),
  });
  await assertSucceeds(b.commit());

  // Un evento Cerrada bloquea mutación y borrado incluso para Admin
  await assertFails(
    updateDoc(doc(db('uAdminCap'), 'tesla_eventos_cecom/evCerrado'), {
      estado: 'Abierta',
      actualizado_en: serverTimestamp(),
    }),
  );
  await assertFails(deleteDoc(doc(db('uAdminCap'), 'tesla_eventos_cecom/evCerrado')));
});

// ── Turnos CECOM (8: T30–T37) ────────────────────────────────────────────────

test('T30: uBrigTeslaRadio abre primer turno atómicamente con hasta 3 operadores válidos', async () => {
  await sembrarRfc02();
  const f = db('uBrigTeslaRadio');
  const b = writeBatch(f);
  b.set(
    doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/turno1'),
    turnoCecomBase('evGuardiaSinTurno', 'turno1', {
      operadores_uids: ['uBrigTeslaRadio', 'uBrigTeslaRadio2', 'uAdminCap'],
      operadores_claves: ['TESLA-101', 'TESLA-102', 'ADMIN'],
      relevo_de: null,
    }),
  );
  b.update(doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'), {
    turno_activo_id: 'turno1',
    actualizado_en: serverTimestamp(),
  });
  await assertSucceeds(b.commit());
});

test('T31: uBrigTesla (sin autorizado_radio) NO puede abrir un turno', async () => {
  await sembrarRfc02();
  const f = db('uBrigTesla');
  const b = writeBatch(f);
  b.set(
    doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/turnoNoRadio'),
    turnoCecomBase('evGuardiaSinTurno', 'turnoNoRadio', {
      operadores_uids: ['uBrigTesla'],
      operadores_claves: [''],
      abierto_por_uid: 'uBrigTesla',
    }),
  );
  b.update(doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'), {
    turno_activo_id: 'turnoNoRadio',
    actualizado_en: serverTimestamp(),
  });
  await assertFails(b.commit());
});

test('T32: Primer turno rechazado si autor falta en operadores_uids, si excede 3 operadores o si incluye operador inválido', async () => {
  await sembrarRfc02();
  const f = db('uBrigTeslaRadio');

  // Autor no incluido en operadores_uids en primer turno
  const b1 = writeBatch(f);
  b1.set(
    doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/tSinAutor'),
    turnoCecomBase('evGuardiaSinTurno', 'tSinAutor', {
      operadores_uids: ['uBrigTeslaRadio2'],
      operadores_claves: ['TESLA-102'],
    }),
  );
  b1.update(doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'), {
    turno_activo_id: 'tSinAutor',
    actualizado_en: serverTimestamp(),
  });
  await assertFails(b1.commit());

  // Más de 3 operadores
  const b2 = writeBatch(f);
  b2.set(
    doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/tCuatro'),
    turnoCecomBase('evGuardiaSinTurno', 'tCuatro', {
      operadores_uids: ['uBrigTeslaRadio', 'uBrigTeslaRadio2', 'uBrigTeslaRadio3', 'uJefeTeslaRadio'],
      operadores_claves: ['T1', 'T2', 'T3', 'T4'],
    }),
  );
  b2.update(doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'), {
    turno_activo_id: 'tCuatro',
    actualizado_en: serverTimestamp(),
  });
  await assertFails(b2.commit());

  // Operador inválido (Socorros sin autorizado_radio; inversión RFC-03A: uBrigSocorrosRadio ahora es válido)
  const b3 = writeBatch(f);
  b3.set(
    doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/tSocorros'),
    turnoCecomBase('evGuardiaSinTurno', 'tSocorros', {
      operadores_uids: ['uBrigTeslaRadio', 'uBrigSocorros'],
      operadores_claves: ['TESLA-101', 'SOC-01'],
    }),
  );
  b3.update(doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'), {
    turno_activo_id: 'tSocorros',
    actualizado_en: serverTimestamp(),
  });
  await assertFails(b3.commit());
});

test('T33: Apertura de turno rechazada si NO actualiza turno_activo_id del evento en el mismo batch', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/tSolo'),
      turnoCecomBase('evGuardiaSinTurno', 'tSolo'),
    ),
  );
});

test('T34: uBrigTeslaRadio2 realiza relevo atómico cerrando turno anterior y abriendo nuevo turno', async () => {
  await sembrarRfc02();
  const f = db('uBrigTeslaRadio2');
  const b = writeBatch(f);
  b.update(doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'), {
    estado: 'Cerrado',
    entrega: entregaTurnoValida('uBrigTeslaRadio2', 'Operador 2'),
    cerrado_por_uid: 'uBrigTeslaRadio2',
    cerrado_en: serverTimestamp(),
    actualizado_en: serverTimestamp(),
  });
  b.set(
    doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia2'),
    turnoCecomBase('evGuardia', 'turnoGuardia2', {
      operadores_uids: ['uBrigTeslaRadio2'],
      operadores_claves: ['TESLA-102'],
      relevo_de: 'turnoGuardia1',
      abierto_por_uid: 'uBrigTeslaRadio2',
    }),
  );
  b.update(doc(f, 'tesla_eventos_cecom/evGuardia'), {
    turno_activo_id: 'turnoGuardia2',
    actualizado_en: serverTimestamp(),
  });
  await assertSucceeds(b.commit());
});

test('T35: Relevo rechazado si no cierra turno anterior o si relevo_de no coincide con turno_activo_id', async () => {
  await sembrarRfc02();
  const f = db('uBrigTeslaRadio2');

  // No cierra turnoGuardia1
  const b1 = writeBatch(f);
  b1.set(
    doc(f, 'tesla_eventos_cecom/evGuardia/turnos/tRelevoMal1'),
    turnoCecomBase('evGuardia', 'tRelevoMal1', {
      operadores_uids: ['uBrigTeslaRadio2'],
      operadores_claves: ['TESLA-102'],
      relevo_de: 'turnoGuardia1',
      abierto_por_uid: 'uBrigTeslaRadio2',
    }),
  );
  b1.update(doc(f, 'tesla_eventos_cecom/evGuardia'), {
    turno_activo_id: 'tRelevoMal1',
    actualizado_en: serverTimestamp(),
  });
  await assertFails(b1.commit());

  // relevo_de incorrecto
  const b2 = writeBatch(f);
  b2.update(doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'), {
    estado: 'Cerrado',
    entrega: entregaTurnoValida('uBrigTeslaRadio2', 'Operador 2'),
    cerrado_por_uid: 'uBrigTeslaRadio2',
    cerrado_en: serverTimestamp(),
    actualizado_en: serverTimestamp(),
  });
  b2.set(
    doc(f, 'tesla_eventos_cecom/evGuardia/turnos/tRelevoMal2'),
    turnoCecomBase('evGuardia', 'tRelevoMal2', {
      operadores_uids: ['uBrigTeslaRadio2'],
      operadores_claves: ['TESLA-102'],
      relevo_de: 'otroTurnoInexistente',
      abierto_por_uid: 'uBrigTeslaRadio2',
    }),
  );
  b2.update(doc(f, 'tesla_eventos_cecom/evGuardia'), {
    turno_activo_id: 'tRelevoMal2',
    actualizado_en: serverTimestamp(),
  });
  await assertFails(b2.commit());
});

test('T36: Cierre de turno aislado sin relevo ni cierre de evento es rechazado', async () => {
  await sembrarRfc02();
  await assertFails(
    updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'), {
      estado: 'Cerrado',
      entrega: entregaTurnoValida('uBrigTeslaRadio', 'Operador 1'),
      cerrado_por_uid: 'uBrigTeslaRadio',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T37: Borrar turnos está prohibido incluso para uAdminCap', async () => {
  await sembrarRfc02();
  await assertFails(
    deleteDoc(doc(db('uAdminCap'), 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1')),
  );
});

// ── Canales Radio v2 (4: T38–T41) ────────────────────────────────────────────

test('T38: uJefeTesla (sin autorizado_radio) y uBrigTeslaRadio pueden crear y actualizar canales v2 en evento abierto', async () => {
  await sembrarRfc02();
  await assertSucceeds(
    setDoc(
      doc(db('uJefeTesla'), 'canales_radio/canalV2Jefe'),
      canalRadioV2Base('canalV2Jefe', {
        creado_por: 'Jefe Tesla',
        creado_por_uid: 'uJefeTesla',
      }),
    ),
  );
  await assertSucceeds(
    updateDoc(doc(db('uBrigTeslaRadio'), 'canales_radio/canalV2Jefe'), {
      unidades_participantes: arrayUnion('TESLA-102'),
      frecuencia_etiqueta: 'CH-2',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T39: uBrigTesla (sin radio) puede leer y listar canales v2 por evento_id, pero NO crear ni actualizar', async () => {
  await sembrarRfc02();
  const snap = await assertSucceeds(
    getDocs(
      query(collection(db('uBrigTesla'), 'canales_radio'), where('evento_id', '==', 'evGuardia')),
    ),
  );
  assert.equal(snap.docs.length, 1);

  await assertFails(
    setDoc(
      doc(db('uBrigTesla'), 'canales_radio/canalV2BrigBad'),
      canalRadioV2Base('canalV2BrigBad', { creado_por_uid: 'uBrigTesla' }),
    ),
  );
  await assertFails(
    updateDoc(doc(db('uBrigTesla'), 'canales_radio/canalV2Guardia'), {
      frecuencia_etiqueta: 'CH-9',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T40: Canal v2 rechazado en evento Cerrada, con operativo_id incoherente o con operativo Finalizado', async () => {
  await sembrarRfc02();
  // Evento cerrado
  await assertFails(
    setDoc(
      doc(db('uJefeTesla'), 'canales_radio/canalEnCerrado'),
      canalRadioV2Base('canalEnCerrado', {
        evento_id: 'evCerrado',
        creado_por_uid: 'uJefeTesla',
      }),
    ),
  );
  // Guardia con operativo_id no nulo
  await assertFails(
    setDoc(
      doc(db('uJefeTesla'), 'canales_radio/canalIncoherente'),
      canalRadioV2Base('canalIncoherente', {
        evento_id: 'evGuardia',
        operativo_id: 'opActivo',
        creado_por_uid: 'uJefeTesla',
      }),
    ),
  );
  // Operativo ya finalizado en SABUPC
  await assertFails(
    setDoc(
      doc(db('uJefeTesla'), 'canales_radio/canalOpFin'),
      canalRadioV2Base('canalOpFin', {
        evento_id: 'evOpYaFinalizado',
        operativo_id: 'opFinalizado',
        creado_por_uid: 'uJefeTesla',
      }),
    ),
  );
});

test('T41: uBrigSocorros (sin radio) NO puede leer canales v2 y delete en canales_radio falla para Admin', async () => {
  await sembrarRfc02();
  await assertFails(getDoc(doc(db('uBrigSocorros'), 'canales_radio/canalV2Guardia')));
  await assertFails(deleteDoc(doc(db('uAdminCap'), 'canales_radio/canalV2Guardia')));
});

// ── Bitácora Radio v2 (10: T42–T51) ──────────────────────────────────────────

test('T42: uBrigTeslaRadio crea registro bitácora v2 en Guardia (operativo_id: null, version_esquema: 2)', async () => {
  await sembrarRfc02();
  await assertSucceeds(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regV2Nuevo'),
      registroRadioV2Base('regV2Nuevo'),
    ),
  );
});

test('T43: uJefeTesla SIN autorizado_radio NO puede crear registro en bitácora v2, pero sí puede leerlo', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(
      doc(db('uJefeTesla'), 'bitacora_radio_registros/regV2JefeSinRadio'),
      registroRadioV2Base('regV2JefeSinRadio', {
        registrado_por: 'Jefe Tesla',
        registrado_por_uid: 'uJefeTesla',
      }),
    ),
  );
  const snap = await assertSucceeds(
    getDoc(doc(db('uJefeTesla'), 'bitacora_radio_registros/regV2Guardia')),
  );
  assert.equal(snap.data().version_esquema, 2);
});

test('T44: uBrigTesla (sin radio) puede leer y listar registros v2 filtrando por evento_id', async () => {
  await sembrarRfc02();
  const snap = await assertSucceeds(
    getDocs(
      query(
        collection(db('uBrigTesla'), 'bitacora_radio_registros'),
        where('evento_id', '==', 'evGuardia'),
        orderBy('creado_en', 'desc'),
      ),
    ),
  );
  assert.equal(snap.docs.length, 1);
});

test('T45: create bitácora v2 rechazado si triage_pendiente=true con requiere_seguimiento=false o con campos de edición/atención prellenados', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regTriageBad'),
      registroRadioV2Base('regTriageBad', {
        triage_pendiente: true,
        requiere_seguimiento: false,
      }),
    ),
  );
  await assertFails(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regEditBad'),
      registroRadioV2Base('regEditBad', {
        fue_editado: true,
        actividad_original_respaldo: 'previo',
      }),
    ),
  );
});

test('T46: create bitácora v2 rechazado en evento Cerrada o con operativo_id incoherente', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regEnCerrado'),
      registroRadioV2Base('regEnCerrado', {
        canal_id: 'canalV2Cerrado',
        evento_id: 'evCerrado',
      }),
    ),
  );
  await assertFails(
    setDoc(
      doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regOpBad'),
      registroRadioV2Base('regOpBad', {
        evento_id: 'evOpAbierto',
        operativo_id: null,
      }),
    ),
  );
});

test('T47: Edición auditada v2 permitida para autor, uJefeTesla y uAdminCap con motivo_edicion válido', async () => {
  await sembrarRfc02();
  // 1ra edición por el autor
  await assertSucceeds(
    updateDoc(doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regV2Guardia'), {
      actividades: '70 51R en acceso norte',
      claves_detectadas: ['70', '51R'],
      fue_editado: true,
      actividad_original_respaldo: '70 51R en base',
      editado_en: serverTimestamp(),
      editado_por: 'Operador Tesla',
      editado_por_uid: 'uBrigTeslaRadio',
      motivo_edicion: 'Precisión de ubicación reportada',
      actualizado_en: serverTimestamp(),
    }),
  );
  // 2da edición por uJefeTesla preservando actividad_original_respaldo inmutable
  await assertSucceeds(
    updateDoc(doc(db('uJefeTesla'), 'bitacora_radio_registros/regV2Guardia'), {
      actividades: '70 51R en acceso norte puerta 2',
      fue_editado: true,
      actividad_original_respaldo: '70 51R en base',
      editado_en: serverTimestamp(),
      editado_por: 'Jefe Tesla',
      editado_por_uid: 'uJefeTesla',
      motivo_edicion: 'Corrección de referencia de puerta',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T48: Edición auditada v2 rechazada para otro operador no autor, con motivo corto o alterando hora_original / respaldo original', async () => {
  await sembrarRfc02();
  // Otro operador (no autor, no Jefe, no Admin)
  await assertFails(
    updateDoc(doc(db('uBrigTeslaRadio2'), 'bitacora_radio_registros/regV2Guardia'), {
      actividades: 'Editado por tercero',
      fue_editado: true,
      actividad_original_respaldo: '70 51R en base',
      editado_en: serverTimestamp(),
      editado_por: 'Operador 2',
      editado_por_uid: 'uBrigTeslaRadio2',
      motivo_edicion: 'Intento de tercero',
      actualizado_en: serverTimestamp(),
    }),
  );
  // Motivo menor a 3 caracteres
  await assertFails(
    updateDoc(doc(db('uBrigTeslaRadio'), 'bitacora_radio_registros/regV2Guardia'), {
      actividades: 'Texto editado',
      fue_editado: true,
      actividad_original_respaldo: '70 51R en base',
      editado_en: serverTimestamp(),
      editado_por: 'Operador Tesla',
      editado_por_uid: 'uBrigTeslaRadio',
      motivo_edicion: 'ok',
      actualizado_en: serverTimestamp(),
    }),
  );
  // Alterar hora_original
  await assertFails(
    updateDoc(doc(db('uAdminCap'), 'bitacora_radio_registros/regV2Guardia'), {
      hora_original: '15:00:00',
      actividades: 'Texto editado',
      fue_editado: true,
      actividad_original_respaldo: '70 51R en base',
      editado_en: serverTimestamp(),
      editado_por: 'Admin Cap',
      editado_por_uid: 'uAdminCap',
      motivo_edicion: 'Intento de cambiar hora',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T49: Seguimiento v2 permite a puedeRadioTesla marcar seguimiento/triage y luego marcar atendido', async () => {
  await sembrarRfc02();
  await assertSucceeds(
    updateDoc(doc(db('uBrigTeslaRadio2'), 'bitacora_radio_registros/regV2Guardia'), {
      requiere_seguimiento: true,
      triage_pendiente: true,
      actualizado_en: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    updateDoc(doc(db('uBrigTeslaRadio2'), 'bitacora_radio_registros/regV2Guardia'), {
      requiere_seguimiento: false,
      triage_pendiente: false,
      atendido_en: serverTimestamp(),
      atendido_por: 'Operador 2',
      atendido_por_uid: 'uBrigTeslaRadio2',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T50: update bitácora v2 (edición o seguimiento) rechazado en evento Cerrada incluso para uAdminCap', async () => {
  await sembrarRfc02();
  await assertFails(
    updateDoc(doc(db('uAdminCap'), 'bitacora_radio_registros/regV2Cerrado'), {
      actividades: 'Edición tras cierre',
      fue_editado: true,
      actividad_original_respaldo: '70 51R en base',
      editado_en: serverTimestamp(),
      editado_por: 'Admin Cap',
      editado_por_uid: 'uAdminCap',
      motivo_edicion: 'Corrección tardía',
      actualizado_en: serverTimestamp(),
    }),
  );
  await assertFails(
    updateDoc(doc(db('uAdminCap'), 'bitacora_radio_registros/regV2Cerrado'), {
      requiere_seguimiento: true,
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T51: delete en bitacora_radio_registros está denegado incluso para uAdminCap', async () => {
  await sembrarRfc02();
  await assertFails(deleteDoc(doc(db('uAdminCap'), 'bitacora_radio_registros/regV2Guardia')));
});

// ── Catálogo ReBaCE y versión (4: T52–T55) ───────────────────────────────────

test('T52: uBrigTesla (sin radio) puede leer y listar catalogo_claves', async () => {
  await sembrarRfc02();
  const snapDoc = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'catalogo_claves/clave_70')));
  assert.equal(snapDoc.data().codigo, '70');
  const snapList = await assertSucceeds(getDocs(collection(db('uBrigTesla'), 'catalogo_claves')));
  assert.equal(snapList.docs.length, 1);
});

test('T53: uJefeTesla puede crear, actualizar y eliminar en catalogo_claves y registrar EDICION_CATALOGO_CLAVES', async () => {
  await sembrarRfc02();
  const f = db('uJefeTesla');
  await assertSucceeds(
    setDoc(doc(f, 'catalogo_claves/clave_71'), {
      id: 'clave_71',
      tabla: 'codigos_1_100',
      codigo: '71',
      significado: 'Mensaje recibido',
      categoria: 'General',
      es_basico: true,
      orden: 71,
    }),
  );
  await assertSucceeds(
    updateDoc(doc(f, 'catalogo_claves/clave_71'), {
      significado: 'Mensaje recibido y confirmado',
    }),
  );
  await assertSucceeds(
    setDoc(doc(f, 'auditoria_eventos/audClave1'), {
      tipo: 'EDICION_CATALOGO_CLAVES',
      actor_uid: 'uJefeTesla',
      actor_nombre: 'Jefe Tesla',
      objetivo_uid: 'clave_71',
      objetivo_nombre: 'Clave 71',
      detalle: 'Alta y edición de clave',
      creado_en: serverTimestamp(),
    }),
  );
  await assertSucceeds(deleteDoc(doc(f, 'catalogo_claves/clave_71')));
});

test('T54: uJefeTesla puede escribir catalogos/claves_version pero NO otros catálogos ni borrarlo', async () => {
  await sembrarRfc02();
  const f = db('uJefeTesla');
  await assertSucceeds(
    setDoc(doc(f, 'catalogos/claves_version'), {
      id: 'claves_version',
      nombre: 'Versión ReBaCE',
      items: ['2026-12-07'],
      actualizado_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
    }),
  );
  await assertFails(
    setDoc(doc(f, 'catalogos/subgrupos'), {
      id: 'subgrupos',
      nombre: 'Subgrupos alterados',
      items: ['Alfa 1', 'Hack'],
      actualizado_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
    }),
  );
  await assertFails(deleteDoc(doc(f, 'catalogos/claves_version')));
});

test('T55: uBrigTesla y uJefeSocorros NO pueden escribir en catalogo_claves ni en catalogos/claves_version', async () => {
  await sembrarRfc02();
  await assertFails(
    setDoc(doc(db('uBrigTesla'), 'catalogo_claves/clave_99'), {
      id: 'clave_99',
      tabla: 'codigos_1_100',
      codigo: '99',
      significado: 'Prueba',
      categoria: 'General',
      es_basico: false,
      orden: 99,
    }),
  );
  await assertFails(
    setDoc(doc(db('uJefeSocorros'), 'catalogos/claves_version'), {
      id: 'claves_version',
      nombre: 'Intento Socorros',
      items: ['1'],
      actualizado_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeSocorros',
    }),
  );
});

// ── Proyección tesla_operadores_radio y tesla_config (4: T56–T59) ────────────

test('T56: uJefeTesla proyecta operador Tesla válido en tesla_operadores_radio + auditoría SYNC_OPERADORES_RADIO y uBrigTesla lo consulta', async () => {
  await sembrarRfc02();
  const f = db('uJefeTesla');
  const b = writeBatch(f);
  b.set(doc(f, 'tesla_operadores_radio/uBrigTeslaRadio'), {
    uid: 'uBrigTeslaRadio',
    nombre_completo: 'Integrante Prueba',
    clave_radio: 'TESLA-101',
    activo: true,
    actualizado_por_uid: 'uJefeTesla',
    actualizado_en: serverTimestamp(),
  });
  b.set(doc(f, 'auditoria_eventos/audSync1'), {
    tipo: 'SYNC_OPERADORES_RADIO',
    actor_uid: 'uJefeTesla',
    actor_nombre: 'Jefe Tesla',
    objetivo_uid: 'uBrigTeslaRadio',
    objetivo_nombre: 'Integrante Prueba',
    detalle: 'Sincronización de operador activo',
    creado_en: serverTimestamp(),
  });
  await assertSucceeds(b.commit());

  const snap = await assertSucceeds(getDocs(collection(db('uBrigTesla'), 'tesla_operadores_radio')));
  assert.equal(snap.docs.length, 1);
});

test('T57: uJefeTesla rechazado al proyectar activo=true sin radio, fuera de Tesla o al intentar delete', async () => {
  await sembrarRfc02();
  const f = db('uJefeTesla');
  // activo=true para usuario Tesla sin autorizado_radio
  await assertFails(
    setDoc(doc(f, 'tesla_operadores_radio/uBrigTesla'), {
      uid: 'uBrigTesla',
      nombre_completo: 'Integrante Prueba',
      clave_radio: '',
      activo: true,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    }),
  );
  // Usuario fuera de Tesla (Socorros)
  await assertFails(
    setDoc(doc(f, 'tesla_operadores_radio/uBrigSocorros'), {
      uid: 'uBrigSocorros',
      nombre_completo: 'Integrante Socorros',
      clave_radio: '',
      activo: false,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    }),
  );
  // Crear inactivo válido para Tesla sí pasa, pero delete falla para Jefe
  await assertSucceeds(
    setDoc(doc(f, 'tesla_operadores_radio/uBrigTesla'), {
      uid: 'uBrigTesla',
      nombre_completo: 'Integrante Prueba',
      clave_radio: '',
      activo: false,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    }),
  );
  await assertFails(deleteDoc(doc(f, 'tesla_operadores_radio/uBrigTesla')));
});

test('T58: uAdminCap puede proyectar y borrar en tesla_operadores_radio y escribir en tesla_config/app', async () => {
  await sembrarRfc02();
  const f = db('uAdminCap');
  await assertSucceeds(
    setDoc(doc(f, 'tesla_operadores_radio/uAdminCap'), {
      uid: 'uAdminCap',
      nombre_completo: 'Admin Cap',
      clave_radio: 'ADMIN-01',
      activo: true,
      actualizado_por_uid: 'uAdminCap',
      actualizado_en: serverTimestamp(),
    }),
  );
  await assertSucceeds(deleteDoc(doc(f, 'tesla_operadores_radio/uAdminCap')));
  await assertSucceeds(
    setDoc(doc(f, 'tesla_config/app'), {
      version_minima: '0.2.0',
      mantenimiento: false,
      mensaje_aviso: 'Actualización disponible',
      actualizado_por_uid: 'uAdminCap',
      actualizado_en: serverTimestamp(),
    }),
  );
});

test('T59: uBrigTesla puede leer tesla_config/app pero list falla y uBrigSocorros NO puede leerlo', async () => {
  await sembrarRfc02();
  const snap = await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'tesla_config/app')));
  assert.equal(snap.data().version_minima, '0.1.0');
  await assertFails(getDocs(collection(db('uBrigTesla'), 'tesla_config')));
  await assertFails(getDoc(doc(db('uBrigSocorros'), 'tesla_config/app')));
  await assertFails(deleteDoc(doc(db('uAdminCap'), 'tesla_config/app')));
});

// -----------------------------------------------------------------------------
// Suite RFC-04: Tablero de Despliegue, Hitos Operativos y Plantillas (28 casos)
// -----------------------------------------------------------------------------

function unidadDespliegueBase(eventoId, unidadId, extra = {}) {
  return {
    id: unidadId,
    evento_id: eventoId,
    indicativo: 'UCOL-01',
    tipo: 'Equipo',
    estado_unidad: 'En base',
    estado_radio: 'OK',
    ubicacion_19_texto: '',
    ubicacion_19_hora_local: null,
    ubicacion_19_en: null,
    ubicacion_19_por: null,
    ubicacion_19_por_uid: null,
    encargado_nombre: 'Juan Pérez',
    radiocomunicadores: ['TESLA-101'],
    cantidad_personal: 4,
    maquinaria_unidad_id: null,
    notas: '',
    orden: 1,
    extras: {},
    creado_por_uid: 'uBrigTeslaRadio',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uBrigTeslaRadio',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function hitoOperativoBase(eventoId, hitoId, extra = {}) {
  return {
    id: hitoId,
    evento_id: eventoId,
    descripcion: 'Instalación de Puesto de Mando',
    hora_programada: '08:00',
    hora_real: null,
    hora_real_registrada_en: null,
    estado: 'Pendiente',
    unidad_responsable: '58A',
    notas: '',
    orden: 1,
    extras: {},
    creado_por: 'Operador Tesla',
    creado_por_uid: 'uBrigTeslaRadio',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uBrigTeslaRadio',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function plantillaUnidadesBase(plantillaId, extra = {}) {
  return {
    id: plantillaId,
    nombre: 'Carrera Universitaria Base',
    descripcion: 'Despliegue estándar de ruta y puesto de mando',
    unidades_base: [
      { indicativo: '58A', tipo: 'Mando', orden: 1 },
      { indicativo: 'UCOL-01', tipo: 'Equipo', orden: 2 },
    ],
    hitos_base: [{ descripcion: 'Apertura de red', hora_programada: '07:00', orden: 1 }],
    extras: {},
    creado_por_uid: 'uJefeTesla',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uJefeTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

async function sembrarRfc04() {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evGuardia/unidades/uBase1'),
      unidadDespliegueBase('evGuardia', 'uBase1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evCerrado/unidades/uCerrada1'),
      unidadDespliegueBase('evCerrado', 'uCerrada1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evOpYaFinalizado/unidades/uOpFin1'),
      unidadDespliegueBase('evOpYaFinalizado', 'uOpFin1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evGuardia/hitos/hBase1'),
      hitoOperativoBase('evGuardia', 'hBase1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evCerrado/hitos/hCerrado1'),
      hitoOperativoBase('evCerrado', 'hCerrado1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_eventos_cecom/evOpYaFinalizado/hitos/hOpFin1'),
      hitoOperativoBase('evOpYaFinalizado', 'hOpFin1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_plantillas_unidades/tplBase1'),
      plantillaUnidadesBase('tplBase1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
  });
}

describe('RFC-04: Despliegue, Hitos y Plantillas', () => {
  beforeEach(async () => {
    await sembrarRfc02();
    await sembrarRfc04();
  });

  // ── Unidades (12) ──────────────────────────────────────────────────────────

  test('R04-01: Operador autorizado crea unidad en Guardia', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/unidades/uNueva1'),
        unidadDespliegueBase('evGuardia', 'uNueva1'),
      ),
    );
  });

  test('R04-02: Jefe sin autorizado_radio crea unidad en Operativo activo', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_eventos_cecom/evOpAbierto/unidades/uOp1'),
        unidadDespliegueBase('evOpAbierto', 'uOp1', {
          indicativo: '58A',
          tipo: 'Mando',
          creado_por_uid: 'uJefeTesla',
          actualizado_por_uid: 'uJefeTesla',
        }),
      ),
    );
  });

  test('R04-03: Brigadista sin radio lee unidades pero falla al crear', async () => {
    const snap = await assertSucceeds(
      getDocs(collection(db('uBrigTesla'), 'tesla_eventos_cecom/evGuardia/unidades')),
    );
    assert.equal(snap.docs.length, 1);

    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_eventos_cecom/evGuardia/unidades/uBrigFail'),
        unidadDespliegueBase('evGuardia', 'uBrigFail', {
          creado_por_uid: 'uBrigTesla',
          actualizado_por_uid: 'uBrigTesla',
        }),
      ),
    );
  });

  test('R04-04: Usuario de Socorros falla al leer unidades', async () => {
    await assertFails(
      getDoc(doc(db('uBrigSocorros'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1')),
    );
    await assertFails(
      getDocs(collection(db('uJefeSocorros'), 'tesla_eventos_cecom/evGuardia/unidades')),
    );
  });

  test('R04-05: Actualización quirúrgica de 19 con request.time', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1'), {
        ubicacion_19_texto: 'Explanada Rectoría',
        ubicacion_19_hora_local: '09:30',
        ubicacion_19_en: serverTimestamp(),
        ubicacion_19_por: 'Operador Tesla',
        ubicacion_19_por_uid: 'uBrigTeslaRadio',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-06: Actualizar 19 falsificando ubicacion_19_por_uid ajeno falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1'), {
        ubicacion_19_texto: 'Puerta Norte',
        ubicacion_19_hora_local: '09:35',
        ubicacion_19_en: serverTimestamp(),
        ubicacion_19_por: 'Jefe Tesla',
        ubicacion_19_por_uid: 'uJefeTesla',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-07: Cambio de estado_radio sin tocar 19', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1'), {
        estado_radio: 'Intermitente',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-08: Intentar mutar creado_por_uid o creado_en falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1'), {
        creado_por_uid: 'uJefeTesla',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1'), {
        creado_en: serverTimestamp(),
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-09: Crear unidad con cantidad_personal: -1 o extras > 20 llaves falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/unidades/uNeg'),
        unidadDespliegueBase('evGuardia', 'uNeg', { cantidad_personal: -1 }),
      ),
    );
    const extras21 = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, i]));
    await assertFails(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/unidades/uExtras'),
        unidadDespliegueBase('evGuardia', 'uExtras', { extras: extras21 }),
      ),
    );
  });

  test('R04-10: Admin intenta crear/actualizar unidad en evento Cerrada falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uAdminCap'), 'tesla_eventos_cecom/evCerrado/unidades/uAdminCerrada'),
        unidadDespliegueBase('evCerrado', 'uAdminCerrada', {
          creado_por_uid: 'uAdminCap',
          actualizado_por_uid: 'uAdminCap',
        }),
      ),
    );
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'tesla_eventos_cecom/evCerrado/unidades/uCerrada1'), {
        estado_radio: 'Sin contacto',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-11: Operador intenta actualizar unidad cuando el operativo vinculado pasó a Finalizado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evOpYaFinalizado/unidades/uOpFin1'), {
        estado_unidad: 'Retirada',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-12: Jefe intenta delete unidad falla', async () => {
    await assertFails(
      deleteDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardia/unidades/uBase1')),
    );
  });

  // ── Hitos (10) ─────────────────────────────────────────────────────────────

  test('R04-13: Operador autorizado crea hito Pendiente', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/hitos/hNuevo1'),
        hitoOperativoBase('evGuardia', 'hNuevo1'),
      ),
    );
  });

  test('R04-14: Jefe crea hito', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_eventos_cecom/evOpAbierto/hitos/hJefe1'),
        hitoOperativoBase('evOpAbierto', 'hJefe1', {
          creado_por: 'Jefe Tesla',
          creado_por_uid: 'uJefeTesla',
          actualizado_por_uid: 'uJefeTesla',
        }),
      ),
    );
  });

  test('R04-15: Brigadista sin radio lee hitos pero falla al crear', async () => {
    const snap = await assertSucceeds(
      getDocs(collection(db('uBrigTesla'), 'tesla_eventos_cecom/evGuardia/hitos')),
    );
    assert.equal(snap.docs.length, 1);

    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_eventos_cecom/evGuardia/hitos/hBrigFail'),
        hitoOperativoBase('evGuardia', 'hBrigFail', {
          creado_por: 'Brigadista',
          creado_por_uid: 'uBrigTesla',
          actualizado_por_uid: 'uBrigTesla',
        }),
      ),
    );
  });

  test('R04-16: Marcar hito Cumplido con hora_real y hora_real_registrada_en == request.time', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/hitos/hBase1'), {
        estado: 'Cumplido',
        hora_real: '08:05',
        hora_real_registrada_en: serverTimestamp(),
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-17: Marcar hito Cumplido con hora_real: null falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/hitos/hBase1'), {
        estado: 'Cumplido',
        hora_real: null,
        hora_real_registrada_en: serverTimestamp(),
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-18: hora_programada mal formada ("8:00" o "29:00") falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/hitos/hHora1'),
        hitoOperativoBase('evGuardia', 'hHora1', { hora_programada: '8:00' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evGuardia/hitos/hHora2'),
        hitoOperativoBase('evGuardia', 'hHora2', { hora_programada: '29:00' }),
      ),
    );
  });

  test('R04-19: Mutar creado_por o evento_id en hito falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardia/hitos/hBase1'), {
        creado_por: 'Alterado',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_eventos_cecom/evGuardia/hitos/hBase1'), {
        evento_id: 'evOpAbierto',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-20: Actualizar hito en evento Cerrada (incluso Admin) falla', async () => {
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'tesla_eventos_cecom/evCerrado/hitos/hCerrado1'), {
        estado: 'Cancelado',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-21: Actualizar hito con operativo Finalizado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_eventos_cecom/evOpYaFinalizado/hitos/hOpFin1'), {
        estado: 'En curso',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-22: delete hito falla', async () => {
    await assertFails(
      deleteDoc(doc(db('uAdminCap'), 'tesla_eventos_cecom/evGuardia/hitos/hBase1')),
    );
  });

  // ── Plantillas (6) ─────────────────────────────────────────────────────────

  test('R04-23: Brigadista Tesla lee plantillas', async () => {
    const snap = await assertSucceeds(
      getDocs(collection(db('uBrigTesla'), 'tesla_plantillas_unidades')),
    );
    assert.equal(snap.docs.length, 1);
  });

  test('R04-24: Brigadista con autorizado_radio intenta crear plantilla falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTeslaRadio'), 'tesla_plantillas_unidades/tplBrigFail'),
        plantillaUnidadesBase('tplBrigFail', {
          creado_por_uid: 'uBrigTeslaRadio',
          actualizado_por_uid: 'uBrigTeslaRadio',
        }),
      ),
    );
  });

  test('R04-25: Jefe Tesla crea plantilla válida', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_plantillas_unidades/tplNueva1'),
        plantillaUnidadesBase('tplNueva1'),
      ),
    );
  });

  test('R04-26: Jefe Tesla edita plantilla preservando creado_por_uid', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_plantillas_unidades/tplBase1'), {
        nombre: 'Carrera Universitaria v2',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_plantillas_unidades/tplBase1'), {
        creado_por_uid: 'uAdminCap',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R04-27: Jefe intenta crear plantilla con unidades_base: [] falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_plantillas_unidades/tplVacia'),
        plantillaUnidadesBase('tplVacia', { unidades_base: [] }),
      ),
    );
  });

  test('R04-28: Jefe Tesla elimina plantilla y usuario de otra ayudantía falla al leer', async () => {
    await assertFails(getDoc(doc(db('uBrigSocorros'), 'tesla_plantillas_unidades/tplBase1')));
    await assertFails(getDocs(collection(db('uJefeSocorros'), 'tesla_plantillas_unidades')));
    await assertSucceeds(deleteDoc(doc(db('uJefeTesla'), 'tesla_plantillas_unidades/tplBase1')));
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-05: Triage CECOM, Privacidad por Cierre y Configuración (32 casos)
// -----------------------------------------------------------------------------

function sampleValido(extra = {}) {
  return {
    signos_sintomas: 'Mareo y taquicardia leve',
    alergias: 'Ninguna',
    medicamentos: 'Ninguno',
    padecimientos_previos: 'Ninguno',
    ultima_ingesta: 'Desayuno 08:00',
    eventos_relacionados: 'Carrera bajo sol',
    ...extra,
  };
}

function triageOperativoBase(eventoId, triageId, extra = {}) {
  return {
    id: triageId,
    contexto_tipo: 'EventoCecom',
    evento_id: eventoId,
    contexto_path: `tesla_eventos_cecom/${eventoId}`,
    operativo_id: null,
    ayudantia_registra: 'Tesla',
    folio: `TRG-${triageId.slice(-6).toUpperCase()}`,
    radio_registro_id: null,
    color_start: 'Verde',
    color_start_inicial: 'Verde',
    historial_color: [{ color: 'Verde', hora_local: '10:00:00', uid: 'uBrigTesla' }],
    lugar_id: 'lug_rectoria',
    lugar_texto: 'Explanada Rectoría',
    actividad_rol: 'Corredor',
    tipo_lesion_id: 'les_deshidratacion',
    tipo_lesion_texto: 'Deshidratación leve',
    unidad_atiende: 'UCOL-01',
    estado_final: 'En atención',
    destino: '',
    ambulancia: '',
    hora_registro_local: '10:00:00',
    hora_entrega_sample_local: null,
    hora_entrega_sample_en: null,
    hora_cierre_atencion_local: null,
    hora_cierre_atencion_en: null,
    tiene_datos_privados: false,
    extras: {},
    version_esquema: 1,
    creado_por: 'Brigadista Tesla',
    creado_por_uid: 'uBrigTesla',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function triagePrivadoBase(eventoId, triageId, extra = {}) {
  return {
    triage_id: triageId,
    evento_id: eventoId,
    contexto_path: `tesla_eventos_cecom/${eventoId}`,
    es_no_identificado: false,
    nombre_paciente: 'Paciente Prueba',
    edad_anios: 21,
    sexo: 'M',
    es_menor_edad: false,
    acompanante_tutor: '',
    descripcion_lesion: 'Lipothimia leve en punto de hidratación',
    signos_vitales: [{ fc: 92, spo2: 98, hora_local: '10:05:00' }],
    sample: sampleValido(),
    atencion_brindada: 'Hidratación oral y reposo a la sombra',
    aviso_privacidad_version: 'v1.0',
    extras: {},
    creado_por_uid: 'uBrigTesla',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function triageAvisoValido(actorUid, extra = {}) {
  return {
    id: 'aviso_privacidad',
    titulo: 'Aviso de Privacidad Simplificado BUPC',
    texto_corto: 'Datos recabados únicamente para atención prehospitalaria.',
    texto_completo: 'Texto completo del aviso de privacidad institucional UdeC / BUPC.',
    version: 'v1.0',
    responsable_institucional: 'Brigada Universitaria de Protección Civil UdeC',
    retencion_dias: 365,
    actualizado_en: serverTimestamp(),
    actualizado_por_uid: actorUid,
    ...extra,
  };
}

function triageCatalogosValido(actorUid, extra = {}) {
  return {
    id: 'catalogos',
    tipos_lesion: ['Deshidratación', 'Contusión', 'Fractura'],
    lugares: ['Explanada Rectoría', 'Polideportivo'],
    actividades_rol: ['Corredor', 'Público', 'Brigadista'],
    version: 'v1.0',
    actualizado_en: serverTimestamp(),
    actualizado_por_uid: actorUid,
    ...extra,
  };
}

async function sembrarRfc05() {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    await setDoc(
      doc(f, 'triage_registros/trGuardia1'),
      triageOperativoBase('evGuardia', 'trGuardia1', {
        tiene_datos_privados: true,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'triage_registros/trGuardia1/privado/datos'),
      triagePrivadoBase('evGuardia', 'trGuardia1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'triage_registros/trCerrado1'),
      triageOperativoBase('evCerrado', 'trCerrado1', {
        tiene_datos_privados: true,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'triage_registros/trCerrado1/privado/datos'),
      triagePrivadoBase('evCerrado', 'trCerrado1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'triage_registros/trOpFin1'),
      triageOperativoBase('evOpYaFinalizado', 'trOpFin1', {
        operativo_id: 'opFinalizado',
        tiene_datos_privados: true,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'triage_registros/trOpFin1/privado/datos'),
      triagePrivadoBase('evOpYaFinalizado', 'trOpFin1', {
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'triage_config/aviso_privacidad'),
      triageAvisoValido('uAdminCap', { actualizado_en: ahora }),
    );
    await setDoc(
      doc(f, 'triage_config/catalogos'),
      triageCatalogosValido('uJefeTesla', { actualizado_en: ahora }),
    );
  });
}

describe('RFC-05: Triage CECOM, Privacidad y Config', () => {
  beforeEach(async () => {
    await sembrarRfc02();
    await sembrarRfc05();
  });

  // ── Triage operativo (11) ──────────────────────────────────────────────────

  test('R05-01: Brigadista Tesla crea folio en Guardia', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTesla'), 'triage_registros/trNuevoGuardia'),
        triageOperativoBase('evGuardia', 'trNuevoGuardia'),
      ),
    );
  });

  test('R05-02: Crea folio en Operativo activo', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTesla'), 'triage_registros/trNuevoOp'),
        triageOperativoBase('evOpAbierto', 'trNuevoOp', {
          operativo_id: 'opActivo',
        }),
      ),
    );
  });

  test('R05-03: Crea folio en Operativo Finalizado falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'triage_registros/trOpFinFail'),
        triageOperativoBase('evOpYaFinalizado', 'trOpFinFail', {
          operativo_id: 'opFinalizado',
        }),
      ),
    );
  });

  test('R05-04: Usuario de Socorros falla al leer y crear triage_registros', async () => {
    await assertFails(getDoc(doc(db('uBrigSocorros'), 'triage_registros/trGuardia1')));
    await assertFails(
      setDoc(
        doc(db('uJefeSocorros'), 'triage_registros/trSocFail'),
        triageOperativoBase('evGuardia', 'trSocFail', {
          creado_por: 'Jefe Socorros',
          creado_por_uid: 'uJefeSocorros',
          actualizado_por_uid: 'uJefeSocorros',
        }),
      ),
    );
  });

  test('R05-05: Re-triage válido agrega entrada a historial_color', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uBrigTesla'), 'triage_registros/trGuardia1'), {
        color_start: 'Amarillo',
        historial_color: [
          { color: 'Verde', hora_local: '10:00:00', uid: 'uBrigTesla' },
          { color: 'Amarillo', hora_local: '10:15:00', uid: 'uBrigTesla' },
        ],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-06: Re-triage intentando borrar historial (size menor) falla', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uBrigTesla'), 'triage_registros/trGuardia1'), {
        color_start: 'Amarillo',
        historial_color: [
          { color: 'Verde', hora_local: '10:00:00', uid: 'uBrigTesla' },
          { color: 'Amarillo', hora_local: '10:15:00', uid: 'uBrigTesla' },
        ],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'triage_registros/trGuardia1'), {
        color_start: 'Verde',
        historial_color: [{ color: 'Verde', hora_local: '10:00:00', uid: 'uBrigTesla' }],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-07: Intentar cambiar color_start_inicial o hora_registro_local falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'triage_registros/trGuardia1'), {
        color_start_inicial: 'Rojo',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'triage_registros/trGuardia1'), {
        hora_registro_local: '11:00:00',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-08: Registrar entrega SAMPLE con request.time', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uBrigTesla'), 'triage_registros/trGuardia1'), {
        hora_entrega_sample_local: '10:20:00',
        hora_entrega_sample_en: serverTimestamp(),
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-09: extras > 20 llaves falla', async () => {
    const extras21 = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, i]));
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'triage_registros/trExtrasBad'),
        triageOperativoBase('evGuardia', 'trExtrasBad', { extras: extras21 }),
      ),
    );
  });

  test('R05-10: Admin intenta crear/editar en evento Cerrada falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uAdminCap'), 'triage_registros/trCerradoNew'),
        triageOperativoBase('evCerrado', 'trCerradoNew', {
          creado_por: 'Admin Cap',
          creado_por_uid: 'uAdminCap',
          actualizado_por_uid: 'uAdminCap',
        }),
      ),
    );
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'triage_registros/trCerrado1'), {
        estado_final: 'Alta en sitio',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-11: Jefe intenta delete triage_registros falla', async () => {
    await assertFails(deleteDoc(doc(db('uJefeTesla'), 'triage_registros/trGuardia1')));
  });

  // ── Privacidad privado/datos (14) ──────────────────────────────────────────

  test('R05-12: Batch atómico triage_registros + privado/datos en evento abierto', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'triage_registros/trBatch1'),
      triageOperativoBase('evGuardia', 'trBatch1', { tiene_datos_privados: true }),
    );
    b.set(
      doc(f, 'triage_registros/trBatch1/privado/datos'),
      triagePrivadoBase('evGuardia', 'trBatch1'),
    );
    await assertSucceeds(b.commit());
  });

  test('R05-13: Crear privado/datos con evento_id distinto al padre falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'triage_registros/trMismatch1'),
      triageOperativoBase('evGuardia', 'trMismatch1', { tiene_datos_privados: true }),
    );
    b.set(
      doc(f, 'triage_registros/trMismatch1/privado/datos'),
      triagePrivadoBase('evOpAbierto', 'trMismatch1'),
    );
    await assertFails(b.commit());
  });

  test("R05-14: Crear privado con docId != 'datos' falla", async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'triage_registros/trGuardia1/privado/otro'),
        triagePrivadoBase('evGuardia', 'trGuardia1'),
      ),
    );
  });

  test('R05-15: list sobre privado incluso Admin falla', async () => {
    await assertFails(
      getDocs(collection(db('uAdminCap'), 'triage_registros/trGuardia1/privado')),
    );
  });

  test('R05-16: Brigadista Tesla lee privado/datos con evento abierto', async () => {
    const snap = await assertSucceeds(
      getDoc(doc(db('uBrigTesla'), 'triage_registros/trGuardia1/privado/datos')),
    );
    assert.equal(snap.data().nombre_paciente, 'Paciente Prueba');
  });

  test('R05-17: Brigadista Tesla falla al leer privado/datos tras cerrar el evento CECOM', async () => {
    await assertFails(
      getDoc(doc(db('uBrigTesla'), 'triage_registros/trCerrado1/privado/datos')),
    );
  });

  test('R05-18: Brigadista Tesla falla al leer privado/datos cuando el operativo vinculado pasa a Finalizado', async () => {
    await assertFails(
      getDoc(doc(db('uBrigTesla'), 'triage_registros/trOpFin1/privado/datos')),
    );
  });

  test('R05-19: Jefe Tesla lee privado/datos en evento cerrado', async () => {
    const snap = await assertSucceeds(
      getDoc(doc(db('uJefeTesla'), 'triage_registros/trCerrado1/privado/datos')),
    );
    assert.equal(snap.exists(), true);
  });

  test('R05-20: Admin lee privado/datos en evento cerrado', async () => {
    const snap = await assertSucceeds(
      getDoc(doc(db('uAdminCap'), 'triage_registros/trCerrado1/privado/datos')),
    );
    assert.equal(snap.exists(), true);
  });

  test('R05-21: Brigadista intenta editar privado/datos en evento cerrado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'triage_registros/trCerrado1/privado/datos'), {
        atencion_brindada: 'Editado tardío',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-22: Admin intenta editar privado/datos en evento cerrado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'triage_registros/trCerrado1/privado/datos'), {
        atencion_brindada: 'Editado por admin',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R05-23: sample sin las 6 llaves exactas falla', async () => {
    const sampleIncompleto = {
      signos_sintomas: 'Mareo',
      alergias: 'Ninguna',
      medicamentos: 'Ninguno',
      padecimientos_previos: 'Ninguno',
      ultima_ingesta: '08:00',
    };
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'triage_registros/trSampleBad'),
      triageOperativoBase('evGuardia', 'trSampleBad', { tiene_datos_privados: true }),
    );
    b.set(
      doc(f, 'triage_registros/trSampleBad/privado/datos'),
      triagePrivadoBase('evGuardia', 'trSampleBad', { sample: sampleIncompleto }),
    );
    await assertFails(b.commit());
  });

  test('R05-24: Admin ejecuta delete ARCO/retención de privado/datos en evento cerrado', async () => {
    await assertSucceeds(
      deleteDoc(doc(db('uAdminCap'), 'triage_registros/trCerrado1/privado/datos')),
    );
  });

  test('R05-25: Admin intenta delete de privado/datos en evento abierto falla y Jefe intenta delete en cerrado falla', async () => {
    await assertFails(
      deleteDoc(doc(db('uAdminCap'), 'triage_registros/trGuardia1/privado/datos')),
    );
    await assertFails(
      deleteDoc(doc(db('uJefeTesla'), 'triage_registros/trCerrado1/privado/datos')),
    );
  });

  // ── Batch Clave 5 (2) ──────────────────────────────────────────────────────

  test('R05-26: Operador autorizado crea radio v2 (triage_pendiente: true) + triage_registros en un mismo writeBatch', async () => {
    const f = db('uBrigTeslaRadio');
    const b = writeBatch(f);
    b.set(
      doc(f, 'bitacora_radio_registros/regClave5Ok'),
      registroRadioV2Base('regClave5Ok', {
        actividades: '5P en Explanada Rectoría',
        claves_detectadas: ['5P'],
        requiere_seguimiento: true,
        triage_pendiente: true,
      }),
    );
    b.set(
      doc(f, 'triage_registros/trClave5Ok'),
      triageOperativoBase('evGuardia', 'trClave5Ok', {
        radio_registro_id: 'regClave5Ok',
        creado_por: 'Operador Tesla',
        creado_por_uid: 'uBrigTeslaRadio',
        actualizado_por_uid: 'uBrigTeslaRadio',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R05-27: Brigadista sin autorizado_radio falla al ejecutar el mismo batch por regla de radio', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'bitacora_radio_registros/regClave5Fail'),
      registroRadioV2Base('regClave5Fail', {
        registrado_por: 'Brigadista Tesla',
        registrado_por_uid: 'uBrigTesla',
        actividades: '5P en Explanada Rectoría',
        claves_detectadas: ['5P'],
        requiere_seguimiento: true,
        triage_pendiente: true,
      }),
    );
    b.set(
      doc(f, 'triage_registros/trClave5Fail'),
      triageOperativoBase('evGuardia', 'trClave5Fail', {
        radio_registro_id: 'regClave5Fail',
      }),
    );
    await assertFails(b.commit());
  });

  // ── triage_config (5) ──────────────────────────────────────────────────────

  test('R05-28: Brigadista Tesla lee aviso_privacidad y catalogos', async () => {
    const avisoSnap = await assertSucceeds(
      getDoc(doc(db('uBrigTesla'), 'triage_config/aviso_privacidad')),
    );
    assert.equal(avisoSnap.data().version, 'v1.0');

    const catSnap = await assertSucceeds(
      getDoc(doc(db('uBrigTesla'), 'triage_config/catalogos')),
    );
    assert.ok(catSnap.data().tipos_lesion.length >= 1);
  });

  test('R05-29: Jefe Tesla intenta escribir aviso_privacidad falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'triage_config/aviso_privacidad'),
        triageAvisoValido('uJefeTesla'),
      ),
    );
  });

  test('R05-30: Admin escribe aviso_privacidad', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uAdminCap'), 'triage_config/aviso_privacidad'),
        triageAvisoValido('uAdminCap', { version: 'v1.1' }),
      ),
    );
  });

  test('R05-31: Jefe Tesla edita catalogos', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'triage_config/catalogos'),
        triageCatalogosValido('uJefeTesla', { version: 'v1.1' }),
      ),
    );
  });

  test('R05-32: Brigadista intenta editar catalogos falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'triage_config/catalogos'),
        triageCatalogosValido('uBrigTesla', { version: 'v9.9' }),
      ),
    );
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-06: Inventario TESLA, Préstamos, Fallas y Media N0 (36 casos)
// -----------------------------------------------------------------------------

function prestamoResumenValido(prestamoId, extra = {}) {
  return {
    prestamo_id: prestamoId,
    libro: 'TESLA',
    responsable_tipo: 'BUPC',
    responsable_uid: 'uBrigTesla',
    responsable_nombre: 'Brigadista Tesla',
    operativo_id: null,
    fecha_salida_local: '2026-12-08 08:30',
    ...extra,
  };
}

function activoTeslaBase(activoId, extra = {}) {
  return {
    id: activoId,
    codigo: `TES-${activoId.slice(-6).toUpperCase()}`,
    nombre: 'Radio Portátil VHF',
    es_caja: false,
    tipo_control: extra.es_caja ? 'caja' : 'equipo',
    cantidad_total: 1,
    cantidad_disponible: 1,
    modo_consumo: null,
    nivel_consumible: null,
    stock_minimo: null,
    en_estacion_radios: false,
    categoria: 'Radio',
    marca_modelo: 'Motorola DEP450',
    numero_serie: 'SN-1001',
    ayudantia_duena: 'Tesla',
    estado: 'Disponible',
    estado_fisico: 'Optimo',
    falla_abierta_id: null,
    caja_id: null,
    contenedor_padre_id: null,
    contenido_esperado: [],
    prestamo_vigente: null,
    qr_version: 1,
    ciclos_bateria: 12,
    ultimo_conteo_en: null,
    foto_media_id: null,
    notas: '',
    extras: {},
    version_esquema: 1,
    creado_por_uid: 'uJefeTesla',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uJefeTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function prestamoTeslaBase(prestamoId, activoId, extra = {}) {
  return {
    id: prestamoId,
    activo_id: activoId,
    activo_codigo: `TES-${activoId.slice(-6).toUpperCase()}`,
    activo_nombre: 'Radio Portátil VHF',
    es_caja: false,
    tipo_prestamo: 'mostrador',
    cantidad_prestada: 1,
    cantidad_devuelta: 0,
    cantidad_danada: 0,
    accesorios_extra: [],
    contexto_uso: 'Guardia',
    evento_id: 'evGuardia',
    operativo_id: null,
    asistencia_id: null,
    equipo_turno_id: null,
    responsable_tipo: 'BUPC',
    responsable_uid: 'uBrigTesla',
    responsable_nombre: 'Brigadista Tesla',
    responsable_info: '',
    avala_uid: 'uBrigTesla',
    avala_nombre: 'Brigadista Tesla',
    estado: 'Activo',
    hora_salida_local: '2026-12-08 08:30',
    fecha_salida: serverTimestamp(),
    fecha_vencimiento_local: '2026-12-08 18:00',
    fecha_regreso: null,
    motivo: 'Guardia CECOM',
    checklist_salida: [],
    checklist_regreso: [],
    cierre_sin_checklist: false,
    regreso_observaciones: '',
    regreso_media_id: null,
    recibido_por_uid: null,
    recibido_por_nombre: null,
    extras: {},
    creado_por_uid: 'uBrigTesla',
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function movimientoActivoBase(movId, activoId, extra = {}) {
  return {
    id: movId,
    activo_id: activoId,
    activo_codigo: `TES-${activoId.slice(-6).toUpperCase()}`,
    tipo: 'Salida',
    prestamo_id: null,
    falla_id: null,
    operativo_id: null,
    evento_id: 'evGuardia',
    detalle: 'Salida registrada en guardia',
    actor_uid: 'uBrigTesla',
    actor_nombre: 'Brigadista Tesla',
    extras: {},
    creado_en: serverTimestamp(),
    ...extra,
  };
}

function fallaActivoBase(fallaId, activoId, extra = {}) {
  return {
    id: fallaId,
    activo_id: activoId,
    activo_codigo: `TES-${activoId.slice(-6).toUpperCase()}`,
    activo_nombre: 'Radio Portátil VHF',
    prestamo_origen_id: null,
    severidad: 'Media',
    estado: 'Abierta',
    descripcion: 'Botón PTT intermitente al transmitir',
    media_id: null,
    diagnostico: '',
    resolucion: '',
    reportado_por_uid: 'uBrigTesla',
    reportado_por_nombre: 'Brigadista Tesla',
    reportado_en: serverTimestamp(),
    resuelto_por_uid: null,
    resuelto_en: null,
    extras: {},
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function mediaTeslaBase(mediaId, extra = {}) {
  return {
    id: mediaId,
    entidad_tipo: 'activo',
    entidad_id: 'actDisp1',
    mime_type: 'image/webp',
    data_base64: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    bytes_originales: 120000,
    creado_por_uid: 'uBrigTesla',
    creado_en: serverTimestamp(),
    ...extra,
  };
}

async function sembrarRfc06() {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

    await setDoc(
      doc(f, 'tesla_activos/actDisp1'),
      activoTeslaBase('actDisp1', {
        codigo: 'TES-RAD-01',
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_activos/actQrV2'),
      activoTeslaBase('actQrV2', {
        codigo: 'TES-RAD-02',
        qr_version: 2,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_activos/actConFalla'),
      activoTeslaBase('actConFalla', {
        codigo: 'TES-RAD-03',
        estado: 'En revisión',
        estado_fisico: 'Dañado',
        falla_abierta_id: 'fallaAb1',
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_fallas/fallaAb1'),
      fallaActivoBase('fallaAb1', 'actConFalla', {
        activo_codigo: 'TES-RAD-03',
        reportado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_activos/actPrest1'),
      activoTeslaBase('actPrest1', {
        codigo: 'TES-RAD-04',
        estado: 'Prestado',
        cantidad_disponible: 0,
        prestamo_vigente: prestamoResumenValido('prestAct1'),
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_prestamos/prestAct1'),
      prestamoTeslaBase('prestAct1', 'actPrest1', {
        activo_codigo: 'TES-RAD-04',
        fecha_salida: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_prestamos/prestDev1'),
      prestamoTeslaBase('prestDev1', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        estado: 'Devuelto',
        cantidad_devuelta: 1,
        fecha_salida: ahora,
        fecha_regreso: ahora,
        recibido_por_uid: 'uBrigTesla',
        recibido_por_nombre: 'Brigadista Tesla',
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_movimientos_activo/movBase1'),
      movimientoActivoBase('movBase1', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        creado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_media/medBase1'),
      mediaTeslaBase('medBase1', { creado_en: ahora }),
    );
  });
}

describe('RFC-06: Inventario TESLA, Préstamos, Fallas y Media N0', () => {
  beforeEach(async () => {
    await sembrarRfc02();
    await sembrarRfc06();
  });

  // ── Activos (10) ───────────────────────────────────────────────────────────

  test('R06-01: Jefe crea radio Disponible', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actNuevoRad'),
        activoTeslaBase('actNuevoRad', { codigo: 'TES-RAD-99' }),
      ),
    );
  });

  test('R06-02: Jefe crea caja con contenido_esperado', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actCaja1'),
        activoTeslaBase('actCaja1', {
          codigo: 'TES-CAJ-01',
          nombre: 'Caja Comunicaciones 1',
          es_caja: true,
          categoria: 'Caja',
          contenido_esperado: ['4 Radios VHF', '4 Baterías', '2 Cargadores'],
          ciclos_bateria: null,
        }),
      ),
    );
  });

  test('R06-03: Brigadista intenta crear activo falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_activos/actBrigFail'),
        activoTeslaBase('actBrigFail', {
          creado_por_uid: 'uBrigTesla',
          actualizado_por_uid: 'uBrigTesla',
        }),
      ),
    );
  });

  test('R06-04: Usuario de Socorros falla al leer activos', async () => {
    await assertFails(getDoc(doc(db('uBrigSocorros'), 'tesla_activos/actDisp1')));
    await assertFails(getDocs(collection(db('uJefeSocorros'), 'tesla_activos')));
  });

  test('R06-05: Jefe edita ficha e incrementa qr_version (1 -> 2)', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_activos/actDisp1'), {
        qr_version: 2,
        notas: 'Etiqueta QR reimpresa',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-06: Jefe intenta bajar qr_version (2 -> 1) falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_activos/actQrV2'), {
        qr_version: 1,
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-07: Intentar poner estado Prestado con prestamo_vigente: null falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_activos/actDisp1'), {
        estado: 'Prestado',
        prestamo_vigente: null,
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-08: Intentar poner estado Disponible con falla_abierta_id != null falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_activos/actConFalla'), {
        estado: 'Disponible',
        falla_abierta_id: 'fallaAb1',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-09: Brigadista intenta poner activo en Baja falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'tesla_activos/actDisp1'), {
        estado: 'Baja',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-10: Admin intenta delete activo falla', async () => {
    await assertFails(deleteDoc(doc(db('uAdminCap'), 'tesla_activos/actDisp1')));
  });

  // ── Préstamos y transferencias (12) ────────────────────────────────────────

  test('R06-11: Brigadista Tesla ejecuta batch de salida válido de 3 docs', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestSalida1'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_prestamos/prestSalida1'),
      prestamoTeslaBase('prestSalida1', 'actDisp1', { activo_codigo: 'TES-RAD-01' }),
    );
    b.set(
      doc(f, 'tesla_movimientos_activo/movSalida1'),
      movimientoActivoBase('movSalida1', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        tipo: 'Salida',
        prestamo_id: 'prestSalida1',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R06-12: Brigadista intenta prestar activo con falla_abierta_id != null falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actConFalla'), {
      estado: 'Prestado',
      prestamo_vigente: prestamoResumenValido('prestConFalla'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_prestamos/prestConFalla'),
      prestamoTeslaBase('prestConFalla', 'actConFalla', { activo_codigo: 'TES-RAD-03' }),
    );
    await assertFails(b.commit());
  });

  test('R06-13: Brigadista crea préstamo Externo con responsable_info y avala_uid propio', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestExt1', {
        responsable_tipo: 'Externo',
        responsable_uid: null,
        responsable_nombre: 'Protección Civil Estatal',
      }),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_prestamos/prestExt1'),
      prestamoTeslaBase('prestExt1', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        contexto_uso: 'Externo',
        responsable_tipo: 'Externo',
        responsable_uid: null,
        responsable_nombre: 'Protección Civil Estatal',
        responsable_info: 'Unidad PC-14 · Tel 3121002000',
        avala_uid: 'uBrigTesla',
        avala_nombre: 'Brigadista Tesla',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R06-14: Préstamo Externo sin responsable_info falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      prestamo_vigente: prestamoResumenValido('prestExtFail', {
        responsable_tipo: 'Externo',
        responsable_uid: null,
        responsable_nombre: 'Externo Sin Info',
      }),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_prestamos/prestExtFail'),
      prestamoTeslaBase('prestExtFail', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        contexto_uso: 'Externo',
        responsable_tipo: 'Externo',
        responsable_uid: null,
        responsable_nombre: 'Externo Sin Info',
        responsable_info: '',
      }),
    );
    await assertFails(b.commit());
  });

  test('R06-15: Brigadista ejecuta transferencia en campo de 3 docs', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      prestamo_vigente: prestamoResumenValido('prestAct1', {
        responsable_uid: 'uBrigTeslaRadio',
        responsable_nombre: 'Operador Radio 1',
      }),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_prestamos/prestAct1'), {
      responsable_tipo: 'BUPC',
      responsable_uid: 'uBrigTeslaRadio',
      responsable_nombre: 'Operador Radio 1',
      responsable_info: '',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_movimientos_activo/movTransf1'),
      movimientoActivoBase('movTransf1', 'actPrest1', {
        activo_codigo: 'TES-RAD-04',
        tipo: 'Transferencia',
        prestamo_id: 'prestAct1',
        detalle: 'Transferido en campo a Operador Radio 1',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R06-16: Brigadista registra regreso normal con checklist (cierre_sin_checklist: false)', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      estado: 'Disponible',
      cantidad_disponible: 1,
      prestamo_vigente: null,
      estado_fisico: 'Bueno',
      ciclos_bateria: 13,
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_prestamos/prestAct1'), {
      estado: 'Devuelto',
      cantidad_devuelta: 1,
      fecha_regreso: serverTimestamp(),
      checklist_regreso: [{ item: 'Antena', ok: true }, { item: 'Batería', ok: true }],
      cierre_sin_checklist: false,
      regreso_observaciones: 'Entregado completo',
      recibido_por_uid: 'uBrigTesla',
      recibido_por_nombre: 'Brigadista Tesla',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_movimientos_activo/movReg1'),
      movimientoActivoBase('movReg1', 'actPrest1', {
        activo_codigo: 'TES-RAD-04',
        tipo: 'Regreso',
        prestamo_id: 'prestAct1',
        detalle: 'Regreso completo con checklist',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R06-17: Brigadista intenta cierre forzado (cierre_sin_checklist: true) falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      estado: 'Disponible',
      prestamo_vigente: null,
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_prestamos/prestAct1'), {
      estado: 'Devuelto',
      fecha_regreso: serverTimestamp(),
      cierre_sin_checklist: true,
      regreso_observaciones: 'Cierre sin checklist no autorizado',
      recibido_por_uid: 'uBrigTesla',
      recibido_por_nombre: 'Brigadista Tesla',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R06-18: Jefe ejecuta cierre forzado sin checklist con motivo', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      estado: 'Disponible',
      prestamo_vigente: null,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_prestamos/prestAct1'), {
      estado: 'Devuelto',
      fecha_regreso: serverTimestamp(),
      cierre_sin_checklist: true,
      regreso_observaciones: 'Verificado físicamente por Jefe al cierre de guardia',
      recibido_por_uid: 'uJefeTesla',
      recibido_por_nombre: 'Jefe Tesla',
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R06-19: Jefe anula préstamo activo', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      estado: 'Disponible',
      prestamo_vigente: null,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_prestamos/prestAct1'), {
      estado: 'Anulado',
      fecha_regreso: serverTimestamp(),
      cierre_sin_checklist: true,
      regreso_observaciones: 'Error de captura al asignar código de radio',
      recibido_por_uid: 'uJefeTesla',
      recibido_por_nombre: 'Jefe Tesla',
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R06-20: Intentar editar préstamo ya Devuelto falla', async () => {
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'tesla_prestamos/prestDev1'), {
        regreso_observaciones: 'Alterado después de cerrado',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-21: Brigadista intenta create préstamo sin actualizar activo.prestamo_vigente falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_prestamos/prestSolo'),
        prestamoTeslaBase('prestSolo', 'actDisp1', { activo_codigo: 'TES-RAD-01' }),
      ),
    );
  });

  test('R06-22: Intentar delete préstamo falla', async () => {
    await assertFails(deleteDoc(doc(db('uAdminCap'), 'tesla_prestamos/prestDev1')));
  });

  // ── Movimientos (4) ────────────────────────────────────────────────────────

  test('R06-23: Brigadista crea movimiento Salida', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_movimientos_activo/movBrigSal'),
        movimientoActivoBase('movBrigSal', 'actDisp1', { tipo: 'Salida' }),
      ),
    );
  });

  test('R06-24: Brigadista intenta crear movimiento Baja o Conteo falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_movimientos_activo/movBrigBaja'),
        movimientoActivoBase('movBrigBaja', 'actDisp1', { tipo: 'Baja' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_movimientos_activo/movBrigConteo'),
        movimientoActivoBase('movBrigConteo', 'actDisp1', { tipo: 'Conteo' }),
      ),
    );
  });

  test('R06-25: Jefe crea movimiento Conteo', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_movimientos_activo/movJefeConteo'),
        movimientoActivoBase('movJefeConteo', 'actDisp1', {
          tipo: 'Conteo',
          detalle: 'Conteo mensual verificado',
          actor_uid: 'uJefeTesla',
          actor_nombre: 'Jefe Tesla',
        }),
      ),
    );
  });

  test('R06-26: Admin intenta update o delete movimiento falla', async () => {
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'tesla_movimientos_activo/movBase1'), {
        detalle: 'Detalle modificado',
      }),
    );
    await assertFails(deleteDoc(doc(db('uAdminCap'), 'tesla_movimientos_activo/movBase1')));
  });

  // ── Fallas (6) ─────────────────────────────────────────────────────────────

  test('R06-27: Brigadista reporta falla y pasa activo Disponible -> En revisión en batch', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'tesla_fallas/fallaNueva1'),
      fallaActivoBase('fallaNueva1', 'actDisp1', { activo_codigo: 'TES-RAD-01' }),
    );
    b.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'En revisión',
      falla_abierta_id: 'fallaNueva1',
      estado_fisico: 'Dañado',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R06-28: Brigadista reporta falla sobre activo Prestado sin sacarlo de Prestado', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'tesla_fallas/fallaEnPrest1'),
      fallaActivoBase('fallaEnPrest1', 'actPrest1', {
        activo_codigo: 'TES-RAD-04',
        prestamo_origen_id: 'prestAct1',
      }),
    );
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      estado: 'Prestado',
      falla_abierta_id: 'fallaEnPrest1',
      estado_fisico: 'Desgaste',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R06-29: Brigadista intenta resolver falla falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'tesla_fallas/fallaAb1'), {
        estado: 'Resuelta',
        resolucion: 'Intento de brigadista',
        resuelto_por_uid: 'uBrigTesla',
        resuelto_en: serverTimestamp(),
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-30: Jefe actualiza falla a En reparacion', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_fallas/fallaAb1'), {
        estado: 'En reparacion',
        diagnostico: 'Conector PTT flojo, requiere soldadura',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06-31: Jefe resuelve falla (Resuelta) con resolución y regresa activo a Disponible', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_fallas/fallaAb1'), {
      estado: 'Resuelta',
      resolucion: 'Se reemplazó microswitch PTT y se probó transmisión',
      resuelto_por_uid: 'uJefeTesla',
      resuelto_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_activos/actConFalla'), {
      estado: 'Disponible',
      estado_fisico: 'Bueno',
      falla_abierta_id: null,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R06-32: Jefe intenta cerrar falla Resuelta sin texto de resolucion falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_fallas/fallaAb1'), {
        estado: 'Resuelta',
        resolucion: '',
        resuelto_por_uid: 'uJefeTesla',
        resuelto_en: serverTimestamp(),
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  // ── Media N0 (4) ───────────────────────────────────────────────────────────

  test('R06-33: Brigadista sube WebP <= 700 KB', async () => {
    await assertSucceeds(
      setDoc(doc(db('uBrigTesla'), 'tesla_media/medOk1'), mediaTeslaBase('medOk1')),
    );
  });

  test("R06-34: Subir archivo con mime_type 'image/png' o > 700 KB falla", async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_media/medPngFail'),
        mediaTeslaBase('medPngFail', { mime_type: 'image/png' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_media/medBigFail'),
        mediaTeslaBase('medBigFail', {
          data_base64: `data:image/webp;base64,${'A'.repeat(716780)}`,
        }),
      ),
    );
  });

  test('R06-35: list sobre tesla_media incluso Admin falla', async () => {
    await assertFails(getDocs(collection(db('uAdminCap'), 'tesla_media')));
  });

  test('R06-36: Brigadista intenta delete media falla y Jefe elimina media', async () => {
    await assertFails(deleteDoc(doc(db('uBrigTesla'), 'tesla_media/medBase1')));
    await assertSucceeds(deleteDoc(doc(db('uJefeTesla'), 'tesla_media/medBase1')));
  });

  test("R06-37: Rechaza data:image/svg+xml;base64 en tesla_media aunque mime_type sea 'image/webp'", async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_media/medSvgFail'),
        mediaTeslaBase('medSvgFail', {
          mime_type: 'image/webp',
          data_base64: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
        }),
      ),
    );
  });

  test('R06-38: Rechaza URL externa en data_base64 de tesla_media', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_media/medUrlFail'),
        mediaTeslaBase('medUrlFail', {
          data_base64: 'https://evil.example/pixel.png',
        }),
      ),
    );
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-06A-v2: Árbol de Contenedores y Checklist de Salida (10 casos)
// -----------------------------------------------------------------------------

function itemChecklistSalidaValido(extra = {}) {
  return {
    etiqueta: 'Radio VHF #1',
    cantidad: 1,
    estado: 'Sale_OK',
    origen_activo_id: 'actDisp1',
    contenedor_nombre: 'Caja Comunicaciones 1',
    nota: null,
    ...extra,
  };
}

describe('RFC-06A-v2: Árbol de Contenedores y Checklist de Salida', () => {
  beforeEach(async () => {
    await sembrarRfc02();
    await sembrarRfc06();
    const ahora = Timestamp.now();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      // Activo legado de 25 campos (sin contenedor_padre_id) para validar retrocompatibilidad
      const activoLegacy25 = activoTeslaBase('actLegacy25', {
        codigo: 'TES-LEG-25',
        creado_en: ahora,
        actualizado_en: ahora,
      });
      delete activoLegacy25.contenedor_padre_id;
      await setDoc(doc(f, 'tesla_activos/actLegacy25'), activoLegacy25);
    });
  });

  test('R06v2-01: Jefe crea caja raíz (contenedor_padre_id: null) e hijo/sub-caja (contenedor_padre_id válido)', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actCajaRaiz'),
        activoTeslaBase('actCajaRaiz', {
          codigo: 'TES-RAIZ-1',
          es_caja: true,
          categoria: 'Caja',
          contenedor_padre_id: null,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actSubCaja1'),
        activoTeslaBase('actSubCaja1', {
          codigo: 'TES-SUB-1',
          es_caja: true,
          categoria: 'Caja',
          contenedor_padre_id: 'actDisp1',
        }),
      ),
    );
  });

  test('R06v2-02: Rechaza auto-referencia (contenedor_padre_id == activoId) en create y update', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actAutoRef'),
        activoTeslaBase('actAutoRef', {
          codigo: 'TES-AUTO-1',
          contenedor_padre_id: 'actAutoRef',
        }),
      ),
    );
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_activos/actDisp1'), {
        contenedor_padre_id: 'actDisp1',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06v2-03: Rechaza contenedor_padre_id > 80 chars o cadena vacía', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actPadreLargo'),
        activoTeslaBase('actPadreLargo', {
          codigo: 'TES-LARG-1',
          contenedor_padre_id: 'a'.repeat(81),
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_activos/actPadreVacio'),
        activoTeslaBase('actPadreVacio', {
          codigo: 'TES-VACI-1',
          contenedor_padre_id: '',
        }),
      ),
    );
  });

  test('R06v2-04: Jefe reubica activo/sub-caja (contenedor_padre_id + contenido_esperado) con movimiento Reubicacion', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actQrV2'), {
      contenedor_padre_id: 'actDisp1',
      contenido_esperado: ['Batería extra', 'Clip'],
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_movimientos_activo/movReub1'),
      movimientoActivoBase('movReub1', 'actQrV2', {
        activo_codigo: 'TES-RAD-02',
        tipo: 'Reubicacion',
        detalle: 'Movido dentro de contenedor actDisp1',
        actor_uid: 'uJefeTesla',
        actor_nombre: 'Jefe Tesla',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R06v2-05: Retrocompatibilidad de activo legado de 25 campos en update administrativo y salida operativa', async () => {
    // Salida operativa sobre activo legado de 25 campos sin romper por ausencia de contenedor_padre_id
    const fBrig = db('uBrigTesla');
    const b = writeBatch(fBrig);
    b.update(doc(fBrig, 'tesla_activos/actLegacy25'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestLeg1'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(fBrig, 'tesla_prestamos/prestLeg1'),
      prestamoTeslaBase('prestLeg1', 'actLegacy25', { activo_codigo: 'TES-LEG-25' }),
    );
    await assertSucceeds(b.commit());

    // Migración administrativa limpia agregando contenedor_padre_id a un doc de 25 campos
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_activos/actLegacy25'), {
        contenedor_padre_id: 'actDisp1',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06v2-06: Brigadista básico rechazado al modificar contenedor_padre_id o registrar Reubicacion', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'tesla_activos/actDisp1'), {
        contenedor_padre_id: 'actQrV2',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_movimientos_activo/movReubBrigFail'),
        movimientoActivoBase('movReubBrigFail', 'actDisp1', { tipo: 'Reubicacion' }),
      ),
    );
  });

  test('R06v2-07: create de préstamo con checklist_salida poblado (4 estados válidos) y vacío', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestChkOk'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_prestamos/prestChkOk'),
      prestamoTeslaBase('prestChkOk', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        es_caja: true,
        checklist_salida: [
          itemChecklistSalidaValido({ etiqueta: 'Radio 1', estado: 'Sale_OK' }),
          itemChecklistSalidaValido({ etiqueta: 'Cargador', estado: 'Se_queda', origen_activo_id: null }),
          itemChecklistSalidaValido({ etiqueta: 'Antena extra', estado: 'Falta', nota: 'En taller' }),
          itemChecklistSalidaValido({ etiqueta: 'Batería 2', estado: 'Prestado_aparte', contenedor_nombre: null }),
        ],
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R06v2-08: create de préstamo rechazado si ítem de checklist_salida tiene estado inválido, cantidad < 1 o llave extra', async () => {
    const f = db('uBrigTesla');

    const b1 = writeBatch(f);
    b1.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      prestamo_vigente: prestamoResumenValido('prestChkBadEstado'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b1.set(
      doc(f, 'tesla_prestamos/prestChkBadEstado'),
      prestamoTeslaBase('prestChkBadEstado', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        checklist_salida: [itemChecklistSalidaValido({ estado: 'Roto' })],
      }),
    );
    await assertFails(b1.commit());

    const b2 = writeBatch(f);
    b2.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      prestamo_vigente: prestamoResumenValido('prestChkBadQty'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b2.set(
      doc(f, 'tesla_prestamos/prestChkBadQty'),
      prestamoTeslaBase('prestChkBadQty', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        checklist_salida: [itemChecklistSalidaValido({ cantidad: 0 })],
      }),
    );
    await assertFails(b2.commit());

    const b3 = writeBatch(f);
    b3.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      prestamo_vigente: prestamoResumenValido('prestChkExtraKey'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b3.set(
      doc(f, 'tesla_prestamos/prestChkExtraKey'),
      prestamoTeslaBase('prestChkExtraKey', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        checklist_salida: [itemChecklistSalidaValido({ extra_no_permitida: true })],
      }),
    );
    await assertFails(b3.commit());
  });

  test('R06v2-09: create de préstamo rechazado si checklist_salida supera 80 ítems', async () => {
    const f = db('uBrigTesla');
    const items81 = Array.from({ length: 81 }, (_, i) =>
      itemChecklistSalidaValido({ etiqueta: `Item ${i + 1}` }),
    );
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      prestamo_vigente: prestamoResumenValido('prestChk81'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_prestamos/prestChk81'),
      prestamoTeslaBase('prestChk81', 'actDisp1', {
        activo_codigo: 'TES-RAD-01',
        checklist_salida: items81,
      }),
    );
    await assertFails(b.commit());
  });

  test('R06v2-10: Rechaza alterar checklist_salida durante update de regreso (incluso por Admin)', async () => {
    const f = db('uAdminCap');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_activos/actPrest1'), {
      estado: 'Disponible',
      prestamo_vigente: null,
      actualizado_por_uid: 'uAdminCap',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_prestamos/prestAct1'), {
      estado: 'Devuelto',
      cantidad_devuelta: 1,
      fecha_regreso: serverTimestamp(),
      checklist_salida: [itemChecklistSalidaValido({ etiqueta: 'Alterado en regreso' })],
      checklist_regreso: [{ item: 'Radio', ok: true }],
      cierre_sin_checklist: false,
      regreso_observaciones: 'Intento alterar checklist_salida',
      recibido_por_uid: 'uAdminCap',
      recibido_por_nombre: 'Admin Cap',
      actualizado_por_uid: 'uAdminCap',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-06C: Inventario TESLA 2.0 (18 casos)
// -----------------------------------------------------------------------------

function operativoEquipoBase(operativoId, extra = {}) {
  return {
    id: operativoId,
    nombre_operativo: 'Operativo Maratón Universitario',
    descripcion: 'Cobertura de comunicaciones y apoyo en ruta',
    operativo_cecom_id: null,
    estado: 'Planeado',
    fecha_programada: Timestamp.fromDate(new Date('2026-12-15T14:00:00Z')),
    fecha_salida: null,
    fecha_regreso_rapido: null,
    fecha_cierre: null,
    responsable_uid: 'uBrigTesla',
    responsable_nombre: 'Brigadista Tesla',
    items_planeados: [{ activo_id: 'actLote1', cantidad: 4 }],
    items_despachados: [],
    consumibles_usados: [],
    incidencias_regreso: [],
    notas_cierre: '',
    creado_por_uid: 'uBrigTesla',
    creado_en: serverTimestamp(),
    despachado_por_uid: null,
    revisado_por_uid: null,
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    version_esquema: 1,
    ...extra,
  };
}

describe('RFC-06C: Inventario TESLA 2.0 (Tipos de control, Devolución parcial, Radios y Operativos)', () => {
  beforeEach(async () => {
    await sembrarRfc02();
    await sembrarRfc06();
    const ahora = Timestamp.now();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      await setDoc(
        doc(f, 'tesla_activos/actLote1'),
        activoTeslaBase('actLote1', {
          codigo: 'TES-LOT-01',
          nombre: 'Cables de extensión 10m',
          es_caja: false,
          tipo_control: 'lote',
          categoria: 'Accesorio',
          cantidad_total: 10,
          cantidad_disponible: 10,
          stock_minimo: 2,
          ciclos_bateria: null,
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_activos/actConsUnid'),
        activoTeslaBase('actConsUnid', {
          codigo: 'TES-CON-01',
          nombre: 'Pilas AA alcalinas',
          es_caja: false,
          tipo_control: 'consumible',
          categoria: 'Bateria',
          cantidad_total: 40,
          cantidad_disponible: 20,
          modo_consumo: 'unidades',
          nivel_consumible: null,
          stock_minimo: 8,
          ciclos_bateria: null,
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_activos/actConsNivel'),
        activoTeslaBase('actConsNivel', {
          codigo: 'TES-CON-02',
          nombre: 'Cinta aislante negra',
          es_caja: false,
          tipo_control: 'consumible',
          categoria: 'Otro',
          cantidad_total: 1,
          cantidad_disponible: 1,
          modo_consumo: 'nivel',
          nivel_consumible: 'Lleno',
          stock_minimo: null,
          ciclos_bateria: null,
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_activos/actRadioEst1'),
        activoTeslaBase('actRadioEst1', {
          codigo: 'R-01',
          nombre: 'Radio Estación R-01',
          es_caja: false,
          tipo_control: 'equipo',
          categoria: 'Radio',
          en_estacion_radios: true,
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_operativos_equipo/opEqPlan1'),
        operativoEquipoBase('opEqPlan1', {
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_operativos_equipo/opEqCerrado1'),
        operativoEquipoBase('opEqCerrado1', {
          estado: 'Cerrado',
          fecha_salida: ahora,
          fecha_cierre: ahora,
          despachado_por_uid: 'uBrigTesla',
          revisado_por_uid: 'uBrigTesla',
          items_despachados: [{ activo_id: 'actLote1', cantidad: 2 }],
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_operativos_equipo/opEqCancel1'),
        operativoEquipoBase('opEqCancel1', {
          estado: 'Cancelado',
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
    });
  });

  // ── Activos: 4 tipos de control y operaciones (6) ──────────────────────────

  test('R06c-01: Jefe crea activos válidos para los 4 tipos de control (caja, equipo radio, lote, consumible unidades y nivel)', async () => {
    const f = db('uJefeTesla');
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_activos/actV2Caja'),
        activoTeslaBase('actV2Caja', {
          codigo: 'TES-V2-CAJ',
          nombre: 'Caja Principal V2',
          es_caja: true,
          tipo_control: 'caja',
          categoria: 'Caja',
          cantidad_total: 1,
          cantidad_disponible: 1,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_activos/actV2Rad'),
        activoTeslaBase('actV2Rad', {
          codigo: 'R-09',
          nombre: 'Radio R-09',
          es_caja: false,
          tipo_control: 'equipo',
          categoria: 'Radio',
          en_estacion_radios: true,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_activos/actV2Lote'),
        activoTeslaBase('actV2Lote', {
          codigo: 'TES-V2-LOT',
          nombre: 'Lote Chalecos',
          es_caja: false,
          tipo_control: 'lote',
          categoria: 'Accesorio',
          cantidad_total: 15,
          cantidad_disponible: 15,
          stock_minimo: 3,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_activos/actV2ConsU'),
        activoTeslaBase('actV2ConsU', {
          codigo: 'TES-V2-CU',
          nombre: 'Cinchos plásticos',
          es_caja: false,
          tipo_control: 'consumible',
          categoria: 'Otro',
          cantidad_total: 100,
          cantidad_disponible: 80,
          modo_consumo: 'unidades',
          nivel_consumible: null,
          stock_minimo: 20,
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_activos/actV2ConsN'),
        activoTeslaBase('actV2ConsN', {
          codigo: 'TES-V2-CN',
          nombre: 'Alcohol isopropílico',
          es_caja: false,
          tipo_control: 'consumible',
          categoria: 'Otro',
          cantidad_total: 1,
          cantidad_disponible: 1,
          modo_consumo: 'nivel',
          nivel_consumible: 'Medio',
        }),
      ),
    );
  });

  test('R06c-02: Rechaza inconsistencias de tipo_control, cantidades, en_estacion_radios y modo_consumo', async () => {
    const f = db('uJefeTesla');
    // caja con es_caja: false
    await assertFails(
      setDoc(
        doc(f, 'tesla_activos/actBad1'),
        activoTeslaBase('actBad1', { codigo: 'TES-BAD-1', tipo_control: 'caja', es_caja: false }),
      ),
    );
    // cantidad_disponible > cantidad_total
    await assertFails(
      setDoc(
        doc(f, 'tesla_activos/actBad2'),
        activoTeslaBase('actBad2', {
          codigo: 'TES-BAD-2',
          tipo_control: 'lote',
          cantidad_total: 5,
          cantidad_disponible: 6,
        }),
      ),
    );
    // equipo con cantidad_total != 1
    await assertFails(
      setDoc(
        doc(f, 'tesla_activos/actBad3'),
        activoTeslaBase('actBad3', {
          codigo: 'TES-BAD-3',
          tipo_control: 'equipo',
          cantidad_total: 2,
          cantidad_disponible: 2,
        }),
      ),
    );
    // en_estacion_radios: true en categoria != Radio
    await assertFails(
      setDoc(
        doc(f, 'tesla_activos/actBad4'),
        activoTeslaBase('actBad4', {
          codigo: 'TES-BAD-4',
          tipo_control: 'equipo',
          categoria: 'Accesorio',
          en_estacion_radios: true,
        }),
      ),
    );
    // modo_consumo != null en no-consumible
    await assertFails(
      setDoc(
        doc(f, 'tesla_activos/actBad5'),
        activoTeslaBase('actBad5', {
          codigo: 'TES-BAD-5',
          tipo_control: 'lote',
          cantidad_total: 5,
          cantidad_disponible: 5,
          modo_consumo: 'unidades',
        }),
      ),
    );
    // nivel_consumible != null en consumible por unidades
    await assertFails(
      setDoc(
        doc(f, 'tesla_activos/actBad6'),
        activoTeslaBase('actBad6', {
          codigo: 'TES-BAD-6',
          tipo_control: 'consumible',
          cantidad_total: 10,
          cantidad_disponible: 10,
          modo_consumo: 'unidades',
          nivel_consumible: 'Lleno',
        }),
      ),
    );
  });

  test('R06c-03: Brigadista opera lote (disponible -> prestado agotado -> disponible)', async () => {
    const f = db('uBrigTesla');
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_activos/actLote1'), {
        cantidad_disponible: 6,
        estado: 'Disponible',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_activos/actLote1'), {
        cantidad_disponible: 0,
        estado: 'Prestado',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_activos/actLote1'), {
        cantidad_disponible: 10,
        estado: 'Disponible',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-04: Brigadista ajusta consumible por unidades y por nivel', async () => {
    const f = db('uBrigTesla');
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_activos/actConsUnid'), {
        cantidad_disponible: 15,
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_activos/actConsNivel'), {
        nivel_consumible: 'Poco',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-05: Brigadista rechazado al modificar nombre, codigo o cantidad_total en lote/consumible', async () => {
    const f = db('uBrigTesla');
    await assertFails(
      updateDoc(doc(f, 'tesla_activos/actLote1'), {
        nombre: 'Nombre alterado',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'tesla_activos/actLote1'), {
        codigo: 'TES-HACK-1',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'tesla_activos/actConsUnid'), {
        cantidad_total: 99,
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'tesla_activos/actLote1'), {
        cantidad_disponible: 11,
        estado: 'Disponible',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-06: Equipo individual actualiza cantidad_disponible coherente en salida (0) y regreso (1)', async () => {
    const f = db('uBrigTesla');
    const bFail = writeBatch(f);
    bFail.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      cantidad_disponible: 1,
      prestamo_vigente: prestamoResumenValido('prestQtyFail'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bFail.set(
      doc(f, 'tesla_prestamos/prestQtyFail'),
      prestamoTeslaBase('prestQtyFail', 'actDisp1', { activo_codigo: 'TES-RAD-01' }),
    );
    await assertFails(bFail.commit());

    const bOk = writeBatch(f);
    bOk.update(doc(f, 'tesla_activos/actDisp1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestQtyOk'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bOk.set(
      doc(f, 'tesla_prestamos/prestQtyOk'),
      prestamoTeslaBase('prestQtyOk', 'actDisp1', { activo_codigo: 'TES-RAD-01' }),
    );
    await assertSucceeds(bOk.commit());
  });

  // ── Préstamos flexibles, devolución parcial y radios (5) ───────────────────

  test('R06c-07: Préstamo mostrador de lote (4), devolución parcial (3, sigue Activo) y cierre final (4)', async () => {
    const f = db('uBrigTesla');
    // Salida de 4 unidades del lote (10 -> 6)
    const bSal = writeBatch(f);
    bSal.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 6,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bSal.set(
      doc(f, 'tesla_prestamos/prestLote1'),
      prestamoTeslaBase('prestLote1', 'actLote1', {
        activo_codigo: 'TES-LOT-01',
        activo_nombre: 'Cables de extensión 10m',
        tipo_prestamo: 'mostrador',
        cantidad_prestada: 4,
      }),
    );
    await assertSucceeds(bSal.commit());

    // Devolución parcial de 3 unidades (lote 6 -> 9, préstamo sigue Activo)
    const bPar = writeBatch(f);
    bPar.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 9,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bPar.update(doc(f, 'tesla_prestamos/prestLote1'), {
      cantidad_devuelta: 3,
      regreso_observaciones: 'Devuelve 3, resta 1 en campo',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(bPar.commit());

    // Cierre final devolviendo la 4ª unidad (lote 9 -> 10, préstamo Devuelto)
    const bFin = writeBatch(f);
    bFin.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 10,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bFin.update(doc(f, 'tesla_prestamos/prestLote1'), {
      estado: 'Devuelto',
      cantidad_devuelta: 4,
      fecha_regreso: serverTimestamp(),
      checklist_regreso: [{ item: 'Cables', ok: true }],
      cierre_sin_checklist: false,
      regreso_observaciones: 'Saldo completo',
      recibido_por_uid: 'uBrigTesla',
      recibido_por_nombre: 'Brigadista Tesla',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(bFin.commit());
  });

  test('R06c-08: Devolución parcial con unidades dañadas y cierre final con incidencia', async () => {
    const f = db('uBrigTesla');
    const bSal = writeBatch(f);
    bSal.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 6,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bSal.set(
      doc(f, 'tesla_prestamos/prestLoteDan'),
      prestamoTeslaBase('prestLoteDan', 'actLote1', {
        activo_codigo: 'TES-LOT-01',
        cantidad_prestada: 4,
      }),
    );
    await assertSucceeds(bSal.commit());

    // Parcial: 2 devueltas + 1 dañada (< 4)
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteDan'), {
        cantidad_devuelta: 2,
        cantidad_danada: 1,
        regreso_observaciones: '1 cable con clavija rota',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Cierre final: 3 devueltas + 1 dañada == 4
    const bFin = writeBatch(f);
    bFin.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 9,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bFin.update(doc(f, 'tesla_prestamos/prestLoteDan'), {
      estado: 'Devuelto con incidencia',
      cantidad_devuelta: 3,
      cantidad_danada: 1,
      fecha_regreso: serverTimestamp(),
      cierre_sin_checklist: false,
      regreso_observaciones: 'Cerrado con 1 dañado',
      recibido_por_uid: 'uBrigTesla',
      recibido_por_nombre: 'Brigadista Tesla',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(bFin.commit());
  });

  test('R06c-09: Rechaza decremento en devolución parcial, exceso sobre prestada y cierre incompleto', async () => {
    const f = db('uBrigTesla');
    const bSal = writeBatch(f);
    bSal.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 6,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bSal.set(
      doc(f, 'tesla_prestamos/prestLoteErr'),
      prestamoTeslaBase('prestLoteErr', 'actLote1', {
        activo_codigo: 'TES-LOT-01',
        cantidad_prestada: 4,
      }),
    );
    await assertSucceeds(bSal.commit());

    // Primero parcial válido a 2
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteErr'), {
        cantidad_devuelta: 2,
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Decremento (2 -> 1) falla
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteErr'), {
        cantidad_devuelta: 1,
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Exceso (devuelta 3 + danada 2 = 5 > 4) falla
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteErr'), {
        cantidad_devuelta: 3,
        cantidad_danada: 2,
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Cierre normal sin saldar el total (2 < 4) falla
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteErr'), {
        estado: 'Devuelto',
        cantidad_devuelta: 2,
        fecha_regreso: serverTimestamp(),
        cierre_sin_checklist: false,
        recibido_por_uid: 'uBrigTesla',
        recibido_por_nombre: 'Brigadista Tesla',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-10: Préstamo tipo radio con accesorios_extra válido y rechazo si cantidad_prestada > 1 o > 10 accesorios', async () => {
    const f = db('uBrigTesla');
    // Radio con cantidad_prestada: 2 falla
    const bBadQty = writeBatch(f);
    bBadQty.update(doc(f, 'tesla_activos/actRadioEst1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestRadBad1'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bBadQty.set(
      doc(f, 'tesla_prestamos/prestRadBad1'),
      prestamoTeslaBase('prestRadBad1', 'actRadioEst1', {
        activo_codigo: 'R-01',
        tipo_prestamo: 'radio',
        cantidad_prestada: 2,
      }),
    );
    await assertFails(bBadQty.commit());

    // Radio con 11 accesorios falla
    const bBadAcc = writeBatch(f);
    bBadAcc.update(doc(f, 'tesla_activos/actRadioEst1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestRadBad2'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bBadAcc.set(
      doc(f, 'tesla_prestamos/prestRadBad2'),
      prestamoTeslaBase('prestRadBad2', 'actRadioEst1', {
        activo_codigo: 'R-01',
        tipo_prestamo: 'radio',
        cantidad_prestada: 1,
        accesorios_extra: Array.from({ length: 11 }, (_, i) => `Acc ${i}`),
      }),
    );
    await assertFails(bBadAcc.commit());

    // Radio válido con accesorios_extra
    const bOk = writeBatch(f);
    bOk.update(doc(f, 'tesla_activos/actRadioEst1'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: prestamoResumenValido('prestRadOk'),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bOk.set(
      doc(f, 'tesla_prestamos/prestRadOk'),
      prestamoTeslaBase('prestRadOk', 'actRadioEst1', {
        activo_codigo: 'R-01',
        tipo_prestamo: 'radio',
        cantidad_prestada: 1,
        accesorios_extra: ['Chícharo', 'Batería extra'],
      }),
    );
    await assertSucceeds(bOk.commit());
  });

  test('R06c-11: Transferencia de préstamo de lote conserva cantidades y rechaza mutar tipo_prestamo o cantidad_prestada', async () => {
    const f = db('uBrigTesla');
    const bSal = writeBatch(f);
    bSal.update(doc(f, 'tesla_activos/actLote1'), {
      cantidad_disponible: 7,
      estado: 'Disponible',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bSal.set(
      doc(f, 'tesla_prestamos/prestLoteTr'),
      prestamoTeslaBase('prestLoteTr', 'actLote1', {
        activo_codigo: 'TES-LOT-01',
        cantidad_prestada: 3,
      }),
    );
    await assertSucceeds(bSal.commit());

    // Transferencia válida
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteTr'), {
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigTeslaRadio',
        responsable_nombre: 'Operador Radio 1',
        responsable_info: '',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Mutar tipo_prestamo o cantidad_prestada falla
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteTr'), {
        tipo_prestamo: 'radio',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestLoteTr'), {
        cantidad_prestada: 5,
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  // ── Operativos de equipo: tesla_operativos_equipo (5) ──────────────────────

  test('R06c-12: Ciclo completo Planeado -> edición -> En_curso -> actualización -> Pendiente_revision -> Cerrado', async () => {
    const f = db('uBrigTesla');
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_operativos_equipo/opEqCiclo1'),
        operativoEquipoBase('opEqCiclo1'),
      ),
    );
    // Edición en Planeado
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqCiclo1'), {
        nombre_operativo: 'Operativo Maratón Universitario (Actualizado)',
        items_planeados: [{ activo_id: 'actLote1', cantidad: 6 }],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Despacho Planeado -> En_curso
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqCiclo1'), {
        estado: 'En_curso',
        fecha_salida: serverTimestamp(),
        despachado_por_uid: 'uBrigTesla',
        items_despachados: [{ activo_id: 'actLote1', cantidad: 6 }],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Agregado en curso (En_curso -> En_curso)
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqCiclo1'), {
        items_despachados: [
          { activo_id: 'actLote1', cantidad: 6 },
          { activo_id: 'actDisp1', cantidad: 1 },
        ],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Regreso rápido En_curso -> Pendiente_revision
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqCiclo1'), {
        estado: 'Pendiente_revision',
        fecha_regreso_rapido: serverTimestamp(),
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Revisión y cierre Pendiente_revision -> Cerrado (por otro integrante Tesla)
    await assertSucceeds(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_operativos_equipo/opEqCiclo1'), {
        estado: 'Cerrado',
        fecha_cierre: serverTimestamp(),
        revisado_por_uid: 'uBrigTeslaRadio',
        consumibles_usados: [{ activo_id: 'actConsUnid', cantidad: 4 }],
        incidencias_regreso: [{ descripcion: 'Cable sucio', severidad: 'Leve' }],
        notas_cierre: 'Todo verificado e inventariado',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-13: Ciclo directo En_curso en create -> Cerrado inmediato', async () => {
    const f = db('uBrigTesla');
    await assertSucceeds(
      setDoc(
        doc(f, 'tesla_operativos_equipo/opEqDirecto1'),
        operativoEquipoBase('opEqDirecto1', {
          estado: 'En_curso',
          fecha_salida: serverTimestamp(),
          despachado_por_uid: 'uBrigTesla',
          items_despachados: [{ activo_id: 'actDisp1', cantidad: 1 }],
        }),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqDirecto1'), {
        estado: 'Cerrado',
        fecha_cierre: serverTimestamp(),
        revisado_por_uid: 'uBrigTesla',
        notas_cierre: 'Revisión inmediata sin incidencias',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-14: Cancelación de Planeado permitida a creador y Jefatura, rechazada a otro brigadista', async () => {
    // Otro brigadista no creador falla
    await assertFails(
      updateDoc(doc(db('uBrigTeslaRadio'), 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'Cancelado',
        actualizado_por_uid: 'uBrigTeslaRadio',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Jefe Tesla puede cancelar aunque no sea creador
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'Cancelado',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Creador propio puede cancelar su planeado
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_operativos_equipo/opEqPlanPropio'),
        operativoEquipoBase('opEqPlanPropio'),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(db('uBrigTesla'), 'tesla_operativos_equipo/opEqPlanPropio'), {
        estado: 'Cancelado',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06c-15: Bloqueo total de update en Cerrado/Cancelado (incluso Admin) y prohibición de delete', async () => {
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'tesla_operativos_equipo/opEqCerrado1'), {
        notas_cierre: 'Alterado tras cierre',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uAdminCap'), 'tesla_operativos_equipo/opEqCancel1'), {
        estado: 'Planeado',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      deleteDoc(doc(db('uAdminCap'), 'tesla_operativos_equipo/opEqPlan1')),
    );
  });

  test('R06c-16: Rechaza saltos de estado inválidos y acceso de usuario Socorros en tesla_operativos_equipo', async () => {
    const f = db('uBrigTesla');
    // Planeado -> Cerrado falla
    await assertFails(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'Cerrado',
        fecha_cierre: serverTimestamp(),
        revisado_por_uid: 'uBrigTesla',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Planeado -> Pendiente_revision falla
    await assertFails(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'Pendiente_revision',
        fecha_regreso_rapido: serverTimestamp(),
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Pendiente_revision -> En_curso falla
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'En_curso',
        fecha_salida: serverTimestamp(),
        despachado_por_uid: 'uBrigTesla',
        items_despachados: [{ activo_id: 'actLote1', cantidad: 2 }],
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'Pendiente_revision',
        fecha_regreso_rapido: serverTimestamp(),
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'tesla_operativos_equipo/opEqPlan1'), {
        estado: 'En_curso',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    // Socorros bloqueado para leer/listar/crear
    await assertFails(getDoc(doc(db('uBrigSocorros'), 'tesla_operativos_equipo/opEqPlan1')));
    await assertFails(getDocs(collection(db('uJefeSocorros'), 'tesla_operativos_equipo')));
    await assertFails(
      setDoc(
        doc(db('uBrigSocorros'), 'tesla_operativos_equipo/opEqSocFail'),
        operativoEquipoBase('opEqSocFail', {
          creado_por_uid: 'uBrigSocorros',
          actualizado_por_uid: 'uBrigSocorros',
        }),
      ),
    );
  });

  // ── Movimientos nuevos en tesla_movimientos_activo (2) ─────────────────────

  test('R06c-17: Brigadista crea movimientos con los 4 nuevos tipos operativos RFC-06C', async () => {
    const f = db('uBrigTesla');
    for (const [idx, tipo] of ['Devolucion_parcial', 'Consumo', 'Salida_operativo', 'Regreso_operativo'].entries()) {
      await assertSucceeds(
        setDoc(
          doc(f, `tesla_movimientos_activo/movV2_${idx}`),
          movimientoActivoBase(`movV2_${idx}`, 'actLote1', {
            activo_codigo: 'TES-LOT-01',
            tipo,
            detalle: `Movimiento operativo ${tipo}`,
          }),
        ),
      );
    }
  });

  test('R06c-18: Rechaza tipo de movimiento no catalogado y mantiene inmutabilidad', async () => {
    const f = db('uJefeTesla');
    await assertFails(
      setDoc(
        doc(f, 'tesla_movimientos_activo/movInvalido'),
        movimientoActivoBase('movInvalido', 'actLote1', {
          tipo: 'TipoInventado',
          actor_uid: 'uJefeTesla',
          actor_nombre: 'Jefe Tesla',
        }),
      ),
    );
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-03A: Operadores de Radio fuera de TESLA en CECOM (16 casos: T1–T16)
// -----------------------------------------------------------------------------

async function sembrarRfc03a() {
  await sembrarRfc02();
  await sembrarRfc04();
  await sembrarRfc05();
  await sembrarRfc06();

  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

    await setDoc(
      doc(f, 'usuarios/uOpRadioSocorros'),
      usuarioBase('uOpRadioSocorros', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Socorros',
        ayudantia_slot: 'Socorros',
        estatus: 'Activo',
        autorizado_radio: true,
        clave_radio: 'SOC-10',
      }),
    );

    await setDoc(
      doc(f, 'usuarios/uOpRadioAlfa'),
      usuarioBase('uOpRadioAlfa', {
        rol_sistema: 'Brigadista',
        etapa: 'Alfa',
        grupo_operativo: 'Alfa',
        ayudantia: 'Ninguna',
        ayudantia_slot: 'Ninguna',
        estatus: 'Activo',
        autorizado_radio: true,
        clave_radio: 'ALFA-10',
      }),
    );

    await setDoc(
      doc(f, 'usuarios/uOpRadioSocorrosInactivo'),
      usuarioBase('uOpRadioSocorrosInactivo', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Socorros',
        ayudantia_slot: 'Socorros',
        estatus: 'Inactivo',
        autorizado_radio: true,
        clave_radio: 'SOC-99',
      }),
    );

    await setDoc(doc(f, 'tesla_operadores_radio/uBrigTeslaRadio'), {
      uid: 'uBrigTeslaRadio',
      nombre_completo: 'Operador Tesla 1',
      clave_radio: 'TESLA-101',
      activo: true,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: ahora,
    });
  });
}

describe('RFC-03A: Operadores de Radio fuera de TESLA en CECOM', () => {
  beforeEach(async () => {
    await sembrarRfc03a();
  });

  test('R03A-T1: uOpRadioSocorros lee tesla_eventos_cecom (get y list)', async () => {
    const f = db('uOpRadioSocorros');
    const snapDoc = await assertSucceeds(getDoc(doc(f, 'tesla_eventos_cecom/evGuardia')));
    assert.equal(snapDoc.data().estado, 'Abierta');
    const snapList = await assertSucceeds(getDocs(collection(f, 'tesla_eventos_cecom')));
    assert.ok(snapList.docs.length >= 1);
  });

  test('R03A-T2: uOpRadioSocorros intenta crear un evento en tesla_eventos_cecom falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uOpRadioSocorros'), 'tesla_eventos_cecom/evSocFail'),
        eventoCecomBase('evSocFail', {
          abierto_por_uid: 'uOpRadioSocorros',
          abierto_por_nombre: 'Operador Socorros',
        }),
      ),
    );
  });

  test('R03A-T3: uOpRadioSocorros intenta cerrar un evento abierto falla', async () => {
    const f = db('uOpRadioSocorros');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'), {
      estado: 'Cerrado',
      entrega: entregaTurnoValida('uOpRadioSocorros', 'Operador Socorros'),
      cerrado_por_uid: 'uOpRadioSocorros',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_eventos_cecom/evGuardia'), {
      estado: 'Cerrada',
      turno_activo_id: null,
      respaldo_confirmado: true,
      cerrado_por_uid: 'uOpRadioSocorros',
      cerrado_por_nombre: 'Operador Socorros',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R03A-T4: uOpRadioSocorros abre el primer turno incluyéndose a sí mismo (batch de 2 docs)', async () => {
    const f = db('uOpRadioSocorros');
    const b = writeBatch(f);
    b.set(
      doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos/turnoSoc1'),
      turnoCecomBase('evGuardiaSinTurno', 'turnoSoc1', {
        operadores_uids: ['uOpRadioSocorros'],
        operadores_claves: ['SOC-10'],
        abierto_por_uid: 'uOpRadioSocorros',
      }),
    );
    b.update(doc(f, 'tesla_eventos_cecom/evGuardiaSinTurno'), {
      turno_activo_id: 'turnoSoc1',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());

    const snapTurnos = await assertSucceeds(
      getDocs(collection(f, 'tesla_eventos_cecom/evGuardiaSinTurno/turnos')),
    );
    assert.equal(snapTurnos.docs.length, 1);
  });

  test('R03A-T5: Relevo de turno TESLA hacia uOpRadioSocorros como operador entrante (incl. 3 operadores)', async () => {
    const f = db('uBrigTeslaRadio');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'), {
      estado: 'Cerrado',
      entrega: entregaTurnoValida('uBrigTeslaRadio', 'Operador Tesla 1'),
      cerrado_por_uid: 'uBrigTeslaRadio',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoRelevoExt1'),
      turnoCecomBase('evGuardia', 'turnoRelevoExt1', {
        operadores_uids: ['uOpRadioSocorros', 'uOpRadioAlfa', 'uBrigTeslaRadio2'],
        operadores_claves: ['SOC-10', 'ALFA-10', 'TESLA-102'],
        relevo_de: 'turnoGuardia1',
        abierto_por_uid: 'uBrigTeslaRadio',
      }),
    );
    b.update(doc(f, 'tesla_eventos_cecom/evGuardia'), {
      turno_activo_id: 'turnoRelevoExt1',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());

    // Segundo relevo iniciado por el propio uOpRadioSocorros (valida update de turno en relevo)
    const fSoc = db('uOpRadioSocorros');
    const b2 = writeBatch(fSoc);
    b2.update(doc(fSoc, 'tesla_eventos_cecom/evGuardia/turnos/turnoRelevoExt1'), {
      estado: 'Cerrado',
      entrega: entregaTurnoValida('uOpRadioSocorros', 'Operador Socorros'),
      cerrado_por_uid: 'uOpRadioSocorros',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    });
    b2.set(
      doc(fSoc, 'tesla_eventos_cecom/evGuardia/turnos/turnoRelevoExt2'),
      turnoCecomBase('evGuardia', 'turnoRelevoExt2', {
        operadores_uids: ['uOpRadioSocorros'],
        operadores_claves: ['SOC-10'],
        relevo_de: 'turnoRelevoExt1',
        abierto_por_uid: 'uOpRadioSocorros',
      }),
    );
    b2.update(doc(fSoc, 'tesla_eventos_cecom/evGuardia'), {
      turno_activo_id: 'turnoRelevoExt2',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b2.commit());
  });

  test('R03A-T6: uOpRadioSocorros crea un registro v2 en evento Guardia', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uOpRadioSocorros'), 'bitacora_radio_registros/regSocV2'),
        registroRadioV2Base('regSocV2', {
          origen: 'SOC-10',
          registrado_por: 'Operador Socorros',
          registrado_por_uid: 'uOpRadioSocorros',
        }),
      ),
    );
  });

  test('R03A-T7: uOpRadioSocorros edita su propio registro v2 y no puede editar el de otro operador', async () => {
    const f = db('uOpRadioSocorros');
    await assertSucceeds(
      setDoc(
        doc(f, 'bitacora_radio_registros/regSocPropio'),
        registroRadioV2Base('regSocPropio', {
          origen: 'SOC-10',
          actividades: 'Texto inicial de transmisión',
          registrado_por: 'Operador Socorros',
          registrado_por_uid: 'uOpRadioSocorros',
        }),
      ),
    );

    // Edición de su propio registro -> OK
    await assertSucceeds(
      updateDoc(doc(f, 'bitacora_radio_registros/regSocPropio'), {
        actividades: 'Texto corregido por el autor',
        claves_detectadas: ['10-4'],
        fue_editado: true,
        actividad_original_respaldo: 'Texto inicial de transmisión',
        editado_en: serverTimestamp(),
        editado_por: 'Operador Socorros',
        editado_por_uid: 'uOpRadioSocorros',
        motivo_edicion: 'Corrección de hora reportada',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Intento de editar registro de otro operador (regV2Guardia es de uBrigTeslaRadio) -> FAIL
    await assertFails(
      updateDoc(doc(f, 'bitacora_radio_registros/regV2Guardia'), {
        actividades: 'Intento editar registro ajeno',
        claves_detectadas: [],
        fue_editado: true,
        actividad_original_respaldo: 'Unidad en recorrido preventivo',
        editado_en: serverTimestamp(),
        editado_por: 'Operador Socorros',
        editado_por_uid: 'uOpRadioSocorros',
        motivo_edicion: 'Intento ajeno',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R03A-T8: uOpRadioSocorros marca y atiende un seguimiento en registro v2', async () => {
    const f = db('uOpRadioSocorros');
    await assertSucceeds(
      updateDoc(doc(f, 'bitacora_radio_registros/regV2Guardia'), {
        requiere_seguimiento: true,
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'bitacora_radio_registros/regV2Guardia'), {
        requiere_seguimiento: false,
        atendido_en: serverTimestamp(),
        atendido_por: 'Operador Socorros',
        atendido_por_uid: 'uOpRadioSocorros',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R03A-T9: uOpRadioSocorros crea un canal v2 y ejecuta arrayUnion de unidades', async () => {
    const f = db('uOpRadioSocorros');
    await assertSucceeds(
      setDoc(
        doc(f, 'canales_radio/canalSocV2'),
        canalRadioV2Base('canalSocV2', {
          nombre_canal: 'Canal Apoyo Socorros',
          creado_por: 'Operador Socorros',
          creado_por_uid: 'uOpRadioSocorros',
        }),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(f, 'canales_radio/canalSocV2'), {
        unidades_participantes: arrayUnion('SOC-10', 'ALFA-10'),
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R03A-T10: uOpRadioSocorros lee tesla_operadores_radio y no puede escribir ahí', async () => {
    const f = db('uOpRadioSocorros');
    const snap = await assertSucceeds(getDocs(collection(f, 'tesla_operadores_radio')));
    assert.ok(snap.docs.length >= 1);

    await assertFails(
      setDoc(doc(f, 'tesla_operadores_radio/uOpRadioSocorros'), {
        uid: 'uOpRadioSocorros',
        nombre_completo: 'Auto alta ilegal',
        clave_radio: 'SOC-10',
        activo: true,
        actualizado_por_uid: 'uOpRadioSocorros',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R03A-T11: uOpRadioSocorros lee tesla_config/app y catalogo_claves', async () => {
    const f = db('uOpRadioSocorros');
    const cfg = await assertSucceeds(getDoc(doc(f, 'tesla_config/app')));
    assert.ok(cfg.exists());

    const clave = await assertSucceeds(getDoc(doc(f, 'catalogo_claves/clave_70')));
    assert.ok(clave.exists());
    const clavesList = await assertSucceeds(getDocs(collection(f, 'catalogo_claves')));
    assert.ok(clavesList.docs.length >= 1);
  });

  test('R03A-T12: uOpRadioSocorros NO puede leer unidades, hitos, triage_registros, tesla_activos ni tesla_prestamos, ni crear triage_registros', async () => {
    const f = db('uOpRadioSocorros');
    await assertFails(getDoc(doc(f, 'tesla_eventos_cecom/evGuardia/unidades/uBase1')));
    await assertFails(getDocs(collection(f, 'tesla_eventos_cecom/evGuardia/unidades')));
    await assertFails(getDoc(doc(f, 'tesla_eventos_cecom/evGuardia/hitos/hBase1')));
    await assertFails(getDocs(collection(f, 'tesla_eventos_cecom/evGuardia/hitos')));
    await assertFails(getDoc(doc(f, 'triage_registros/triGuardia1')));
    await assertFails(getDocs(collection(f, 'triage_registros')));
    await assertFails(
      setDoc(
        doc(f, 'triage_registros/triSocFail'),
        triageOperativoBase('evGuardia', 'triSocFail', {
          creado_por: 'Operador Socorros',
          creado_por_uid: 'uOpRadioSocorros',
          actualizado_por_uid: 'uOpRadioSocorros',
        }),
      ),
    );
    await assertFails(getDoc(doc(f, 'tesla_activos/actDisp1')));
    await assertFails(getDocs(collection(f, 'tesla_activos')));
    await assertFails(getDoc(doc(f, 'tesla_prestamos/prestAct1')));
    await assertFails(getDocs(collection(f, 'tesla_prestamos')));
  });

  test('R03A-T13: uBrigSocorros (sin autorizado_radio) NO puede leer tesla_eventos_cecom ni crear registro v2', async () => {
    const f = db('uBrigSocorros');
    await assertFails(getDoc(doc(f, 'tesla_eventos_cecom/evGuardia')));
    await assertFails(getDocs(collection(f, 'tesla_eventos_cecom')));
    await assertFails(
      setDoc(
        doc(f, 'bitacora_radio_registros/regBrigSocFail'),
        registroRadioV2Base('regBrigSocFail', {
          registrado_por: 'Brigadista Socorros',
          registrado_por_uid: 'uBrigSocorros',
        }),
      ),
    );
  });

  test('R03A-T14: uOpRadioSocorrosInactivo NO puede leer eventos ni ser operador entrante en un relevo', async () => {
    await assertFails(getDoc(doc(db('uOpRadioSocorrosInactivo'), 'tesla_eventos_cecom/evGuardia')));

    const f = db('uBrigTeslaRadio');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoGuardia1'), {
      estado: 'Cerrado',
      entrega: entregaTurnoValida('uBrigTeslaRadio', 'Operador Tesla 1'),
      cerrado_por_uid: 'uBrigTeslaRadio',
      cerrado_en: serverTimestamp(),
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_eventos_cecom/evGuardia/turnos/turnoInactFail'),
      turnoCecomBase('evGuardia', 'turnoInactFail', {
        operadores_uids: ['uOpRadioSocorrosInactivo'],
        operadores_claves: ['SOC-99'],
        relevo_de: 'turnoGuardia1',
        abierto_por_uid: 'uBrigTeslaRadio',
      }),
    );
    b.update(doc(f, 'tesla_eventos_cecom/evGuardia'), {
      turno_activo_id: 'turnoInactFail',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R03A-T15: uOpRadioSocorros lee un operativo activo en operativos', async () => {
    const f = db('uOpRadioSocorros');
    const snap = await assertSucceeds(getDoc(doc(f, 'operativos/opActivo')));
    assert.equal(snap.data().estatus, 'Activo');
    const lista = await assertSucceeds(
      getDocs(query(collection(f, 'operativos'), where('estatus', '==', 'Activo'))),
    );
    assert.ok(lista.docs.length >= 1);
  });

  test('R03A-T16: Admin da de alta a uOpRadioSocorros en tesla_operadores_radio (activo=true), Jefe Tesla falla y uOpRadioAlfa crea registro v2', async () => {
    // Jefe Tesla intenta dar de alta a uOpRadioSocorros -> FAIL (fuera de TESLA)
    await assertFails(
      setDoc(doc(db('uJefeTesla'), 'tesla_operadores_radio/uOpRadioSocorros'), {
        uid: 'uOpRadioSocorros',
        nombre_completo: 'Operador Socorros',
        clave_radio: 'SOC-10',
        activo: true,
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );

    // Admin da de alta a uOpRadioSocorros con activo=true -> OK
    await assertSucceeds(
      setDoc(doc(db('uAdminCap'), 'tesla_operadores_radio/uOpRadioSocorros'), {
        uid: 'uOpRadioSocorros',
        nombre_completo: 'Operador Socorros',
        clave_radio: 'SOC-10',
        activo: true,
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );

    // uOpRadioAlfa (etapa Alfa con autorizado_radio: true) crea registro v2 -> OK
    await assertSucceeds(
      setDoc(
        doc(db('uOpRadioAlfa'), 'bitacora_radio_registros/regAlfaV2'),
        registroRadioV2Base('regAlfaV2', {
          origen: 'ALFA-10',
          registrado_por: 'Operador Alfa',
          registrado_por_uid: 'uOpRadioAlfa',
        }),
      ),
    );
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-06B · Puente Candado Duro TESLA (24 casos: R06B-01 – R06B-24)
// -----------------------------------------------------------------------------

function asistenciaCandadoBase(id, extra = {}) {
  const ahora = Timestamp.now();
  return {
    id,
    operativo_id: 'opActivo',
    operativo_nombre: 'Operativo opActivo',
    usuario_uid: 'uBrigSocorros',
    usuario_nombre: 'Integrante Prueba',
    usuario_cuenta: '20201234',
    grupo_operativo: 'Ninguno',
    ayudantia_slot: 'Socorros',
    rol_en_turno: 'Atención',
    estado_operativo: 'En servicio',
    signos_vitales: {
      spo2: 98,
      fc: 72,
      fr: 16,
      ta: '120/80',
      temp: 36.5,
      tomado_en: null,
      tomado_por: null,
    },
    metodo_entrada: 'Manual',
    hora_entrada: ahora,
    hora_salida: null,
    horas_totales: null,
    salida_cerrada_manual: false,
    equipos_bupc_pendientes: 0,
    registrado_por_uid: 'uJefeSocorros',
    creado_en: ahora,
    actualizado_en: ahora,
    ...extra,
  };
}

function equipoTurnoTeslaBase(id, extra = {}) {
  const ahora = Timestamp.now();
  return {
    id,
    asistencia_id: 'asisSocAbierta',
    operativo_id: 'opActivo',
    operativo_nombre: 'Operativo opActivo',
    usuario_uid: 'uBrigSocorros',
    usuario_nombre: 'Integrante Prueba',
    nombre_articulo: 'Radio Portátil VHF',
    codigo_inventario: 'TES-RAD001',
    origen_material: 'BUPC_Asignado',
    estado_reporte: 'OK',
    falla_reportada: '',
    devuelto: false,
    devuelto_en: null,
    devuelto_por_uid: null,
    acta_incidencia: null,
    cantidad: 1,
    ayudantia_slot: 'Socorros',
    origen_sistema: 'TESLA',
    activo_tesla_id: 'actRad001',
    prestamo_tesla_id: 'prestCandado1',
    creado_por_uid: 'uBrigTesla',
    creado_por_nombre: 'Brigadista Tesla',
    creado_en: ahora,
    actualizado_en: ahora,
    ...extra,
  };
}

async function sembrarRfc06b() {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

    // Presencia y asistencia abierta de uBrigSocorros en opActivo
    await setDoc(doc(f, 'operativos/opActivo/presentes/uBrigSocorros'), {
      uid: 'uBrigSocorros',
      asistencia_id: 'asisSocAbierta',
      ayudantia_slot: 'Socorros',
      creado_en: ahora,
    });
    await setDoc(
      doc(f, 'asistencias_personal/asisSocAbierta'),
      asistenciaCandadoBase('asisSocAbierta'),
    );

    // Asistencia cerrada (hora_salida != null) en opActivo
    await setDoc(
      doc(f, 'asistencias_personal/asisSocCerrada'),
      asistenciaCandadoBase('asisSocCerrada', {
        estado_operativo: 'Retirado',
        hora_salida: ahora,
        horas_totales: 3,
      }),
    );

    // Asistencia abierta en opFinalizado con 1 equipo TESLA y 1 equipo no-TESLA pendientes
    await setDoc(
      doc(f, 'asistencias_personal/asisSocFinalizado'),
      asistenciaCandadoBase('asisSocFinalizado', {
        operativo_id: 'opFinalizado',
        operativo_nombre: 'Operativo opFinalizado',
        equipos_bupc_pendientes: 2,
      }),
    );
    await setDoc(
      doc(f, 'equipos_turno/eqTeslaFin'),
      equipoTurnoTeslaBase('eqTeslaFin', {
        asistencia_id: 'asisSocFinalizado',
        operativo_id: 'opFinalizado',
        operativo_nombre: 'Operativo opFinalizado',
        activo_tesla_id: 'actRadFin',
        prestamo_tesla_id: 'prestFin1',
      }),
    );
    const eqNoTeslaFin = equipoTurnoTeslaBase('eqNoTeslaFin', {
      asistencia_id: 'asisSocFinalizado',
      operativo_id: 'opFinalizado',
      operativo_nombre: 'Operativo opFinalizado',
      nombre_articulo: 'Botiquín Socorros',
      codigo_inventario: 'SOC-BOT-01',
      creado_por_uid: 'uJefeSocorros',
      creado_por_nombre: 'Jefe Socorros',
    });
    delete eqNoTeslaFin.origen_sistema;
    delete eqNoTeslaFin.activo_tesla_id;
    delete eqNoTeslaFin.prestamo_tesla_id;
    await setDoc(doc(f, 'equipos_turno/eqNoTeslaFin'), eqNoTeslaFin);

    // Activos TESLA disponibles para pruebas de candado
    await setDoc(
      doc(f, 'tesla_activos/actRad001'),
      activoTeslaBase('actRad001', {
        codigo: 'TES-RAD001',
        en_estacion_radios: true,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, 'tesla_activos/actRad002'),
      activoTeslaBase('actRad002', {
        codigo: 'TES-RAD002',
        en_estacion_radios: true,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
  });
}

async function sembrarPrestamoCandadoActivo({
  prestamoId = 'prestCandado1',
  activoId = 'actRad001',
  activoCodigo = 'TES-RAD001',
  equipoTurnoId = 'eqCandado1',
  pendientes = 1,
} = {}) {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    await setDoc(
      doc(f, `tesla_activos/${activoId}`),
      activoTeslaBase(activoId, {
        codigo: activoCodigo,
        en_estacion_radios: true,
        estado: 'Prestado',
        cantidad_disponible: 0,
        prestamo_vigente: {
          prestamo_id: prestamoId,
          libro: 'OPERATIVO_CANDADO',
          responsable_tipo: 'BUPC',
          responsable_uid: 'uBrigSocorros',
          responsable_nombre: 'Integrante Prueba',
          operativo_id: 'opActivo',
          fecha_salida_local: '2026-12-08 08:30',
        },
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, `tesla_prestamos/${prestamoId}`),
      prestamoTeslaBase(prestamoId, activoId, {
        activo_codigo: activoCodigo,
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisSocAbierta',
        equipo_turno_id: equipoTurnoId,
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
        fecha_salida: ahora,
        actualizado_en: ahora,
      }),
    );
    await setDoc(
      doc(f, `equipos_turno/${equipoTurnoId}`),
      equipoTurnoTeslaBase(equipoTurnoId, {
        codigo_inventario: activoCodigo,
        activo_tesla_id: activoId,
        prestamo_tesla_id: prestamoId,
      }),
    );
    await updateDoc(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: pendientes,
      actualizado_en: ahora,
    });
  });
}

describe('RFC-06B · Puente Candado Duro TESLA', () => {
  beforeEach(async () => {
    await sembrarRfc06b();
  });

  // --- Presencia y privacidad (3) ---

  test('R06B-01: uBrigTesla lee operativos/opActivo/presentes/uBrigSocorros (get)', async () => {
    const snap = await assertSucceeds(
      getDoc(doc(db('uBrigTesla'), 'operativos/opActivo/presentes/uBrigSocorros')),
    );
    assert.equal(snap.data().asistencia_id, 'asisSocAbierta');
  });

  test('R06B-02: uBrigTesla intenta list sobre operativos/opActivo/presentes falla', async () => {
    await assertFails(
      getDocs(collection(db('uBrigTesla'), 'operativos/opActivo/presentes')),
    );
  });

  test('R06B-03: uBrigTesla intenta leer asistencias_personal de uBrigSocorros (signos_vitales) falla', async () => {
    await assertFails(
      getDoc(doc(db('uBrigTesla'), 'asistencias_personal/asisSocAbierta')),
    );
  });

  // --- Salida con Candado Duro (7) ---

  test('R06B-04: uBrigTesla presta radio TESLA a uBrigSocorros en batch de 5 docs con OPERATIVO_CANDADO', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);

    b.set(
      doc(f, 'tesla_prestamos/prestCandado1'),
      prestamoTeslaBase('prestCandado1', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisSocAbierta',
        equipo_turno_id: 'eqCandado1',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
      }),
    );
    b.update(doc(f, 'tesla_activos/actRad001'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: {
        prestamo_id: 'prestCandado1',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'tesla_movimientos_activo/movCandado1'),
      movimientoActivoBase('movCandado1', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        tipo: 'Salida',
        prestamo_id: 'prestCandado1',
        operativo_id: 'opActivo',
        evento_id: null,
        detalle: 'Salida con candado duro a uBrigSocorros',
      }),
    );
    b.set(
      doc(f, 'equipos_turno/eqCandado1'),
      equipoTurnoTeslaBase('eqCandado1', {
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    b.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });

    await assertSucceeds(b.commit());
  });

  test('R06B-05: Préstamo con asistencia_id != null sin crear su equipos_turno falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);

    b.set(
      doc(f, 'tesla_prestamos/prestSinEq'),
      prestamoTeslaBase('prestSinEq', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisSocAbierta',
        equipo_turno_id: 'eqNoExiste',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
      }),
    );
    b.update(doc(f, 'tesla_activos/actRad001'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: {
        prestamo_id: 'prestSinEq',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });

    await assertFails(b.commit());
  });

  test('R06B-06: Préstamo con asistencia_id que no coincide con presentes/{uid}.asistencia_id falla', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'asistencias_personal/asisOtra'),
        asistenciaCandadoBase('asisOtra'),
      );
    });

    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'tesla_prestamos/prestMismatch'),
      prestamoTeslaBase('prestMismatch', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisOtra',
        equipo_turno_id: 'eqMismatch',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
      }),
    );
    b.update(doc(f, 'tesla_activos/actRad001'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: {
        prestamo_id: 'prestMismatch',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'equipos_turno/eqMismatch'),
      equipoTurnoTeslaBase('eqMismatch', {
        asistencia_id: 'asisOtra',
        prestamo_tesla_id: 'prestMismatch',
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    b.update(doc(f, 'asistencias_personal/asisOtra'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });

    await assertFails(b.commit());
  });

  test('R06B-07: Préstamo a asistencia ya cerrada (hora_salida != null) falla', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'operativos/opActivo/presentes/uBrigSocorros'), {
        uid: 'uBrigSocorros',
        asistencia_id: 'asisSocCerrada',
        ayudantia_slot: 'Socorros',
        creado_en: Timestamp.now(),
      });
    });

    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'tesla_prestamos/prestCerrada'),
      prestamoTeslaBase('prestCerrada', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisSocCerrada',
        equipo_turno_id: 'eqCerrada',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
      }),
    );
    b.update(doc(f, 'tesla_activos/actRad001'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: {
        prestamo_id: 'prestCerrada',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'equipos_turno/eqCerrada'),
      equipoTurnoTeslaBase('eqCerrada', {
        asistencia_id: 'asisSocCerrada',
        prestamo_tesla_id: 'prestCerrada',
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    b.update(doc(f, 'asistencias_personal/asisSocCerrada'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });

    await assertFails(b.commit());
  });

  test('R06B-08: uBrigTesla intenta incrementar equipos_bupc_pendientes en +2 falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'asistencias_personal/asisSocAbierta'), {
        equipos_bupc_pendientes: 2,
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06B-09: uBrigTesla intenta modificar hora_salida o signos_vitales de uBrigSocorros falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'asistencias_personal/asisSocAbierta'), {
        hora_salida: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'asistencias_personal/asisSocAbierta'), {
        signos_vitales: {
          spo2: 95,
          fc: 80,
          fr: 18,
          ta: '110/70',
          temp: 36.8,
          tomado_en: null,
          tomado_por: null,
        },
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06B-10: Encargado de Socorros intenta crear equipos_turno falsificando origen_sistema TESLA falla', async () => {
    const f = db('uJefeSocorros');
    const b = writeBatch(f);
    b.set(
      doc(f, 'equipos_turno/eqFalsoTesla'),
      equipoTurnoTeslaBase('eqFalsoTesla', {
        creado_por_uid: 'uJefeSocorros',
        creado_por_nombre: 'Jefe Socorros',
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    b.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  // --- Candado activo y D2 (5) ---

  test('R06B-11: uBrigSocorros intenta cerrar su propia salida mientras tiene radio TESLA pendiente falla', async () => {
    await sembrarPrestamoCandadoActivo();
    const f = db('uBrigSocorros');
    const b = writeBatch(f);
    b.delete(doc(f, 'operativos/opActivo/presentes/uBrigSocorros'));
    b.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      hora_salida: serverTimestamp(),
      horas_totales: 2.5,
      estado_operativo: 'Retirado',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R06B-12: Encargado de Socorros intenta marcar devuelto: true en equipos_turno TESLA falla', async () => {
    await sembrarPrestamoCandadoActivo();
    await assertFails(
      updateDoc(doc(db('uJefeSocorros'), 'equipos_turno/eqCandado1'), {
        devuelto: true,
        estado_reporte: 'Devuelto',
        devuelto_en: serverTimestamp(),
        devuelto_por_uid: 'uJefeSocorros',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06B-13: Encargado de Socorros intenta levantar ActaIncidencia sobre equipos_turno TESLA falla', async () => {
    await sembrarPrestamoCandadoActivo();
    await assertFails(
      updateDoc(doc(db('uJefeSocorros'), 'equipos_turno/eqCandado1'), {
        estado_reporte: 'Incidencia',
        acta_incidencia: {
          motivo: 'Intento no autorizado',
          evidencia_id: null,
          registrado_por_uid: 'uJefeSocorros',
          registrado_por_nombre: 'Jefe Socorros',
          registrado_en: serverTimestamp(),
        },
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06B-14: uJefeTesla levanta ActaIncidencia con evidencia WebP sobre equipos_turno TESLA de uBrigSocorros y decrementa pendientes (D2)', async () => {
    await sembrarPrestamoCandadoActivo();
    const f = db('uJefeTesla');
    const b = writeBatch(f);

    b.set(doc(f, 'evidencias_equipos/evIncTesla1'), {
      id: 'evIncTesla1',
      equipo_id: 'eqCandado1',
      asistencia_id: 'asisSocAbierta',
      operativo_id: 'opActivo',
      imagen_webp_base64: FOTO_WEBP_VALIDA,
      creado_por_uid: 'uJefeTesla',
      creado_en: serverTimestamp(),
    });
    b.update(doc(f, 'equipos_turno/eqCandado1'), {
      estado_reporte: 'Incidencia',
      acta_incidencia: {
        motivo: 'Antena dañada durante el operativo',
        evidencia_id: 'evIncTesla1',
        registrado_por_uid: 'uJefeTesla',
        registrado_por_nombre: 'Jefe Tesla',
        registrado_en: serverTimestamp(),
      },
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 0,
      actualizado_en: serverTimestamp(),
    });

    await assertSucceeds(b.commit());
    const snapEv = await assertSucceeds(getDoc(doc(f, 'evidencias_equipos/evIncTesla1')));
    assert.equal(snapEv.exists(), true);
  });

  test('R06B-15: uBrigSocorros reporta estado_reporte Con_Falla en su propio radio TESLA asignado', async () => {
    await sembrarPrestamoCandadoActivo();
    await assertSucceeds(
      updateDoc(doc(db('uBrigSocorros'), 'equipos_turno/eqCandado1'), {
        estado_reporte: 'Con_Falla',
        falla_reportada: 'Audio entrecortado en canal 2',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  // --- Devolución, D1 y D3 (5) ---

  test('R06B-16: uBrigTesla registra devolución normal (5 docs, 1 -> 0) y luego uBrigSocorros cierra su salida', async () => {
    await sembrarPrestamoCandadoActivo();
    const fTesla = db('uBrigTesla');
    const bDev = writeBatch(fTesla);

    bDev.update(doc(fTesla, 'tesla_prestamos/prestCandado1'), {
      estado: 'Devuelto',
      cantidad_devuelta: 1,
      cantidad_danada: 0,
      fecha_regreso: serverTimestamp(),
      cierre_sin_checklist: false,
      regreso_observaciones: 'Devuelto en buen estado',
      recibido_por_uid: 'uBrigTesla',
      recibido_por_nombre: 'Brigadista Tesla',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bDev.update(doc(fTesla, 'tesla_activos/actRad001'), {
      estado: 'Disponible',
      prestamo_vigente: null,
      cantidad_disponible: 1,
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bDev.set(
      doc(fTesla, 'tesla_movimientos_activo/movRegCandado1'),
      movimientoActivoBase('movRegCandado1', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        tipo: 'Regreso',
        prestamo_id: 'prestCandado1',
        operativo_id: 'opActivo',
        evento_id: null,
        detalle: 'Regreso normal de radio con candado',
      }),
    );
    bDev.update(doc(fTesla, 'equipos_turno/eqCandado1'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bDev.update(doc(fTesla, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 0,
      actualizado_en: serverTimestamp(),
    });

    await assertSucceeds(bDev.commit());

    const fSoc = db('uBrigSocorros');
    const bSal = writeBatch(fSoc);
    bSal.delete(doc(fSoc, 'operativos/opActivo/presentes/uBrigSocorros'));
    bSal.update(doc(fSoc, 'asistencias_personal/asisSocAbierta'), {
      hora_salida: serverTimestamp(),
      horas_totales: 2.5,
      estado_operativo: 'Retirado',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(bSal.commit());
  });

  test('R06B-17: uBrigTesla ejecuta liberación standalone por Pendiente_revision (D1, 2 docs)', async () => {
    await sembrarPrestamoCandadoActivo();
    const f = db('uBrigTesla');
    const b = writeBatch(f);

    b.update(doc(f, 'equipos_turno/eqCandado1'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 0,
      actualizado_en: serverTimestamp(),
    });

    await assertSucceeds(b.commit());
  });

  test('R06B-18: Multi-activo (D3): 2 radios (2 -> 1 sigue bloqueado, 1 -> 0 permite salida)', async () => {
    await sembrarPrestamoCandadoActivo({
      prestamoId: 'prestCandado1',
      activoId: 'actRad001',
      activoCodigo: 'TES-RAD001',
      equipoTurnoId: 'eqCandado1',
      pendientes: 1,
    });
    await sembrarPrestamoCandadoActivo({
      prestamoId: 'prestCandado2',
      activoId: 'actRad002',
      activoCodigo: 'TES-RAD002',
      equipoTurnoId: 'eqCandado2',
      pendientes: 2,
    });

    const fTesla = db('uBrigTesla');
    const b1 = writeBatch(fTesla);
    b1.update(doc(fTesla, 'equipos_turno/eqCandado1'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b1.update(doc(fTesla, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b1.commit());

    // Aún con 1 pendiente -> salida bloqueada
    const fSoc = db('uBrigSocorros');
    const bSalFail = writeBatch(fSoc);
    bSalFail.delete(doc(fSoc, 'operativos/opActivo/presentes/uBrigSocorros'));
    bSalFail.update(doc(fSoc, 'asistencias_personal/asisSocAbierta'), {
      hora_salida: serverTimestamp(),
      horas_totales: 2.5,
      estado_operativo: 'Retirado',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(bSalFail.commit());

    // Segunda devolución baja 1 -> 0
    const b2 = writeBatch(fTesla);
    b2.update(doc(fTesla, 'equipos_turno/eqCandado2'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b2.update(doc(fTesla, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 0,
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b2.commit());

    // Ahora salida permitida
    const bSalOk = writeBatch(fSoc);
    bSalOk.delete(doc(fSoc, 'operativos/opActivo/presentes/uBrigSocorros'));
    bSalOk.update(doc(fSoc, 'asistencias_personal/asisSocAbierta'), {
      hora_salida: serverTimestamp(),
      horas_totales: 2.5,
      estado_operativo: 'Retirado',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(bSalOk.commit());
  });

  test('R06B-19: Intentar mutar asistencia_id o equipo_turno_id en tesla_prestamos falla', async () => {
    await sembrarPrestamoCandadoActivo();
    const f = db('uJefeTesla');
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestCandado1'), {
        asistencia_id: 'otraAsistencia',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'tesla_prestamos/prestCandado1'), {
        equipo_turno_id: 'otroEquipo',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06B-20: Intentar alterar origen_sistema, activo_tesla_id o prestamo_tesla_id en equipos_turno falla', async () => {
    await sembrarPrestamoCandadoActivo();
    const f = db('uJefeTesla');
    await assertFails(
      updateDoc(doc(f, 'equipos_turno/eqCandado1'), {
        origen_sistema: 'OTRO',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'equipos_turno/eqCandado1'), {
        activo_tesla_id: 'actRad002',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(f, 'equipos_turno/eqCandado1'), {
        prestamo_tesla_id: 'prestAlterado',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  // --- Operativo Finalizado — D4 (4) ---

  test('R06B-21: uBrigTesla intenta liberar equipos_turno TESLA en opFinalizado falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'equipos_turno/eqTeslaFin'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'asistencias_personal/asisSocFinalizado'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R06B-22: uJefeTesla libera equipos_turno TESLA y decrementa equipos_bupc_pendientes en opFinalizado (D4)', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'equipos_turno/eqTeslaFin'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'asistencias_personal/asisSocFinalizado'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R06B-23: uJefeTesla intenta incrementar equipos_bupc_pendientes en opFinalizado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'asistencias_personal/asisSocFinalizado'), {
        equipos_bupc_pendientes: 3,
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R06B-24: uJefeTesla intenta liberar un equipos_turno no-TESLA de uBrigSocorros en opFinalizado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'equipos_turno/eqNoTeslaFin'), {
        devuelto: true,
        estado_reporte: 'Devuelto',
        devuelto_en: serverTimestamp(),
        devuelto_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  // --- Ajustes de auditoría D3, coherencia cruzada y D4 Admin no-Tesla (3) ---

  test('R06B-25: Intentar transferir de responsable un préstamo activo con equipo_turno_id != null falla (D3)', async () => {
    await sembrarPrestamoCandadoActivo();
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_prestamos/prestCandado1'), {
      responsable_tipo: 'BUPC',
      responsable_uid: 'uBrigTesla',
      responsable_nombre: 'Brigadista Tesla',
      responsable_info: '',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'tesla_activos/actRad001'), {
      prestamo_vigente: {
        prestamo_id: 'prestCandado1',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigTesla',
        responsable_nombre: 'Brigadista Tesla',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R06B-26: Batch de alta con candado donde responsable_uid != usuario_uid o activo_id != activo_tesla_id falla', async () => {
    const f = db('uBrigTesla');

    // Caso A: responsable_uid difiere de equipos_turno.usuario_uid
    const bUser = writeBatch(f);
    bUser.set(
      doc(f, 'tesla_prestamos/prestBadUser'),
      prestamoTeslaBase('prestBadUser', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisSocAbierta',
        equipo_turno_id: 'eqBadUser',
        responsable_uid: 'uBrigTesla',
        responsable_nombre: 'Brigadista Tesla',
      }),
    );
    bUser.update(doc(f, 'tesla_activos/actRad001'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: {
        prestamo_id: 'prestBadUser',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigTesla',
        responsable_nombre: 'Brigadista Tesla',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bUser.set(
      doc(f, 'equipos_turno/eqBadUser'),
      equipoTurnoTeslaBase('eqBadUser', {
        prestamo_tesla_id: 'prestBadUser',
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    bUser.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertFails(bUser.commit());

    // Caso B: activo_id difiere de equipos_turno.activo_tesla_id
    const bAct = writeBatch(f);
    bAct.set(
      doc(f, 'tesla_prestamos/prestBadAct'),
      prestamoTeslaBase('prestBadAct', 'actRad001', {
        activo_codigo: 'TES-RAD001',
        contexto_uso: 'Operativo',
        evento_id: null,
        operativo_id: 'opActivo',
        asistencia_id: 'asisSocAbierta',
        equipo_turno_id: 'eqBadAct',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
      }),
    );
    bAct.update(doc(f, 'tesla_activos/actRad001'), {
      estado: 'Prestado',
      cantidad_disponible: 0,
      prestamo_vigente: {
        prestamo_id: 'prestBadAct',
        libro: 'OPERATIVO_CANDADO',
        responsable_tipo: 'BUPC',
        responsable_uid: 'uBrigSocorros',
        responsable_nombre: 'Integrante Prueba',
        operativo_id: 'opActivo',
        fecha_salida_local: '2026-12-08 08:30',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bAct.set(
      doc(f, 'equipos_turno/eqBadAct'),
      equipoTurnoTeslaBase('eqBadAct', {
        activo_tesla_id: 'actRad002',
        prestamo_tesla_id: 'prestBadAct',
        creado_en: serverTimestamp(),
        actualizado_en: serverTimestamp(),
      }),
    );
    bAct.update(doc(f, 'asistencias_personal/asisSocAbierta'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertFails(bAct.commit());
  });

  test('R06B-27: Admin no-Tesla libera equipos_turno TESLA y decrementa equipos_bupc_pendientes en opFinalizado (D4)', async () => {
    const f = db('uAdminCap');
    const b = writeBatch(f);
    b.update(doc(f, 'equipos_turno/eqTeslaFin'), {
      devuelto: true,
      estado_reporte: 'Devuelto',
      devuelto_en: serverTimestamp(),
      devuelto_por_uid: 'uAdminCap',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'asistencias_personal/asisSocFinalizado'), {
      equipos_bupc_pendientes: 1,
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });
});

// -----------------------------------------------------------------------------
// Suite RFC-07 v1.1 · Maquinaria y Vehículos (34 casos)
// -----------------------------------------------------------------------------

function unidadMaquinariaBase(unidadId, extra = {}) {
  return {
    id: unidadId,
    codigo_corto: 'VEH-01',
    nombre: 'Camioneta BUPC 01',
    tipo: 'Vehiculo',
    fuente_energia: 'Gasolina',
    placas_o_serie: 'COL-123-A',
    ayudantia_responsable: 'Tesla',
    activo_inventario_id: null,
    estado: 'Operativa',
    uso_activo: null,
    ultimo_uso_id: null,
    combustible_actual: 6,
    usa_aceite: true,
    aceite_actual: 'Alto',
    usa_horometro: true,
    horometro_actual: 120,
    umbral_mant_horas: 50,
    ultimo_mant_horas: 100,
    usa_odometro: true,
    km_actual: 15000,
    umbral_mant_km: 5000,
    ultimo_mant_km: 12000,
    umbral_encendido_dias: 7,
    ultimo_encendido_en: null,
    checklist_base: [
      { id: 'aceite', etiqueta: 'Nivel de aceite', critico: true },
      { id: 'llantas', etiqueta: 'Presión de llantas', critico: false },
    ],
    notas: '',
    extras: {},
    creado_por_uid: 'uJefeTesla',
    creado_en: serverTimestamp(),
    actualizado_por_uid: 'uJefeTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function usoActivoResumenMaq(usoId, extra = {}) {
  return {
    uso_id: usoId,
    responsable_uid: 'uBrigTesla',
    responsable_nombre: 'Brigadista Tesla',
    inicio_local: '2026-12-17 09:00',
    horometro_entrada: 120,
    km_entrada: 15000,
    ...extra,
  };
}

function usoMaquinariaBase(usoId, unidadId, extra = {}) {
  return {
    id: usoId,
    unidad_id: unidadId,
    unidad_nombre: 'Camioneta BUPC 01',
    operativo_id: null,
    operativo_nombre: null,
    lugar_uso: 'Base Central BUPC',
    funcion: 'Operativo',
    responsable_uid: 'uBrigTesla',
    responsable_nombre: 'Brigadista Tesla',
    estado: 'En_uso',
    proposito: 'Traslado de equipo de comunicaciones',
    inicio_local: '2026-12-17 09:00',
    inicio_en: serverTimestamp(),
    fin_local: null,
    fin_en: null,
    duracion_minutos: null,
    horometro_entrada: 120,
    horometro_salida: null,
    km_entrada: 15000,
    km_salida: null,
    combustible_entrada: 6,
    combustible_salida: null,
    carga_combustible_litros: null,
    aceite_entrada: 'Alto',
    aceite_salida: null,
    checklist_previo: [{ etiqueta: 'Nivel de aceite', estado: 'OK', nota: '' }],
    observaciones: '',
    falla_reportada: false,
    falla_critica: false,
    mantenimiento_generado_id: null,
    extras: {},
    creado_por_uid: 'uBrigTesla',
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

function mantMaquinariaBase(mantId, unidadId, extra = {}) {
  return {
    id: mantId,
    unidad_id: unidadId,
    unidad_nombre: 'Camioneta BUPC 01',
    uso_origen_id: null,
    tipo: 'Correctivo',
    critico: true,
    estado: 'Abierto',
    descripcion: 'Fuga en línea de combustible detectada en revisión',
    resolucion: '',
    horometro_registro: 120,
    km_registro: 15000,
    fotos_media_ids: [],
    reportado_por_uid: 'uBrigTesla',
    reportado_por_nombre: 'Brigadista Tesla',
    creado_en: serverTimestamp(),
    cerrado_por_uid: null,
    cerrado_en: null,
    extras: {},
    actualizado_por_uid: 'uBrigTesla',
    actualizado_en: serverTimestamp(),
    ...extra,
  };
}

const ULTIMO_ENCENDIDO_BASE = Timestamp.fromDate(new Date('2026-12-10T10:00:00Z'));

async function sembrarRfc07() {
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

    await setDoc(
      doc(f, 'usuarios/uOpRadioSocorros'),
      usuarioBase('uOpRadioSocorros', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Socorros',
        ayudantia_slot: 'Socorros',
        estatus: 'Activo',
        autorizado_radio: true,
        clave_radio: 'SOC-10',
      }),
    );

    await setDoc(
      doc(f, 'usuarios/uBrigTesla2'),
      usuarioBase('uBrigTesla2', {
        rol_sistema: 'Brigadista',
        etapa: 'Grupo Operativo',
        ayudantia: 'Tesla',
        ayudantia_slot: 'Tesla',
        estatus: 'Activo',
      }),
    );

    await setDoc(
      doc(f, 'maquinaria_unidades/maqOp1'),
      unidadMaquinariaBase('maqOp1', {
        ultimo_encendido_en: ULTIMO_ENCENDIDO_BASE,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'maquinaria_unidades/maqEnUso1'),
      unidadMaquinariaBase('maqEnUso1', {
        codigo_corto: 'PLT-02',
        nombre: 'Planta de Luz 02',
        tipo: 'Planta_luz',
        estado: 'En_uso',
        uso_activo: usoActivoResumenMaq('usoAct1'),
        ultimo_encendido_en: ULTIMO_ENCENDIDO_BASE,
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'maquinaria_usos/usoAct1'),
      usoMaquinariaBase('usoAct1', 'maqEnUso1', {
        unidad_nombre: 'Planta de Luz 02',
        inicio_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'maquinaria_unidades/maqFuera1'),
      unidadMaquinariaBase('maqFuera1', {
        codigo_corto: 'MB-03',
        nombre: 'Motobomba 03',
        tipo: 'Motobomba',
        estado: 'Fuera_de_servicio',
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'maquinaria_usos/usoFin1'),
      usoMaquinariaBase('usoFin1', 'maqOp1', {
        estado: 'Finalizado',
        inicio_en: ahora,
        fin_local: '2026-12-17 09:30',
        fin_en: ahora,
        duracion_minutos: 30,
        horometro_salida: 120.5,
        km_salida: 15012,
        combustible_salida: 5,
        aceite_salida: 'Alto',
        actualizado_en: ahora,
      }),
    );

    await setDoc(
      doc(f, 'maquinaria_mantenimientos/mantAb1'),
      mantMaquinariaBase('mantAb1', 'maqFuera1', {
        unidad_nombre: 'Motobomba 03',
        creado_en: ahora,
        actualizado_en: ahora,
      }),
    );
  });
}

describe('RFC-07 v1.1 · Maquinaria y Vehículos', () => {
  beforeEach(async () => {
    await sembrarRfc07();
  });

  // ── Unidades (9) ───────────────────────────────────────────────────────────

  test('R07-01: Jefe crea vehículo Operativa (Gasolina, usa_aceite: true, umbral_encendido_dias: 7)', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'maquinaria_unidades/maqVehNueva'),
        unidadMaquinariaBase('maqVehNueva', {
          fuente_energia: 'Gasolina',
          usa_aceite: true,
          umbral_encendido_dias: 7,
        }),
      ),
    );
  });

  test('R07-02: Brigadista intenta crear unidad falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'maquinaria_unidades/maqBrigFail'),
        unidadMaquinariaBase('maqBrigFail', {
          creado_por_uid: 'uBrigTesla',
          actualizado_por_uid: 'uBrigTesla',
        }),
      ),
    );
  });

  test('R07-03: uOpRadioSocorros (externo) falla al leer maquinaria_unidades', async () => {
    const f = db('uOpRadioSocorros');
    await assertFails(getDoc(doc(f, 'maquinaria_unidades/maqOp1')));
    await assertFails(getDocs(collection(f, 'maquinaria_unidades')));
  });

  test('R07-04: Jefe edita umbrales (umbral_mant_horas, umbral_encendido_dias, fuente_energia)', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'maquinaria_unidades/maqOp1'), {
        umbral_mant_horas: 100,
        umbral_encendido_dias: 14,
        fuente_energia: 'Diesel',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-05: Poner estado En_uso con uso_activo null falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'maquinaria_unidades/maqOp1'), {
        estado: 'En_uso',
        uso_activo: null,
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-06: Brigadista intenta poner unidad en Baja falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'maquinaria_unidades/maqOp1'), {
        estado: 'Baja',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-07: Brigadista intenta pasar de Fuera_de_servicio a Operativa falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'maquinaria_unidades/maqFuera1'), {
        estado: 'Operativa',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-08: Jefe rehabilita Fuera_de_servicio -> Operativa', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'maquinaria_unidades/maqFuera1'), {
        estado: 'Operativa',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-09: Admin intenta delete unidad falla', async () => {
    await assertFails(deleteDoc(doc(db('uAdminCap'), 'maquinaria_unidades/maqOp1')));
  });

  // ── Usos, arranque rápido y sin bloqueo de certificación (17) ──────────────

  test('R07-10: Brigadista inicia uso en unidad Operativa sin lista de operadores en tx de 2 docs', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(doc(f, 'maquinaria_usos/usoIni1'), usoMaquinariaBase('usoIni1', 'maqOp1'));
    b.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'En_uso',
      uso_activo: usoActivoResumenMaq('usoIni1'),
      combustible_actual: 6,
      aceite_actual: 'Alto',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-11: Segundo brigadista intenta iniciar uso sobre unidad ya En_uso falla', async () => {
    const f = db('uBrigTesla2');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_usos/usoChoque1'),
      usoMaquinariaBase('usoChoque1', 'maqEnUso1', {
        responsable_uid: 'uBrigTesla2',
        creado_por_uid: 'uBrigTesla2',
        actualizado_por_uid: 'uBrigTesla2',
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'En_uso',
      uso_activo: usoActivoResumenMaq('usoChoque1', { responsable_uid: 'uBrigTesla2' }),
      actualizado_por_uid: 'uBrigTesla2',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R07-12: Brigadista finaliza su uso con horometro_salida >= entrada, aceite_salida, duracion_minutos y ultimo_uso_id', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 11:00',
      fin_en: serverTimestamp(),
      duracion_minutos: 120,
      horometro_salida: 122,
      km_salida: 15025,
      combustible_salida: 5,
      aceite_salida: 'Medio',
      observaciones: 'Operación normal',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 122,
      km_actual: 15025,
      combustible_actual: 5,
      aceite_actual: 'Medio',
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-13: Finalizar con horometro_salida < horometro_entrada falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 10:00',
      fin_en: serverTimestamp(),
      duracion_minutos: 60,
      horometro_salida: 115,
      km_salida: 15010,
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 115,
      km_actual: 15010,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R07-14: Finalizar con km_salida < km_entrada falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 10:00',
      fin_en: serverTimestamp(),
      duracion_minutos: 60,
      horometro_salida: 121,
      km_salida: 14990,
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 121,
      km_actual: 14990,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R07-15: Otro brigadista intenta cerrar uso ajeno falla', async () => {
    const f = db('uBrigTesla2');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 10:00',
      fin_en: serverTimestamp(),
      duracion_minutos: 60,
      horometro_salida: 121,
      km_salida: 15010,
      actualizado_por_uid: 'uBrigTesla2',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 121,
      km_actual: 15010,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla2',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R07-16: Jefe cierra uso ajeno olvidado', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 12:00',
      fin_en: serverTimestamp(),
      duracion_minutos: 180,
      horometro_salida: 123,
      km_salida: 15030,
      observaciones: 'Cierre administrativo por Jefe Tesla',
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 123,
      km_actual: 15030,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-17: Finalizar con falla_critica: true pasando unidad a Fuera_de_servicio + creando mantenimiento en tx de 3 docs', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 10:15',
      fin_en: serverTimestamp(),
      duracion_minutos: 75,
      horometro_salida: 121,
      km_salida: 15005,
      falla_reportada: true,
      falla_critica: true,
      mantenimiento_generado_id: 'mantFalla1',
      observaciones: 'Sobrecalentamiento severo',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Fuera_de_servicio',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 121,
      km_actual: 15005,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'maquinaria_mantenimientos/mantFalla1'),
      mantMaquinariaBase('mantFalla1', 'maqEnUso1', {
        unidad_nombre: 'Planta de Luz 02',
        uso_origen_id: 'usoAct1',
        critico: true,
        descripcion: 'Sobrecalentamiento severo al cerrar turno',
      }),
    );
    await assertSucceeds(b.commit());
  });

  test('R07-18: Finalizar con falla_critica: true intentando dejar unidad Operativa falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_usos/usoAct1'), {
      estado: 'Finalizado',
      fin_local: '2026-12-17 10:15',
      fin_en: serverTimestamp(),
      duracion_minutos: 75,
      horometro_salida: 121,
      km_salida: 15005,
      falla_reportada: true,
      falla_critica: true,
      mantenimiento_generado_id: 'mantFallaBad',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoAct1',
      horometro_actual: 121,
      km_actual: 15005,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'maquinaria_mantenimientos/mantFallaBad'),
      mantMaquinariaBase('mantFallaBad', 'maqEnUso1', {
        unidad_nombre: 'Planta de Luz 02',
        uso_origen_id: 'usoAct1',
        critico: true,
      }),
    );
    await assertFails(b.commit());
  });

  test('R07-19: Editar uso ya Finalizado falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'maquinaria_usos/usoFin1'), {
        observaciones: 'Intento de edición posterior',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-20: delete uso falla', async () => {
    await assertFails(deleteDoc(doc(db('uAdminCap'), 'maquinaria_usos/usoFin1')));
  });

  test('R07-21 (N1): uBrigTesla registra arranque rápido en 1 paso actualizando ultimo_encendido_en y ultimo_uso_id en tx de 2 docs', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_usos/usoArranque1'),
      usoMaquinariaBase('usoArranque1', 'maqOp1', {
        funcion: 'Mantenimiento',
        lugar_uso: 'Patio Base BUPC',
        estado: 'Finalizado',
        proposito: 'Arranque preventivo semanal',
        fin_local: '2026-12-17 09:04',
        fin_en: serverTimestamp(),
        duracion_minutos: 4,
        horometro_entrada: 120,
        horometro_salida: 120.1,
        km_entrada: 15000,
        km_salida: 15000,
        combustible_entrada: 6,
        combustible_salida: 6,
        aceite_entrada: 'Alto',
        aceite_salida: 'Alto',
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'Operativa',
      ultimo_uso_id: 'usoArranque1',
      horometro_actual: 120.1,
      km_actual: 15000,
      combustible_actual: 6,
      aceite_actual: 'Alto',
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-22 (N2): uBrigTesla registra arranque fallido (duracion_minutos: 0) sin alterar ultimo_encendido_en y falla si intenta actualizarlo', async () => {
    const f = db('uBrigTesla');

    // Caso A: intenta actualizar ultimo_encendido_en con duracion_minutos: 0 -> falla
    const bFail = writeBatch(f);
    bFail.set(
      doc(f, 'maquinaria_usos/usoArrFailBad'),
      usoMaquinariaBase('usoArrFailBad', 'maqOp1', {
        funcion: 'Mantenimiento',
        estado: 'Finalizado',
        fin_local: '2026-12-17 09:00',
        fin_en: serverTimestamp(),
        duracion_minutos: 0,
        horometro_salida: 120,
        km_salida: 15000,
        combustible_salida: 6,
        aceite_salida: 'Alto',
        falla_reportada: true,
        falla_critica: true,
        mantenimiento_generado_id: 'mantArrFailBad',
      }),
    );
    bFail.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'Fuera_de_servicio',
      ultimo_uso_id: 'usoArrFailBad',
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bFail.set(
      doc(f, 'maquinaria_mantenimientos/mantArrFailBad'),
      mantMaquinariaBase('mantArrFailBad', 'maqOp1', {
        uso_origen_id: 'usoArrFailBad',
        descripcion: 'No encendió la unidad en prueba preventiva',
      }),
    );
    await assertFails(bFail.commit());

    // Caso B: conserva ultimo_encendido_en intacto -> pasa en tx de 3 docs
    const bOk = writeBatch(f);
    bOk.set(
      doc(f, 'maquinaria_usos/usoArrFailOk'),
      usoMaquinariaBase('usoArrFailOk', 'maqOp1', {
        funcion: 'Mantenimiento',
        estado: 'Finalizado',
        fin_local: '2026-12-17 09:00',
        fin_en: serverTimestamp(),
        duracion_minutos: 0,
        horometro_salida: 120,
        km_salida: 15000,
        combustible_salida: 6,
        aceite_salida: 'Alto',
        falla_reportada: true,
        falla_critica: true,
        mantenimiento_generado_id: 'mantArrFailOk',
      }),
    );
    bOk.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'Fuera_de_servicio',
      ultimo_uso_id: 'usoArrFailOk',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bOk.set(
      doc(f, 'maquinaria_mantenimientos/mantArrFailOk'),
      mantMaquinariaBase('mantArrFailOk', 'maqOp1', {
        uso_origen_id: 'usoArrFailOk',
        descripcion: 'No encendió la unidad en prueba preventiva',
      }),
    );
    await assertSucceeds(bOk.commit());
  });

  test('R07-23 (N3): Intentar crear arranque rápido en 1 paso sobre unidad En_uso falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_usos/usoArrEnUsoFail'),
      usoMaquinariaBase('usoArrEnUsoFail', 'maqEnUso1', {
        unidad_nombre: 'Planta de Luz 02',
        funcion: 'Mantenimiento',
        estado: 'Finalizado',
        fin_local: '2026-12-17 09:05',
        fin_en: serverTimestamp(),
        duracion_minutos: 5,
        horometro_salida: 120.1,
        km_salida: 15000,
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqEnUso1'), {
      estado: 'Operativa',
      uso_activo: null,
      ultimo_uso_id: 'usoArrEnUsoFail',
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  test('R07-24 (N4): Intentar crear arranque rápido en 1 paso con falla_critica: true dejando unidad Operativa falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_usos/usoArrCritOpFail'),
      usoMaquinariaBase('usoArrCritOpFail', 'maqOp1', {
        funcion: 'Mantenimiento',
        estado: 'Finalizado',
        fin_local: '2026-12-17 09:05',
        fin_en: serverTimestamp(),
        duracion_minutos: 5,
        horometro_salida: 120.1,
        km_salida: 15000,
        falla_reportada: true,
        falla_critica: true,
        mantenimiento_generado_id: 'mantArrCritOpFail',
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'Operativa',
      ultimo_uso_id: 'usoArrCritOpFail',
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    b.set(
      doc(f, 'maquinaria_mantenimientos/mantArrCritOpFail'),
      mantMaquinariaBase('mantArrCritOpFail', 'maqOp1', {
        uso_origen_id: 'usoArrCritOpFail',
      }),
    );
    await assertFails(b.commit());
  });

  test('R07-25 (N5): uJefeTesla registra arranque rápido/uso asignando a uBrigTesla como responsable_uid', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_usos/usoJefeTercero1'),
      usoMaquinariaBase('usoJefeTercero1', 'maqOp1', {
        funcion: 'Mantenimiento',
        estado: 'Finalizado',
        responsable_uid: 'uBrigTesla',
        responsable_nombre: 'Brigadista Tesla',
        fin_local: '2026-12-17 09:05',
        fin_en: serverTimestamp(),
        duracion_minutos: 5,
        horometro_salida: 120.1,
        km_salida: 15000,
        creado_por_uid: 'uJefeTesla',
        actualizado_por_uid: 'uJefeTesla',
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'Operativa',
      ultimo_uso_id: 'usoJefeTercero1',
      horometro_actual: 120.1,
      ultimo_encendido_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-26 (N6): uBrigTesla intenta crear uso asignando a otro responsable_uid (suplantación) falla', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_usos/usoSuplantacion1'),
      usoMaquinariaBase('usoSuplantacion1', 'maqOp1', {
        responsable_uid: 'uBrigTesla2',
        responsable_nombre: 'Otro Brigadista',
        creado_por_uid: 'uBrigTesla',
        actualizado_por_uid: 'uBrigTesla',
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'En_uso',
      uso_activo: usoActivoResumenMaq('usoSuplantacion1', {
        responsable_uid: 'uBrigTesla2',
        responsable_nombre: 'Otro Brigadista',
      }),
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(b.commit());
  });

  // ── Mantenimientos y media (8) ─────────────────────────────────────────────

  test('R07-27: Brigadista crea mantenimiento Correctivo + pasa unidad a Fuera_de_servicio', async () => {
    const f = db('uBrigTesla');
    const b = writeBatch(f);
    b.set(
      doc(f, 'maquinaria_mantenimientos/mantCorr1'),
      mantMaquinariaBase('mantCorr1', 'maqOp1', {
        tipo: 'Correctivo',
        critico: true,
      }),
    );
    b.update(doc(f, 'maquinaria_unidades/maqOp1'), {
      estado: 'Fuera_de_servicio',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-28: Brigadista intenta crear mantenimiento Preventivo falla', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'maquinaria_mantenimientos/mantPrevBrigFail'),
        mantMaquinariaBase('mantPrevBrigFail', 'maqOp1', {
          tipo: 'Preventivo',
          critico: false,
          descripcion: 'Cambio programado de aceite y filtro',
        }),
      ),
    );
  });

  test('R07-29: Brigadista intenta cerrar mantenimiento falla', async () => {
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'maquinaria_mantenimientos/mantAb1'), {
        estado: 'Cerrado',
        resolucion: 'Reparado por brigadista',
        cerrado_por_uid: 'uBrigTesla',
        cerrado_en: serverTimestamp(),
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-30: Jefe crea mantenimiento Preventivo', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'maquinaria_mantenimientos/mantPrevJefe1'),
        mantMaquinariaBase('mantPrevJefe1', 'maqOp1', {
          tipo: 'Preventivo',
          critico: false,
          descripcion: 'Servicio preventivo de 50 horas',
          reportado_por_uid: 'uJefeTesla',
          reportado_por_nombre: 'Jefe Tesla',
          actualizado_por_uid: 'uJefeTesla',
        }),
      ),
    );
  });

  test('R07-31: Jefe pasa mantenimiento a En_proceso', async () => {
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'maquinaria_mantenimientos/mantAb1'), {
        estado: 'En_proceso',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-32: Jefe cierra mantenimiento con resolucion y rehabilita unidad', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'maquinaria_mantenimientos/mantAb1'), {
      estado: 'Cerrado',
      resolucion: 'Se reemplazó la manguera y se validó presión sin fugas',
      cerrado_por_uid: 'uJefeTesla',
      cerrado_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    b.update(doc(f, 'maquinaria_unidades/maqFuera1'), {
      estado: 'Operativa',
      ultimo_mant_horas: 120,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R07-33: Jefe intenta cerrar mantenimiento sin resolucion falla', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'maquinaria_mantenimientos/mantAb1'), {
        estado: 'Cerrado',
        resolucion: '',
        cerrado_por_uid: 'uJefeTesla',
        cerrado_en: serverTimestamp(),
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R07-34: Brigadista sube evidencia WebP a tesla_media con entidad_tipo maquinaria', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_media/medMaq1'),
        mediaTeslaBase('medMaq1', {
          entidad_tipo: 'maquinaria',
          entidad_id: 'mantAb1',
        }),
      ),
    );
  });
});

// =====================================================================
// RFC-08: Personal TESLA (tesla_perfiles_personal/{uid})
// =====================================================================
describe('RFC-08: Personal TESLA (tesla_perfiles_personal)', () => {
  function perfilPersonalTeslaBase(uid, actorUid = 'uJefeTesla', extra = {}) {
    return {
      uid,
      nivel_expertise: 'Intermedio',
      horas_radiocomunicador: 12.5,
      horas_operativas_tesla: 24,
      certificaciones: ['CECOM-B1'],
      especialidades: ['Radiocomunicación'],
      ultimo_recalculo_en: null,
      notas_jefatura: 'Desempeño constante en guardias.',
      extras: {},
      creado_en: serverTimestamp(),
      actualizado_por_uid: actorUid,
      actualizado_en: serverTimestamp(),
      ...extra,
    };
  }

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      const ahora = Timestamp.fromDate(new Date('2026-03-01T12:00:00Z'));

      await setDoc(
        doc(f, 'usuarios/uOpRadioNoTesla'),
        usuarioBase('uOpRadioNoTesla', {
          rol_sistema: 'Brigadista',
          etapa: 'Grupo Operativo',
          ayudantia: 'Socorros',
          ayudantia_slot: 'Socorros',
          autorizado_radio: true,
          clave_radio: 'R-SOC-01',
        }),
      );

      for (const n of [2, 3, 4, 5, 6]) {
        await setDoc(
          doc(f, `usuarios/uBrigTesla${n}`),
          usuarioBase(`uBrigTesla${n}`, {
            rol_sistema: 'Brigadista',
            etapa: 'Grupo Operativo',
            ayudantia: 'Tesla',
            ayudantia_slot: 'Tesla',
          }),
        );
      }

      await setDoc(
        doc(f, 'tesla_perfiles_personal/uBrigTesla'),
        perfilPersonalTeslaBase('uBrigTesla', 'uJefeTesla', {
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
      await setDoc(
        doc(f, 'tesla_perfiles_personal/uJefeTesla'),
        perfilPersonalTeslaBase('uJefeTesla', 'uAdminCap', {
          nivel_expertise: 'Instructor',
          creado_en: ahora,
          actualizado_en: ahora,
        }),
      );
    });
  });

  test('R08-01: JefeTesla lee (get y list) perfiles de tesla_perfiles_personal', async () => {
    await assertSucceeds(getDoc(doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertSucceeds(getDocs(collection(db('uJefeTesla'), 'tesla_perfiles_personal')));
  });

  test('R08-02: JefeTesla crea y actualiza perfil de integrante TESLA activo', async () => {
    await assertSucceeds(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTeslaLegacy'),
        perfilPersonalTeslaBase('uBrigTeslaLegacy', 'uJefeTesla'),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla'), {
        nivel_expertise: 'Avanzado',
        horas_operativas_tesla: 40,
        ultimo_recalculo_en: serverTimestamp(),
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R08-03: Admin lee (get y list), crea y actualiza perfiles en tesla_perfiles_personal', async () => {
    await assertSucceeds(getDoc(doc(db('uAdminCap'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertSucceeds(getDocs(collection(db('uAdminCap'), 'tesla_perfiles_personal')));
    await assertSucceeds(
      setDoc(
        doc(db('uAdminCap'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uAdminCap', { nivel_expertise: 'Basico' }),
      ),
    );
    await assertSucceeds(
      updateDoc(doc(db('uAdminCap'), 'tesla_perfiles_personal/uBrigTesla'), {
        notas_jefatura: 'Validado por administración.',
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R08-04: Brigadista TESLA lee (get) su propio perfil', async () => {
    await assertSucceeds(getDoc(doc(db('uBrigTesla'), 'tesla_perfiles_personal/uBrigTesla')));
  });

  test('R08-05: Brigadista TESLA falla en list de tesla_perfiles_personal', async () => {
    await assertFails(getDocs(collection(db('uBrigTesla'), 'tesla_perfiles_personal')));
  });

  test('R08-06: Brigadista TESLA falla en get de perfil ajeno', async () => {
    await assertFails(getDoc(doc(db('uBrigTesla'), 'tesla_perfiles_personal/uJefeTesla')));
  });

  test('R08-07: Brigadista TESLA falla en create y update sobre tesla_perfiles_personal', async () => {
    await assertFails(
      setDoc(
        doc(db('uBrigTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uBrigTesla'),
      ),
    );
    await assertFails(
      updateDoc(doc(db('uBrigTesla'), 'tesla_perfiles_personal/uBrigTesla'), {
        notas_jefatura: 'Autoedición no permitida',
        actualizado_por_uid: 'uBrigTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R08-08: OperadorRadio no-TESLA falla en get, list, create y update', async () => {
    await assertFails(getDoc(doc(db('uOpRadioNoTesla'), 'tesla_perfiles_personal/uOpRadioNoTesla')));
    await assertFails(getDoc(doc(db('uOpRadioNoTesla'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertFails(getDocs(collection(db('uOpRadioNoTesla'), 'tesla_perfiles_personal')));
    await assertFails(
      setDoc(
        doc(db('uOpRadioNoTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uOpRadioNoTesla'),
      ),
    );
    await assertFails(
      updateDoc(doc(db('uOpRadioNoTesla'), 'tesla_perfiles_personal/uBrigTesla'), {
        horas_radiocomunicador: 99,
        actualizado_por_uid: 'uOpRadioNoTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R08-09: Socorros (Brigadista y Jefe) falla en get, list, create y update', async () => {
    await assertFails(getDoc(doc(db('uBrigSocorros'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertFails(getDocs(collection(db('uBrigSocorros'), 'tesla_perfiles_personal')));
    await assertFails(getDoc(doc(db('uJefeSocorros'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertFails(getDocs(collection(db('uJefeSocorros'), 'tesla_perfiles_personal')));
    await assertFails(
      setDoc(
        doc(db('uJefeSocorros'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeSocorros'),
      ),
    );
    await assertFails(
      updateDoc(doc(db('uJefeSocorros'), 'tesla_perfiles_personal/uBrigTesla'), {
        notas_jefatura: 'Intento desde Socorros',
        actualizado_por_uid: 'uJefeSocorros',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R08-10: JefeTesla falla al crear perfil de integrante de Socorros', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigSocorros'),
        perfilPersonalTeslaBase('uBrigSocorros', 'uJefeTesla'),
      ),
    );
  });

  test('R08-11: JefeTesla y Admin fallan al crear perfil para UID inexistente en usuarios', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uNoExiste999'),
        perfilPersonalTeslaBase('uNoExiste999', 'uJefeTesla'),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uAdminCap'), 'tesla_perfiles_personal/uNoExiste999'),
        perfilPersonalTeslaBase('uNoExiste999', 'uAdminCap'),
      ),
    );
  });

  test('R08-12: Rechaza horas_radiocomunicador o horas_operativas_tesla negativas', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', { horas_radiocomunicador: -1 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', { horas_operativas_tesla: -0.5 }),
      ),
    );
  });

  test('R08-13: Rechaza extras con mas de 20 claves', async () => {
    const extras21 = {};
    for (let i = 1; i <= 21; i += 1) {
      extras21[`k${i}`] = i;
    }
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', { extras: extras21 }),
      ),
    );
  });

  test('R08-14: Rechaza nivel_expertise invalido, listas sobre limite o notas_jefatura > 400', async () => {
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', { nivel_expertise: 'Experto' }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', {
          certificaciones: Array.from({ length: 21 }, (_, i) => `C-${i}`),
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', {
          especialidades: Array.from({ length: 11 }, (_, i) => `E-${i}`),
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla', {
          notas_jefatura: 'A'.repeat(401),
        }),
      ),
    );
  });

  test('R08-15: Rechaza mutacion de creado_en/uid en update o campos extra fuera de 12', async () => {
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla'), {
        creado_en: serverTimestamp(),
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(
        doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla2'),
        {
          ...perfilPersonalTeslaBase('uBrigTesla2', 'uJefeTesla'),
          campo_no_permitido: true,
        },
      ),
    );
  });

  test('R08-16: delete esta prohibido para todos los roles (JefeTesla, Admin, Brigadista)', async () => {
    await assertFails(deleteDoc(doc(db('uJefeTesla'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertFails(deleteDoc(doc(db('uAdminCap'), 'tesla_perfiles_personal/uBrigTesla')));
    await assertFails(deleteDoc(doc(db('uBrigTesla'), 'tesla_perfiles_personal/uBrigTesla')));
  });

  test('R08-17: ADR-02 batch write de 6 perfiles TESLA por JefeTesla cumple <= 20 accesos', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'tesla_perfiles_personal/uBrigTesla'), {
      horas_radiocomunicador: 18,
      horas_operativas_tesla: 32,
      ultimo_recalculo_en: serverTimestamp(),
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    for (const n of [2, 3, 4, 5, 6]) {
      const uid = `uBrigTesla${n}`;
      b.set(
        doc(f, `tesla_perfiles_personal/${uid}`),
        perfilPersonalTeslaBase(uid, 'uJefeTesla', {
          horas_radiocomunicador: n * 2,
          horas_operativas_tesla: n * 5,
          ultimo_recalculo_en: serverTimestamp(),
        }),
      );
    }
    await assertSucceeds(b.commit());
  });

  test('R08-18: JefeTesla ejecuta writeBatch atomico activando autorizado_radio en usuarios y tesla_operadores_radio', async () => {
    const f = db('uJefeTesla');
    const b = writeBatch(f);
    b.update(doc(f, 'usuarios/uBrigTesla'), {
      autorizado_radio: true,
      clave_radio: 'TESLA-09',
      actualizado_en: serverTimestamp(),
    });
    b.set(doc(f, 'tesla_operadores_radio/uBrigTesla'), {
      uid: 'uBrigTesla',
      nombre_completo: 'Integrante Prueba',
      clave_radio: 'TESLA-09',
      activo: true,
      actualizado_por_uid: 'uJefeTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertSucceeds(b.commit());
  });

  test('R08-19: JefeTesla falla al crear, modificar o desactivar su propio tesla_operadores_radio', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      const ahora = Timestamp.fromDate(new Date('2026-03-01T12:00:00Z'));
      await setDoc(doc(f, 'tesla_operadores_radio/uJefeTesla'), {
        uid: 'uJefeTesla',
        nombre_completo: 'Jefe Tesla',
        clave_radio: 'TESLA-01',
        activo: true,
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: ahora,
      });
    });

    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_operadores_radio/uJefeTesla'), {
        clave_radio: 'TESLA-99',
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(db('uJefeTesla'), 'tesla_operadores_radio/uJefeTesla'), {
        activo: false,
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });

  test('R08-20: JefeTesla desactiva (activo: false) proyeccion tesla_operadores_radio de usuario Inactivo', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore();
      const ahora = Timestamp.fromDate(new Date('2026-03-01T12:00:00Z'));
      await setDoc(doc(f, 'tesla_operadores_radio/uBrigTeslaInactivo'), {
        uid: 'uBrigTeslaInactivo',
        nombre_completo: 'Integrante Inactivo',
        clave_radio: 'TESLA-07',
        activo: true,
        actualizado_por_uid: 'uAdminCap',
        actualizado_en: ahora,
      });
    });

    await assertSucceeds(
      updateDoc(doc(db('uJefeTesla'), 'tesla_operadores_radio/uBrigTeslaInactivo'), {
        activo: false,
        actualizado_por_uid: 'uJefeTesla',
        actualizado_en: serverTimestamp(),
      }),
    );
  });
});
