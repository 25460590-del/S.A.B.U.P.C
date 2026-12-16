import type { Timestamp } from 'firebase/firestore'

// ── Catálogos cerrados (deben coincidir 1:1 con firestore.rules) ──────────────

export type GrupoOperativo = 'Alfa' | 'Omega' | 'Ninguno'

export type EtapaFormativa = 'Alfa' | 'Omega' | 'SIERRA'

export type EtapaBrigadista = EtapaFormativa | 'Grupo Operativo'

export type AyudantiaSlot =
  | 'Capacitación'
  | 'Administración de Personal'
  | 'Tesla'
  | 'Socorros'
  | 'Logística'
  | 'Ninguna'

export type RolSistema = 'Brigadista' | 'Encargado' | 'Administrador'

export type EstatusUsuario = 'Pendiente' | 'Activo' | 'Inactivo'

export type Sexo = 'Mujer' | 'Hombre' | 'Prefiero no decir'

export type NivelAcademico = 'Media Superior' | 'Superior' | 'Egresado' | 'Estudiante externo UdeC'

export type TipoSangre = 'O+' | 'O-' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-'

// ── Registro multipaso ───────────────────────────────────────────────────────

/** Paso 1 · Personal y Contacto */
export interface DatosPersonales {
  nombres: string
  apellido_paterno: string
  apellido_materno: string
  /** Formato YYYY-MM-DD */
  fecha_nacimiento: string
  sexo: Sexo
  telefono_fijo: string
  celular: string
  celular_con_whatsapp: boolean
}

/** Paso 2 · Académico */
export interface DatosAcademicos {
  nivel_academico: NivelAcademico
  /** Carrera del catálogo, texto libre si eligió "Otro", o plantel/bachillerato. */
  escuela_carrera: string
  /** "0" si no aplica. */
  numero_cuenta: string
}

/** Paso 3 · Ficha de Emergencia */
export interface DatosMedicos {
  tipo_sangre: TipoSangre
  alergias: string
  padecimientos_medicamentos: string
  contacto_emergencia_nombre: string
  contacto_emergencia_parentesco?: string
  contacto_emergencia_telefono: string
}

/** Campos privilegiados / operativos (con retrocompatibilidad v1.0 -> v1.1). */
export interface CamposPrivilegiados {
  grupo_operativo: GrupoOperativo
  ayudantia_slot: AyudantiaSlot
  /** Etapa jerárquica v1.1 ('Alfa' | 'Omega' | 'SIERRA' | 'Grupo Operativo'). */
  etapa: EtapaBrigadista
  /** Grupo formativo del catálogo (ej. 'Alfa 1', 'Omega 2', 'Sierra 1', o '' en Grupo Operativo). */
  subgrupo: string
  /** Ayudantía asignada (espejo normalizado de `ayudantia_slot`). */
  ayudantia: AyudantiaSlot
  /** Subgrupos o ayudantías que un Encargado dirige en Administración de Personal. */
  grupos_a_cargo: string[]
  rol_sistema: RolSistema
  autorizado_radio: boolean
  clave_personal_radio: string | null
  /** Clave de radio normalizada en mayúsculas (ej. 'TESLA-205', 'LINCE', '42'). */
  clave_radio: string
  estatus: EstatusUsuario
  qr_codigo_unico: string | null
}

// ── Colección `usuarios/{uid}` ───────────────────────────────────────────────

export interface Usuario extends DatosPersonales, DatosAcademicos, DatosMedicos, CamposPrivilegiados {
  uid: string
  correo: string
  /** La foto WebP vive en `fotos_perfiles/{uid}` (sin Firebase Storage). */
  tiene_foto: boolean
  creado_en: Timestamp
  actualizado_en: Timestamp
}

// ── Colección `fotos_perfiles/{uid}` (WebP base64 sin Firebase Storage) ──────

export interface FotoPerfil {
  uid: string
  imagen_webp_base64: string
  actualizado_en: Timestamp
}

