import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { puedeVerEntradaRadio } from '../src/lib/radioVisibilidad.ts'
import type { Usuario } from '../src/types/index.ts'

function crearUsuarioPrueba(overrides: Partial<Usuario> = {}): Usuario {
  return {
    uid: 'u-test',
    correo: 'test@ucol.mx',
    nombres: 'Brigadista',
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
    contacto_emergencia_nombre: 'Contacto Prueba',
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

describe('puedeVerEntradaRadio (RFC-03B-P1)', () => {
  test('visible para usuario activo con autorizado_radio: true (TESLA y otras ayudantías)', () => {
    const opTesla = crearUsuarioPrueba({
      ayudantia: 'Tesla',
      ayudantia_slot: 'Tesla',
      autorizado_radio: true,
      clave_radio: 'TESLA-10',
    })
    const opSocorros = crearUsuarioPrueba({
      ayudantia: 'Socorros',
      ayudantia_slot: 'Socorros',
      autorizado_radio: true,
      clave_radio: 'SOC-10',
    })
    const opAlfa = crearUsuarioPrueba({
      etapa: 'Alfa',
      grupo_operativo: 'Alfa',
      ayudantia: 'Ninguna',
      ayudantia_slot: 'Ninguna',
      autorizado_radio: true,
      clave_radio: 'ALFA-10',
    })

    assert.equal(puedeVerEntradaRadio(opTesla), true)
    assert.equal(puedeVerEntradaRadio(opSocorros), true)
    assert.equal(puedeVerEntradaRadio(opAlfa), true)
  })

  test('visible para Jefe/Encargado TESLA y Administrador aunque no tengan autorizado_radio', () => {
    const jefeTesla = crearUsuarioPrueba({
      rol_sistema: 'Encargado',
      etapa: 'Grupo Operativo',
      ayudantia: 'Tesla',
      ayudantia_slot: 'Tesla',
      autorizado_radio: false,
    })
    const admin = crearUsuarioPrueba({
      rol_sistema: 'Administrador',
      ayudantia: 'Ninguna',
      ayudantia_slot: 'Ninguna',
      autorizado_radio: false,
    })

    assert.equal(puedeVerEntradaRadio(jefeTesla), true)
    assert.equal(puedeVerEntradaRadio(admin), true)
  })

  test('oculta para usuario activo de otra ayudantía sin autorizado_radio, inactivo y null', () => {
    const brigSocorros = crearUsuarioPrueba({
      ayudantia: 'Socorros',
      ayudantia_slot: 'Socorros',
      autorizado_radio: false,
    })
    const inactivo = crearUsuarioPrueba({
      estatus: 'Inactivo',
      ayudantia: 'Tesla',
      ayudantia_slot: 'Tesla',
      autorizado_radio: true,
    })

    assert.equal(puedeVerEntradaRadio(brigSocorros), false)
    assert.equal(puedeVerEntradaRadio(inactivo), false)
    assert.equal(puedeVerEntradaRadio(null), false)
    assert.equal(puedeVerEntradaRadio(undefined), false)
  })
})
