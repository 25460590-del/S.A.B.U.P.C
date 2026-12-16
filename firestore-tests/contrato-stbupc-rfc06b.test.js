// Prueba de contrato REAL S.T.B.U.P.C. <-> S.A.B.U.P.C./firestore.rules (RFC-06B)
// Ejecuta los constructores y servicios REALES de S.T.B.U.P.C. (candadoSalidaFirestore.ts
// y prestamosService.ts) contra las reglas REALES en el emulador local de Cloud Firestore.
import { registerHooks } from 'node:module';
import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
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
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STBUPC_ROOT = path.resolve(__dirname, '..', '..', 'S.T.B.U.P.C');
const STBUPC_ROOT_URL = pathToFileURL(STBUPC_ROOT).href;
const LOCAL_FIRESTORE_URL = import.meta.resolve('firebase/firestore');

const VIRTUAL_FIREBASE_URL = 'virtual:stbupc-emulator-firebase';

let contextoDbActivo = null;

globalThis.__STBUPC_EMULATOR_DB__ = () => {
  if (!contextoDbActivo) {
    throw new Error('No hay contexto Firestore autenticado activo en el emulador.');
  }
  return contextoDbActivo;
};

// Enlaza los imports de `firebase/firestore` dentro de S.T.B.U.P.C. al SDK de firestore-tests
// (misma instancia de FieldValue/writeBatch que @firebase/rules-unit-testing) e inyecta
// `obtenerDb()` hacia el contexto autenticado del emulador, sin modificar código de producción.
registerHooks({
  resolve(specifier, context, nextResolve) {
    const vieneDeStbupc =
      typeof context.parentURL === 'string' &&
      context.parentURL.toLowerCase().startsWith(STBUPC_ROOT_URL.toLowerCase());

    if (vieneDeStbupc && specifier === 'firebase/firestore') {
      return { url: LOCAL_FIRESTORE_URL, shortCircuit: true };
    }

    if (
      vieneDeStbupc &&
      (specifier.endsWith('/platform/firebase.ts') ||
        specifier.endsWith('/platform/firebase') ||
        specifier === './firebase.ts')
    ) {
      return { url: VIRTUAL_FIREBASE_URL, shortCircuit: true };
    }

    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === VIRTUAL_FIREBASE_URL) {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export function obtenerDb() {
            return globalThis.__STBUPC_EMULATOR_DB__();
          }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

// Importación dinámica de los módulos REALES de S.T.B.U.P.C. (Node 26 ejecuta TS nativo)
const candadoModule = await import(
  pathToFileURL(path.join(STBUPC_ROOT, 'src', 'adapters', 'n0', 'candadoSalidaFirestore.ts')).href
);
const prestamosModule = await import(
  pathToFileURL(path.join(STBUPC_ROOT, 'src', 'modules', 'inventario', 'services', 'prestamosService.ts')).href
);

const {
  candadoSalidaFirestore,
  construirPayloadAltaEquipoTurno,
  construirParcheLiberacionEquipoTurno,
  construirParcheAsistenciaPendientes,
} = candadoModule;

const {
  prestarActivo,
  registrarRegresoActivo,
  registrarDevolucionParcial,
  transferirActivoEnCampo,
  liberarCandadoPrestamoRapido,
} = prestamosModule;

let env;

const correo = (uid) => `${uid}@ucol.mx`;
const db = (uid) => env.authenticatedContext(uid, { email: correo(uid) }).firestore();

async function comoActor(uid, fn) {
  const prev = contextoDbActivo;
  contextoDbActivo = db(uid);
  try {
    return await fn(contextoDbActivo);
  } finally {
    contextoDbActivo = prev;
  }
}

async function leerConAdmin(ruta) {
  let snap;
  await env.withSecurityRulesDisabled(async (ctx) => {
    snap = await getDoc(doc(ctx.firestore(), ruta));
  });
  return snap;
}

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

function operativoBase(id, extra = {}) {
  return {
    id,
    nombre: `Operativo ${id}`,
    categoria: 'Guardias Ordinarias',
    sede: 'Campus Central',
    fecha_inicio: '2026-12-01',
    fecha_fin: '2026-12-01',
    descripcion: 'Operativo contrato RFC-06B',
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

function asistenciaBase(id, extra = {}) {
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

function activoTeslaBase(activoId, extra = {}) {
  const ahora = Timestamp.now();
  return {
    id: activoId,
    codigo: `TES-${activoId.slice(-6).toUpperCase()}`,
    nombre: 'Radio Portátil VHF',
    es_caja: false,
    tipo_control: 'equipo',
    cantidad_total: 1,
    cantidad_disponible: 1,
    modo_consumo: null,
    nivel_consumible: null,
    stock_minimo: null,
    en_estacion_radios: true,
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
    creado_en: ahora,
    actualizado_por_uid: 'uJefeTesla',
    actualizado_en: ahora,
    ...extra,
  };
}

const ACTOR_BRIG_TESLA = {
  uid: 'uBrigTesla',
  nombre: 'Brigadista Tesla',
  esJefeOAdmin: false,
};

const ACTOR_JEFE_TESLA = {
  uid: 'uJefeTesla',
  nombre: 'Jefe Tesla',
  esJefeOAdmin: true,
};

async function intentarCierreSalidaBrigadista(uid = 'uBrigSocorros', asistenciaId = 'asisSocAbierta') {
  const f = db(uid);
  const b = writeBatch(f);
  b.delete(doc(f, `operativos/opActivo/presentes/${uid}`));
  b.update(doc(f, `asistencias_personal/${asistenciaId}`), {
    hora_salida: serverTimestamp(),
    horas_totales: 2.5,
    estado_operativo: 'Retirado',
    actualizado_en: serverTimestamp(),
  });
  return b.commit();
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-sabupc-contrato-rfc06b',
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
  const ahora = Timestamp.now();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();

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

    await setDoc(doc(f, 'operativos/opActivo'), operativoBase('opActivo'));
    await setDoc(doc(f, 'operativos/opActivo/presentes/uBrigSocorros'), {
      uid: 'uBrigSocorros',
      asistencia_id: 'asisSocAbierta',
      ayudantia_slot: 'Socorros',
      creado_en: ahora,
    });
    await setDoc(doc(f, 'asistencias_personal/asisSocAbierta'), asistenciaBase('asisSocAbierta'));

    await setDoc(
      doc(f, 'tesla_activos/actRad001'),
      activoTeslaBase('actRad001', {
        codigo: 'TES-RAD-001',
        nombre: 'Radio Portátil VHF 01',
      }),
    );
    await setDoc(
      doc(f, 'tesla_activos/actLote01'),
      activoTeslaBase('actLote01', {
        codigo: 'TES-ACC-001',
        nombre: 'Batería Li-Ion Motorola',
        tipo_control: 'lote',
        categoria: 'Bateria',
        en_estacion_radios: false,
        cantidad_total: 10,
        cantidad_disponible: 10,
      }),
    );
  });
});

describe('Contrato REAL S.T.B.U.P.C. <-> S.A.B.U.P.C./firestore.rules (RFC-06B)', () => {
  test('Constructores reales de candadoSalidaFirestore están cargados desde S.T.B.U.P.C.', () => {
    assert.equal(typeof construirPayloadAltaEquipoTurno, 'function');
    assert.equal(typeof construirParcheLiberacionEquipoTurno, 'function');
    assert.equal(typeof construirParcheAsistenciaPendientes, 'function');
  });

  test('Flujo A (Unidad): presentes -> batch 5 docs -> bloqueo transferencia D3 y cierre salida -> devolución 5 docs -> cierre salida OK', async () => {
    // 1) Lectura puntual presentes/{uid} + salida real en batch de 5 docs mediante prestarActivo
    const resSalida = await comoActor('uBrigTesla', () =>
      prestarActivo(
        'actRad001',
        {
          contexto_uso: 'Operativo',
          tipo_prestamo: 'radio',
          cantidad_prestada: 1,
          operativo_id: 'opActivo',
          evento_id: null,
          responsable_tipo: 'BUPC',
          responsable_uid: 'uBrigSocorros',
          responsable_nombre: 'Integrante Prueba',
          motivo: 'Flujo A contrato real',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resSalida.candadoActivo, true);
    assert.equal(resSalida.estadoCandado, 'activo');
    assert.equal(resSalida.asistenciaId, 'asisSocAbierta');
    assert.ok(resSalida.equipoTurnoId);
    assert.equal(resSalida.prestamoVigente.libro, 'OPERATIVO_CANDADO');

    const asisDespuesSalida = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisDespuesSalida.data().equipos_bupc_pendientes, 1);

    const eqDespuesSalida = await leerConAdmin(`equipos_turno/${resSalida.equipoTurnoId}`);
    assert.equal(eqDespuesSalida.exists(), true);
    assert.equal(eqDespuesSalida.data().origen_sistema, 'TESLA');
    assert.equal(eqDespuesSalida.data().prestamo_tesla_id, resSalida.prestamoId);
    assert.equal(eqDespuesSalida.data().activo_tesla_id, 'actRad001');

    // 2) Transferencia directa bloqueada por servicio (D3) Y rechazada por firestore.rules (D3)
    await assert.rejects(
      () =>
        comoActor('uBrigTesla', () =>
          transferirActivoEnCampo(
            resSalida.prestamoId,
            {
              responsable_tipo: 'BUPC',
              responsable_uid: 'uBrigTesla',
              responsable_nombre: 'Brigadista Tesla',
            },
            ACTOR_BRIG_TESLA,
          ),
        ),
      /candado de salida/i,
    );

    const fTesla = db('uBrigTesla');
    const bTransfRaw = writeBatch(fTesla);
    bTransfRaw.update(doc(fTesla, `tesla_prestamos/${resSalida.prestamoId}`), {
      responsable_tipo: 'BUPC',
      responsable_uid: 'uBrigTesla',
      responsable_nombre: 'Brigadista Tesla',
      responsable_info: '',
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    bTransfRaw.update(doc(fTesla, 'tesla_activos/actRad001'), {
      prestamo_vigente: {
        ...resSalida.prestamoVigente,
        responsable_uid: 'uBrigTesla',
        responsable_nombre: 'Brigadista Tesla',
      },
      actualizado_por_uid: 'uBrigTesla',
      actualizado_en: serverTimestamp(),
    });
    await assertFails(bTransfRaw.commit());

    // 3) Intento de cierre de salida del brigadista rechazado por candado activo
    await assertFails(intentarCierreSalidaBrigadista());

    // 4) Devolución real en batch de 5 docs mediante registrarRegresoActivo
    const resRegreso = await comoActor('uBrigTesla', () =>
      registrarRegresoActivo(
        resSalida.prestamoId,
        {
          checklist: [],
          observaciones: 'Radio completo y funcional',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resRegreso.estadoPrestamo, 'Devuelto');
    assert.equal(resRegreso.estadoActivo, 'Disponible');
    assert.equal(resRegreso.candadoActivo, false);
    assert.equal(resRegreso.estadoCandado, 'liberado');

    const asisDespuesRegreso = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisDespuesRegreso.data().equipos_bupc_pendientes, 0);

    const eqDespuesRegreso = await leerConAdmin(`equipos_turno/${resSalida.equipoTurnoId}`);
    assert.equal(eqDespuesRegreso.data().devuelto, true);
    assert.equal(eqDespuesRegreso.data().estado_reporte, 'Devuelto');

    // 5) Cierre de salida del brigadista ahora exitoso
    await assertSucceeds(intentarCierreSalidaBrigadista());
  });

  test('Flujo B (D1 Regreso rápido + idempotencia): salida -> liberarCandadoStandalone (2 docs) -> cierre posterior en TESLA sin doble decremento', async () => {
    const resSalida = await comoActor('uBrigTesla', () =>
      prestarActivo(
        'actRad001',
        {
          contexto_uso: 'Operativo',
          tipo_prestamo: 'radio',
          cantidad_prestada: 1,
          operativo_id: 'opActivo',
          evento_id: null,
          responsable_tipo: 'BUPC',
          responsable_uid: 'uBrigSocorros',
          responsable_nombre: 'Integrante Prueba',
          motivo: 'Flujo B D1',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resSalida.candadoActivo, true);

    // Liberación standalone real (2 docs: equipos_turno + asistencias_personal -1)
    const resRapido = await comoActor('uBrigTesla', () =>
      liberarCandadoPrestamoRapido(resSalida.prestamoId, ACTOR_BRIG_TESLA, {
        candadoSalida: candadoSalidaFirestore,
      }),
    );
    assert.equal(resRapido.resultado, 'liberado');

    const asisTrasD1 = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisTrasD1.data().equipos_bupc_pendientes, 0);

    // Segunda liberación standalone es idempotente
    const resIdem = await comoActor('uBrigTesla', () =>
      candadoSalidaFirestore.liberarCandadoStandalone({
        equipoTurnoId: resSalida.equipoTurnoId,
        actorUid: 'uBrigTesla',
      }),
    );
    assert.equal(resIdem, 'ya_liberado');

    // Cierre posterior en TESLA no vuelve a decrementar equipos_bupc_pendientes
    const resRegreso = await comoActor('uBrigTesla', () =>
      registrarRegresoActivo(
        resSalida.prestamoId,
        {
          checklist: [],
          observaciones: 'Revisión posterior a Pendiente_revision',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resRegreso.estadoPrestamo, 'Devuelto');
    assert.equal(resRegreso.estadoActivo, 'Disponible');
    assert.equal(resRegreso.estadoCandado, 'ya_liberado');

    const asisFinal = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisFinal.data().equipos_bupc_pendientes, 0);
  });

  test('Flujo C (Lote D3): salida lote cantidad 3 -> devolución parcial mantiene candado -> devolución último saldo libera candado', async () => {
    const resSalida = await comoActor('uBrigTesla', () =>
      prestarActivo(
        'actLote01',
        {
          contexto_uso: 'Operativo',
          tipo_prestamo: 'mostrador',
          cantidad_prestada: 3,
          operativo_id: 'opActivo',
          evento_id: null,
          responsable_tipo: 'BUPC',
          responsable_uid: 'uBrigSocorros',
          responsable_nombre: 'Integrante Prueba',
          motivo: 'Flujo C lote 3 unidades',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resSalida.candadoActivo, true);

    const loteTrasSalida = await leerConAdmin('tesla_activos/actLote01');
    assert.equal(loteTrasSalida.data().cantidad_disponible, 7);
    const asisTrasSalida = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisTrasSalida.data().equipos_bupc_pendientes, 1);

    // Devolución parcial (2 de 3) -> saldo 1 -> candado sigue activo
    const resParcial = await comoActor('uBrigTesla', () =>
      registrarDevolucionParcial(
        resSalida.prestamoId,
        { devueltas: 2, danadas: 0, observaciones: 'Devuelve 2 baterías' },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resParcial.cierraPrestamo, false);
    assert.equal(resParcial.saldoRestante, 1);
    assert.equal(resParcial.candadoActivo, true);
    assert.equal(resParcial.estadoCandado, 'activo');

    const asisTrasParcial = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisTrasParcial.data().equipos_bupc_pendientes, 1);

    // Salida sigue bloqueada mientras quede saldo pendiente
    await assertFails(intentarCierreSalidaBrigadista());

    // Devolución del último saldo (1 de 1) -> cierra préstamo y libera candado
    const resFinal = await comoActor('uBrigTesla', () =>
      registrarDevolucionParcial(
        resSalida.prestamoId,
        { devueltas: 1, danadas: 0, observaciones: 'Devuelve última batería' },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resFinal.cierraPrestamo, true);
    assert.equal(resFinal.saldoRestante, 0);
    assert.equal(resFinal.estadoPrestamo, 'Devuelto');
    assert.equal(resFinal.candadoActivo, false);
    assert.equal(resFinal.estadoCandado, 'liberado');

    const loteFinal = await leerConAdmin('tesla_activos/actLote01');
    assert.equal(loteFinal.data().cantidad_disponible, 10);
    const asisFinal = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisFinal.data().equipos_bupc_pendientes, 0);

    // Ahora sí permite cerrar salida del brigadista
    await assertSucceeds(intentarCierreSalidaBrigadista());
  });

  test('Flujo D (D4 Respaldo ADR-02): opFinalizado -> brigadista no-Jefe cae a respaldo 3 docs sin fallar -> JefeTesla libera candado restante', async () => {
    const resSalida = await comoActor('uBrigTesla', () =>
      prestarActivo(
        'actRad001',
        {
          contexto_uso: 'Operativo',
          tipo_prestamo: 'radio',
          cantidad_prestada: 1,
          operativo_id: 'opActivo',
          evento_id: null,
          responsable_tipo: 'BUPC',
          responsable_uid: 'uBrigSocorros',
          responsable_nombre: 'Integrante Prueba',
          motivo: 'Flujo D operativo finalizado',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resSalida.candadoActivo, true);

    // Operativo pasa a Finalizado
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'operativos/opActivo'), {
        estatus: 'Finalizado',
        actualizado_en: Timestamp.now(),
      });
    });

    // Verificación directa: el batch de 5 docs (con equipos_turno + asistencia) para uBrigTesla recibe permission-denied,
    // pero registrarRegresoActivo aplica respaldo individual de 3 docs y cierra TESLA sin lanzar error.
    const resRegreso = await comoActor('uBrigTesla', () =>
      registrarRegresoActivo(
        resSalida.prestamoId,
        {
          checklist: [],
          observaciones: 'Recepción posterior al cierre del operativo',
        },
        ACTOR_BRIG_TESLA,
        { candadoSalida: candadoSalidaFirestore },
      ),
    );

    assert.equal(resRegreso.estadoPrestamo, 'Devuelto');
    assert.equal(resRegreso.estadoActivo, 'Disponible');
    assert.equal(resRegreso.estadoCandado, 'pendiente_jefatura');
    assert.equal(resRegreso.candadoActivo, true);
    assert.ok(resRegreso.advertenciaCandado);

    const prestamoCerrado = await leerConAdmin(`tesla_prestamos/${resSalida.prestamoId}`);
    assert.equal(prestamoCerrado.data().estado, 'Devuelto');
    const activoDisponible = await leerConAdmin('tesla_activos/actRad001');
    assert.equal(activoDisponible.data().estado, 'Disponible');
    const eqPendiente = await leerConAdmin(`equipos_turno/${resSalida.equipoTurnoId}`);
    assert.equal(eqPendiente.data().devuelto, false);
    const asisPendiente = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisPendiente.data().equipos_bupc_pendientes, 1);

    // JefeTesla libera el equipos_turno restante y decrementa equipos_bupc_pendientes en opFinalizado
    const resJefe = await comoActor('uJefeTesla', () =>
      liberarCandadoPrestamoRapido(resSalida.prestamoId, ACTOR_JEFE_TESLA, {
        candadoSalida: candadoSalidaFirestore,
      }),
    );

    assert.equal(resJefe.resultado, 'liberado');

    const eqLiberado = await leerConAdmin(`equipos_turno/${resSalida.equipoTurnoId}`);
    assert.equal(eqLiberado.data().devuelto, true);
    assert.equal(eqLiberado.data().devuelto_por_uid, 'uJefeTesla');
    const asisLiberada = await leerConAdmin('asistencias_personal/asisSocAbierta');
    assert.equal(asisLiberada.data().equipos_bupc_pendientes, 0);
  });
});