// ── Colección `operativos/{id}` y subcolección `secretos/totp` ───────────────

export type CategoriaOperativo =
  | 'Operativos Masivos'
  | 'Proyectos y Soporte Técnico'
  | 'Guardias Ordinarias'
  | 'Capacitaciones, Simulacros y Difusión'

export type ModoQrOperativo = 'estatico' | 'dinamico'

export type EstatusOperativo = 'Activo' | 'Finalizado' | 'Cancelado'

export interface Operativo {
  id: string
  nombre: string
  categoria: CategoriaOperativo
  sede: string
  fecha_inicio: string
  fecha_fin: string
  descripcion: string
  estatus: EstatusOperativo
  recepcion_abierta: boolean
  /** Convocatoria de prerregistro previo (opcional, false por defecto en docs legados). */
  convocatoria_abierta?: boolean
  /** Cupo sugerido opcional (null = sin límite). */
  cupo_sugerido?: number | null
  /** Conteo sincronizado de prerregistros para validar cupo sin listar subcolección. */
  prerregistros_count?: number
  modo_qr: ModoQrOperativo
  /** Campo legado opcional (en operativos nuevos el token vive protegido en `secretos/estatico`). */
  qr_token_estatico?: string
  creado_por_uid: string
  creado_por_nombre: string
  creado_en: Timestamp
  actualizado_en: Timestamp
}

export interface SecretoEstaticoOperativo {
  token: string
  actualizado_en: Timestamp
}

export interface SecretoVigenteOperativo {
  nonce: string
  nonce_anterior: string | null
  actualizado_en: Timestamp
}

export interface PresenteOperativo {
  asistencia_id: string
  usuario_uid: string
  operativo_id: string
  ayudantia_slot: AyudantiaSlot
  creado_en: Timestamp
}

/** Subdocumento dedicado `operativos/{operativoId}/meta/contador` para evitar contención en `operativos/{id}`. */
export interface ContadorPrerregistros {
  prerregistros_count: number
  actualizado_en: Timestamp
}

export type OrigenPrerregistro = 'Autoregistro' | 'Manual_Encargado'

/** Subcolección `operativos/{operativoId}/prerregistros/{usuarioUid}` (ID = usuario_uid). */
export interface PrerregistroOperativo {
  usuario_uid: string
  usuario_nombre: string
  usuario_cuenta: string
  etapa: EtapaBrigadista
  subgrupo: string
  ayudantia: AyudantiaSlot
  /** Espejo normalizado de `ayudantia` para consistencia de alcance Jefe de Ayudantía. */
  ayudantia_slot?: AyudantiaSlot
  /** Rol operativo preasignado por ayudantía o ajustado manualmente durante la convocatoria. */
  rol_en_turno?: RolEnTurno
  /** Marca si el rol fue editado manualmente por Administración/Jefe/Encargado. */
  rol_editado_manual?: boolean
  origen: OrigenPrerregistro
  registrado_por_uid: string
  fecha_registro: Timestamp
  actualizado_en?: Timestamp
}

export interface SecretoTotpOperativo {
  secreto_base32: string
  periodo_segundos: 30
  digitos: 6
  actualizado_en: Timestamp
}

// ── Colección `asistencias_personal/{id}` (con Candado Duro de Salida) ───────

export type RolOperativoCanonico =
  | 'Búsqueda y Rescate'
  | 'Radios'
  | 'Encargados'
  | 'Abastecedores'
  | 'Atención'
  | 'Sin definir'

export type RolEnTurnoLegado =
  | 'Primeros Auxilios'
  | 'Radiocomunicación'
  | 'Evacuación'
  | 'Logística'
  | 'Encargado'
  | 'Sin asignar'

export type RolEnTurno = RolOperativoCanonico | RolEnTurnoLegado

export type EstadoOperativo = 'En servicio' | 'En descanso' | 'Reserva' | 'Retirado'

