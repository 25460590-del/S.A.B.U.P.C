import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  esEquipoOrigenTesla,
  esJefeTeslaDePerfil,
  esTeslaActivoDePerfil,
  fusionarEquiposPorId,
  MENSAJE_LIBERACION_EXCLUSIVA_TESLA,
  puedeDevolverEquipoEnSabupc,
  puedeLevantarActaEquipo,
  puedeReportarFallaEquipo,
} from '../src/lib/permisosEquipoTesla.ts'
import type { EquipoTurno, Usuario } from '../src/types/index.ts'

function crearUsuario(overrides: Partial<Usuario> = {}): Usuario {
  return {
    uid: 'u-base',
    correo: 'base@ucol.mx',
    nombres: 'Integrante',
    apellido_paterno: 'Prueba',
    apellido_materno: '',
    fecha_nacimiento: '2000-01-01',
    sexo: 'Prefiero no decir',
    telefono_fijo: '',
    celular: '3120000000',
    celular_con_whatsapp: true,
    nivel_academico: 'Superior',
    escuela_carrera: 'FIE',
    numero_cuenta: '20200001',
    tipo_sangre: 'O+',
    alergias: '',
    padecimientos_medicamentos: '',
    contacto_emergencia_nombre: 'Contacto',
    contacto_emergencia_parentesco: 'Madre',
    contacto_emergencia_telefono: '3120000001',
    grupo_operativo: 'Ninguno',
    etapa: 'Grupo Operativo',
    subgrupo: '',
    ayudantia: 'Socorros',
    ayudantia_slot: 'Socorros',
    grupos_a_cargo: [],
    rol_sistema: 'Brigadista',
    autorizado_radio: false,
    clave_personal_radio: null,
    clave_radio: '',
    estatus: 'Activo',
    qr_codigo_unico: 'QR-1',
    tiene_foto: false,
    ...overrides,
  }
}

function crearEquipo(
  overrides: Partial<
    Pick<
      EquipoTurno,
      'usuario_uid' | 'ayudantia_slot' | 'devuelto' | 'acta_incidencia' | 'origen_sistema'
    >
  > = {},
) {
  return {
    usuario_uid: 'u-brig-soc',
    ayudantia_slot: 'Socorros' as const,
    devuelto: false,
    acta_incidencia: null,
    ...overrides,
  }
}

const uAdminNoTesla = crearUsuario({
  uid: 'u-admin-cap',
  rol_sistema: 'Administrador',
  ayudantia: 'Capacitación',
  ayudantia_slot: 'Capacitación',
})

const uJefeTesla = crearUsuario({
  uid: 'u-jefe-tesla',
  rol_sistema: 'Encargado',
  ayudantia: 'Tesla',
  ayudantia_slot: 'Tesla',
})

const uBrigTesla = crearUsuario({
  uid: 'u-brig-tesla',
  rol_sistema: 'Brigadista',
  ayudantia: 'Tesla',
  ayudantia_slot: 'Tesla',
})

const uJefeSocorros = crearUsuario({
  uid: 'u-jefe-soc',
  rol_sistema: 'Encargado',
  ayudantia: 'Socorros',
  ayudantia_slot: 'Socorros',
})

const uEncargadoAlfa = crearUsuario({
  uid: 'u-enc-alfa',
  rol_sistema: 'Encargado',
  etapa: 'Alfa',
  grupo_operativo: 'Alfa',
  ayudantia: 'Ninguna',
  ayudantia_slot: 'Ninguna',
})

const uBrigSocorros = crearUsuario({
  uid: 'u-brig-soc',
  rol_sistema: 'Brigadista',
  ayudantia: 'Socorros',
  ayudantia_slot: 'Socorros',
})