export type MetodoEntrada =
  | 'QR_Operativo_TOTP'
  | 'QR_Operativo_Estatico'
  | 'QR_Credencial'
  | 'Manual'

export interface SignosVitales {
  spo2: string
  fc: string
  fr: string
  ta: string
  temp: string
  tomado_en: Timestamp
  tomado_por: string
}

export interface AsistenciaPersonal {
  id: string
  operativo_id: string
  operativo_nombre: string
  usuario_uid: string
  usuario_nombre: string
  usuario_cuenta: string
  grupo_operativo: GrupoOperativo
  ayudantia_slot: AyudantiaSlot
  rol_en_turno: RolEnTurno
  estado_operativo: EstadoOperativo
  signos_vitales: SignosVitales | null
  metodo_entrada: MetodoEntrada
  hora_entrada: Timestamp
  hora_salida: Timestamp | null
  horas_totales: number | null
  salida_cerrada_manual: boolean
  /** Contador atómico del Candado Duro de Salida (must be 0 to close exit). */
  equipos_bupc_pendientes: number
  /** Prueba de presencia física capturada al escanear el QR del operativo (VÍA 1). */
  prueba_qr?: string | null
  registrado_por_uid: string
  creado_en: Timestamp
  actualizado_en: Timestamp
  /** Solo estado en memoria del cliente (desde `snap.metadata.hasPendingWrites`). */
  sync_status?: 'sincronizado' | 'pendiente'
}

// ── Colección `equipos_turno/{id}` y `evidencias_equipos/{id}` ───────────────

export type OrigenMaterial = 'BUPC_Asignado' | 'Propio'

export type EstadoReporteEquipo = 'OK' | 'Con_Falla' | 'Devuelto' | 'Incidencia'

export interface ActaIncidencia {
  motivo: string
  evidencia_id: string | null
  registrado_por_uid: string
  registrado_por_nombre: string
  registrado_en: Timestamp
}

export interface EquipoTurno {
  id: string
  asistencia_id: string
  operativo_id: string
  operativo_nombre?: string
  usuario_uid: string
  usuario_nombre: string
  ayudantia_slot?: AyudantiaSlot
  nombre_articulo: string
  codigo_inventario: string
  cantidad?: number
  origen_material: OrigenMaterial
  estado_reporte: EstadoReporteEquipo
  falla_reportada: string
  devuelto: boolean
  devuelto_en: Timestamp | null
  devuelto_por_uid: string | null
  acta_incidencia: ActaIncidencia | null
  creado_por_uid: string
  creado_por_nombre?: string
  creado_en: Timestamp
  actualizado_en: Timestamp
  /** Origen del puente de Inventario TESLA (RFC-06B). Ausente en equipos legados S.A.B.U.P.C. */
  origen_sistema?: 'TESLA'
  activo_tesla_id?: string
  prestamo_tesla_id?: string
  /** Solo estado en memoria del cliente (desde `snap.metadata.hasPendingWrites`). */
  sync_status?: 'sincronizado' | 'pendiente'
}

export interface EvidenciaEquipo {
  id: string
  equipo_id: string
  asistencia_id: string
  operativo_id: string
  imagen_webp_base64: string
  creado_por_uid: string
  creado_en: Timestamp
}

// ── Colecciones de Radio Multi-Canal y Claves ReBaCE v2 (Módulo 5) ──────────

export interface CanalRadio {
  id: string
  operativo_id: string
  nombre_canal: string
  frecuencia_etiqueta: string
  unidades_participantes: string[]
  creado_por: string
  creado_por_uid: string
  creado_en: Timestamp
  actualizado_en: Timestamp
}

export interface RegistroBitacoraRadio {
  id: string
  canal_id: string
  operativo_id: string
  /** Sello inmutable HH:MM:SS (blindado en firestore.rules). */
  hora_original: string
  origen: string
  destinos: string[]
  actividades: string
  registrado_por: string
  registrado_por_uid: string
  fue_editado: boolean
  actividad_original_respaldo: string | null
  editado_en: Timestamp | null
  editado_por: string | null
  creado_en: Timestamp
  actualizado_en: Timestamp
  /** Solo estado en memoria del cliente (desde `snap.metadata.hasPendingWrites`). */
  sync_status?: 'sincronizado' | 'pendiente'
}

export type TablaRebace =
  | 'codigos_1_100'
  | 'claves_personales'
  | 'alfabeto_fonetico'
  | 'codigo_q'
  | 'morse_banderolas'

export interface ClaveRebace {
  id: string
  tabla: TablaRebace
  codigo: string
  significado: string
  categoria: string
  es_basico: boolean
  orden: number
}

// ── Colección `catalogos/{id}` (catálogos dinámicos administrables) ──────────

export interface CatalogoDinamico {
  id: string
  nombre: string
  items: string[]
  actualizado_en: Timestamp
  actualizado_por_uid: string
}

// ── Colección `perfiles_operativos/{uid}` (proyección mínima sin datos médicos)

export interface PerfilOperativoMinimo {
  uid: string
  nombre_completo: string
  numero_cuenta: string
  estatus: EstatusUsuario
  etapa: EtapaBrigadista
  subgrupo: string
  ayudantia: AyudantiaSlot
  grupo_operativo: GrupoOperativo
  ayudantia_slot: AyudantiaSlot
  qr_codigo_unico: string | null
  clave_radio: string
  actualizado_en: Timestamp
}

// ── Colección `incidencias_personal/{id}` (inmutable para auditoría) ─────────

export type TipoIncidenciaPersonal =
  | 'Falta'
  | 'Retardo'
  | 'Conducta'
  | 'Incumplimiento'
  | 'Reconocimiento'
  | 'Observación'

export type GravedadIncidencia = 'Baja' | 'Media' | 'Alta'

export interface IncidenciaPersonal {
  id: string
  usuario_uid: string
  usuario_nombre: string
  operativo_id: string | null
  tipo: TipoIncidenciaPersonal
  gravedad: GravedadIncidencia
  descripcion: string
  creado_por_uid: string
  creado_por_nombre: string
  creado_en: Timestamp
}

// ── Colección `auditoria_eventos/{id}` (inmutable) ───────────────────────────

export type TipoEventoAuditoria =
  | 'APROBACION_USUARIO'
  | 'RECHAZO_USUARIO'
  | 'BAJA_USUARIO'
  | 'CAMBIO_ROL'
  | 'ACTUALIZACION_PERSONAL'
  | 'CORRECCION_IDENTIDAD'
  | 'ASIGNACION_RADIO'
  | 'CREACION_OPERATIVO'
  | 'CAMBIO_RECEPCION_OPERATIVO'
  | 'CAMBIO_CONVOCATORIA_OPERATIVO'
  | 'CAMBIO_MODO_QR'
  | 'FINALIZACION_OPERATIVO'
  | 'CANCELACION_OPERATIVO'
  | 'ELIMINACION_OPERATIVO'
  | 'ASIGNACION_EQUIPO'
  | 'DEVOLUCION_EQUIPO'
  | 'ACTA_INCIDENCIA'
  | 'INCIDENCIA_PERSONAL'
  | 'SALIDA_MANUAL'
  | 'INTENTO_ACCESO_INACTIVO'
  | 'CREACION_CANAL_RADIO'
  | 'EDICION_BITACORA_RADIO'
  | 'SEED_CLAVES_REBACE'
  | 'EDICION_CATALOGO_CLAVES'
  | 'EDICION_CATALOGO_SUBGRUPOS'
  | 'PROMOCION_LOTE'

export interface AuditoriaEvento {
  id: string
  tipo: TipoEventoAuditoria
  actor_uid: string
  actor_nombre: string
  objetivo_uid: string
  objetivo_nombre: string
  detalle: string
  valor_anterior?: string | null
  valor_nuevo?: string | null
  creado_en: Timestamp
}