describe('permisosEquipoTesla (RFC-06B L2)', () => {
  test('paridad de esTeslaActivoDePerfil y esJefeTeslaDePerfil con firestore.rules', () => {
    assert.equal(esTeslaActivoDePerfil(uJefeTesla), true)
    assert.equal(esTeslaActivoDePerfil(uBrigTesla), true)
    assert.equal(esTeslaActivoDePerfil(uAdminNoTesla), false)
    assert.equal(esTeslaActivoDePerfil(uJefeSocorros), false)
    assert.equal(
      esTeslaActivoDePerfil(crearUsuario({ estatus: 'Inactivo', ayudantia: 'Tesla', ayudantia_slot: 'Tesla' })),
      false,
    )

    assert.equal(esJefeTeslaDePerfil(uJefeTesla), true)
    assert.equal(esJefeTeslaDePerfil(uBrigTesla), false)
    assert.equal(esJefeTeslaDePerfil(uAdminNoTesla), false)
    assert.equal(esJefeTeslaDePerfil(uJefeSocorros), false)
    assert.equal(esJefeTeslaDePerfil(uEncargadoAlfa), false)
    assert.equal(MENSAJE_LIBERACION_EXCLUSIVA_TESLA, 'Liberación exclusiva por TESLA')
  })

  test('esEquipoOrigenTesla distingue equipos TESLA de documentos legados', () => {
    assert.equal(esEquipoOrigenTesla(crearEquipo({ origen_sistema: 'TESLA' })), true)
    assert.equal(esEquipoOrigenTesla(crearEquipo()), false)
    assert.equal(esEquipoOrigenTesla(null), false)
  })

  test('D2: en operativo Activo, equipo TESLA no se devuelve en S.A.B.U.P.C. y Acta es exclusiva de JefeTesla o Admin', () => {
    const eqTesla = crearEquipo({ origen_sistema: 'TESLA' })

    // Devolución ordinaria siempre ocurre en S.T.B.U.P.C. mientras el operativo está Activo
    assert.equal(puedeDevolverEquipoEnSabupc(uAdminNoTesla, eqTesla, 'Activo'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uJefeTesla, eqTesla, 'Activo'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uBrigTesla, eqTesla, 'Activo'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uJefeSocorros, eqTesla, 'Activo'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uEncargadoAlfa, eqTesla, 'Activo'), false)

    // Acta de Incidencia (D2): solo JefeTesla y Admin
    assert.equal(puedeLevantarActaEquipo(uJefeTesla, eqTesla, 'Activo'), true)
    assert.equal(puedeLevantarActaEquipo(uAdminNoTesla, eqTesla, 'Activo'), true)
    assert.equal(puedeLevantarActaEquipo(uBrigTesla, eqTesla, 'Activo'), false)
    assert.equal(puedeLevantarActaEquipo(uJefeSocorros, eqTesla, 'Activo'), false)
    assert.equal(puedeLevantarActaEquipo(uEncargadoAlfa, eqTesla, 'Activo'), false)
  })

  test('D4: en operativo Finalizado, solo JefeTesla o Admin pueden liberar (Devolver OK o Acta) equipos TESLA', () => {
    const eqTesla = crearEquipo({ origen_sistema: 'TESLA' })

    assert.equal(puedeDevolverEquipoEnSabupc(uJefeTesla, eqTesla, 'Finalizado'), true)
    assert.equal(puedeDevolverEquipoEnSabupc(uAdminNoTesla, eqTesla, 'Finalizado'), true)
    assert.equal(puedeDevolverEquipoEnSabupc(uBrigTesla, eqTesla, 'Finalizado'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uJefeSocorros, eqTesla, 'Finalizado'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uEncargadoAlfa, eqTesla, 'Finalizado'), false)

    assert.equal(puedeLevantarActaEquipo(uJefeTesla, eqTesla, 'Finalizado'), true)
    assert.equal(puedeLevantarActaEquipo(uAdminNoTesla, eqTesla, 'Finalizado'), true)
    assert.equal(puedeLevantarActaEquipo(uBrigTesla, eqTesla, 'Finalizado'), false)
    assert.equal(puedeLevantarActaEquipo(uJefeSocorros, eqTesla, 'Finalizado'), false)
  })

  test('R06B-15: brigadista dueño puede reportar Con_Falla en equipo TESLA solo en operativo abierto y pendiente', () => {
    const eqTesla = crearEquipo({ origen_sistema: 'TESLA', usuario_uid: uBrigSocorros.uid })

    assert.equal(puedeReportarFallaEquipo(uBrigSocorros, eqTesla, 'Activo'), true)
    assert.equal(puedeReportarFallaEquipo(uBrigTesla, eqTesla, 'Activo'), false)
    assert.equal(puedeReportarFallaEquipo(uBrigSocorros, eqTesla, 'Finalizado'), false)
    assert.equal(
      puedeReportarFallaEquipo(uBrigSocorros, { ...eqTesla, devuelto: true }, 'Activo'),
      false,
    )
  })

  test('equipos no-TESLA mantienen intacto su comportamiento en Activo y Finalizado', () => {
    const eqSocorros = crearEquipo({ ayudantia_slot: 'Socorros' })

    assert.equal(puedeDevolverEquipoEnSabupc(uJefeSocorros, eqSocorros, 'Activo'), true)
    assert.equal(puedeLevantarActaEquipo(uJefeSocorros, eqSocorros, 'Activo'), true)
    assert.equal(puedeDevolverEquipoEnSabupc(uJefeTesla, eqSocorros, 'Activo'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uEncargadoAlfa, eqSocorros, 'Activo'), true)

    // En Finalizado: solo Admin puede liberar equipo no-TESLA (JefeTesla bloqueado)
    assert.equal(puedeDevolverEquipoEnSabupc(uAdminNoTesla, eqSocorros, 'Finalizado'), true)
    assert.equal(puedeDevolverEquipoEnSabupc(uJefeTesla, eqSocorros, 'Finalizado'), false)
    assert.equal(puedeDevolverEquipoEnSabupc(uJefeSocorros, eqSocorros, 'Finalizado'), false)
  })

  test('fusionarEquiposPorId incluye equipos TESLA de otra ayudantía y deduplica los de Tesla preservando orden', () => {
    const ts = (ms: number) => ({ toMillis: () => ms }) as EquipoTurno['creado_en']
    const eqTeslaEnTesla = {
      id: 'eq-1',
      ayudantia_slot: 'Tesla' as const,
      origen_sistema: 'TESLA' as const,
      creado_en: ts(1000),
    }
    const eqLocalTesla = {
      id: 'eq-2',
      ayudantia_slot: 'Tesla' as const,
      creado_en: ts(3000),
    }
    const eqTeslaEnSocorros = {
      id: 'eq-3',
      ayudantia_slot: 'Socorros' as const,
      origen_sistema: 'TESLA' as const,
      creado_en: ts(2000),
    }

    const fusionados = fusionarEquiposPorId(
      [eqTeslaEnTesla, eqLocalTesla],
      [eqTeslaEnTesla, eqTeslaEnSocorros],
    )

    assert.equal(fusionados.length, 3)
    assert.deepEqual(
      fusionados.map((e) => e.id),
      ['eq-2', 'eq-3', 'eq-1'],
    )
  })
})
