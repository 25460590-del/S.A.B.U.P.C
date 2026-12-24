#!/usr/bin/env node
/**
 * verify-contracts.mjs — Validador estático sin dependencias (Node ESM)
 * Verifica:
 *  1) Paridad de campos, `hasOnly([...])` y conteos `d.size() == N` entre
 *     `S.T.B.U.P.C/src/shared-contracts/*.ts` y `S.A.B.U.P.C/firestore.rules`.
 *  2) Paridad de `esOperativoSabupcProgramado` (STBUPC) vs `clasificarOperativo` (SABUPC).
 *  3) Paridad de `qr.ts` (STBUPC) vs `qrStbupc.ts` (SABUPC).
 *  4) Contratos de campos médicos y de emergencia (usuario.ts, DatosMedicos y firestore.rules).
 *  5) Contrato QR `credencial_bupc` v1 (qr.ts y asistenciasService.ts).
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALUE_FLAGS = new Map([
  ['--stbupc', 'stbupc'],
  ['--sabupc', 'sabupc'],
  ['--rules', 'rules'],
]);

function usageError(message) {
  console.error(`[ERROR CLI] ${message}`);
  console.error(
    'Uso: node verify-contracts.mjs [--stbupc <dir>] [--sabupc <dir>] [--rules <file>] [--strict] [--json]',
  );
  process.exit(2);
}

function parseArgs(argv) {
  const args = {
    stbupc: null,
    sabupc: null,
    rules: null,
    strict: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === '--strict') {
      args.strict = true;
      continue;
    }
    if (token === '--json') {
      args.json = true;
      continue;
    }

    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      const flag = token.slice(0, eqIdx);
      const value = token.slice(eqIdx + 1);
      if (!VALUE_FLAGS.has(flag)) {
        usageError(`Flag desconocido o que no acepta valor: ${flag}`);
      }
      if (!value.trim()) {
        usageError(`El flag ${flag} requiere un valor no vacío.`);
      }
      args[VALUE_FLAGS.get(flag)] = path.resolve(value);
      continue;
    }

    if (VALUE_FLAGS.has(token)) {
      const next = argv[i + 1];
      if (!next || next.startsWith('-') || !next.trim()) {
        usageError(`El flag ${token} requiere un argumento.`);
      }
      args[VALUE_FLAGS.get(token)] = path.resolve(next);
      i += 1;
      continue;
    }

    usageError(`Argumento o flag desconocido: ${token}`);
  }

  return args;
}

function resolveEnvPath(name) {
  const raw = process.env[name];
  if (typeof raw === 'string' && raw.trim()) {
    return path.resolve(raw.trim());
  }
  return null;
}

function resolvePaths(cliArgs) {
  const cwd = process.cwd();
  const scriptParent = path.resolve(__dirname, '..');
  const scriptGrandParent = path.resolve(__dirname, '..', '..');
  const pluginParent = path.resolve(__dirname, '..', '..', '..', '..');
  const candidates = [
    ...new Set([cwd, path.dirname(cwd), scriptParent, scriptGrandParent, pluginParent]),
  ];

  let stbupc = cliArgs.stbupc ?? resolveEnvPath('BUPC_STBUPC_DIR');
  let sabupc = cliArgs.sabupc ?? resolveEnvPath('BUPC_SABUPC_DIR');
  const rulesOverride = cliArgs.rules ?? resolveEnvPath('BUPC_RULES_FILE');

  for (const base of candidates) {
    if (!stbupc) {
      if (fs.existsSync(path.join(base, 'src', 'shared-contracts', 'VERSION.ts'))) {
        stbupc = base;
      } else if (
        fs.existsSync(path.join(base, 'S.T.B.U.P.C', 'src', 'shared-contracts', 'VERSION.ts'))
      ) {
        stbupc = path.join(base, 'S.T.B.U.P.C');
      }
    }
    if (!sabupc) {
      if (fs.existsSync(path.join(base, 'firestore.rules')) && fs.existsSync(path.join(base, 'frontend'))) {
        sabupc = base;
      } else if (fs.existsSync(path.join(base, 'S.A.B.U.P.C', 'firestore.rules'))) {
        sabupc = path.join(base, 'S.A.B.U.P.C');
      }
    }
  }

  const rulesPath = rulesOverride ?? (sabupc ? path.join(sabupc, 'firestore.rules') : null);
  return { stbupc, sabupc, rulesPath };
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function extractBalancedBlock(source, openIndex) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;

  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (inSingle) {
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '`') inTemplate = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === '`') {
      inTemplate = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openIndex + 1, i);
      }
    }
  }
  return null;
}

function extractTsInterfaceFields(fileContent, interfaceName) {
  const clean = stripComments(fileContent);
  const re = new RegExp(`export\\s+interface\\s+${interfaceName}\\b[^{]*\\{`);
  const match = re.exec(clean);
  if (!match) return null;

  const openBraceIdx = match.index + match[0].length - 1;
  const body = extractBalancedBlock(clean, openBraceIdx);
  if (body === null) return null;

  const fields = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let angleDepth = 0;
  let current = '';

  const flushStatement = (stmt) => {
    const trimmed = stmt.trim();
    if (!trimmed) return;
    const propMatch = /^(?:readonly\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(\??)\s*:/.exec(trimmed);
    if (propMatch) {
      fields.push({ name: propMatch[1], optional: propMatch[2] === '?' });
    }
  };

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth -= 1;
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth -= 1;
    else if (ch === '<') angleDepth += 1;
    else if (ch === '>' && body[i - 1] !== '=') angleDepth = Math.max(0, angleDepth - 1);

    if ((ch === ';' || ch === '\n') && braceDepth === 0 && parenDepth === 0 && angleDepth === 0) {
      flushStatement(current);
      current = '';
    } else {
      current += ch;
    }
  }
  flushStatement(current);
  return fields;
}

function extractTsInterfaceBody(fileContent, interfaceName) {
  const clean = stripComments(fileContent);
  const re = new RegExp(`export\\s+interface\\s+${interfaceName}\\b[^{]*\\{`);
  const match = re.exec(clean);
  if (!match) return null;
  const openBraceIdx = match.index + match[0].length - 1;
  return extractBalancedBlock(clean, openBraceIdx);
}

function extractTsFunctionBody(fileContent, fnName) {
  const clean = stripComments(fileContent);
  const re = new RegExp(`export\\s+function\\s+${fnName}\\s*\\(`);
  const match = re.exec(clean);
  if (!match) return null;

  let parenDepth = 0;
  let i = match.index + match[0].length - 1;
  for (; i < clean.length; i += 1) {
    if (clean[i] === '(') parenDepth += 1;
    else if (clean[i] === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) break;
    }
  }
  if (parenDepth !== 0) return null;

  const openBraceIdx = clean.indexOf('{', i + 1);
  if (openBraceIdx === -1) return null;
  return extractBalancedBlock(clean, openBraceIdx);
}

function extractRulesFunctionBody(rulesContent, fnName) {
  const clean = stripComments(rulesContent);
  const re = new RegExp(`function\\s+${fnName}\\s*\\([^)]*\\)\\s*\\{`);
  const match = re.exec(clean);
  if (!match) return null;
  const openBraceIdx = match.index + match[0].length - 1;
  return extractBalancedBlock(clean, openBraceIdx);
}

function parseQuotedList(arrayContent) {
  const keys = [];
  const re = /'([^']+)'/g;
  let m;
  while ((m = re.exec(arrayContent)) !== null) {
    keys.push(m[1]);
  }
  return keys;
}

function extractRulesContractInfo(fnBody, extraKeysFromChecks = []) {
  const arrays = new Map();
  const letArrayRe = /let\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\[([^\]]*)\]/g;
  let m;
  while ((m = letArrayRe.exec(fnBody)) !== null) {
    arrays.set(m[1], parseQuotedList(m[2]));
  }

  let keys = [];
  for (const preferred of ['campos', 'campos23', 'camposCreate38', 'camposBase', 'c']) {
    if (arrays.has(preferred)) {
      keys = [...arrays.get(preferred)];
      break;
    }
  }

  const concatRe = /\.concat\(\s*\[([^\]]*)\]\s*\)/g;
  while ((m = concatRe.exec(fnBody)) !== null) {
    keys.push(...parseQuotedList(m[1]));
  }

  for (const extraKey of extraKeysFromChecks) {
    if (fnBody.includes(`'${extraKey}' in d`) && !keys.includes(extraKey)) {
      keys.push(extraKey);
    }
  }

  const sizeMatches = [];
  const sizeRe = /\b(?:d|u|i)\.size\(\)\s*==\s*(\d+)/g;
  while ((m = sizeRe.exec(fnBody)) !== null) {
    sizeMatches.push(Number(m[1]));
  }

  const usesHasOnly = /\.hasOnly\s*\(/.test(fnBody);
  const usesHasAll = /\.hasAll\s*\(/.test(fnBody);

  return {
    keys: [...new Set(keys)],
    declaredSizes: [...new Set(sizeMatches)],
    usesHasOnly,
    usesHasAll,
  };
}

function extractInlineHasOnlyLists(fnBody) {
  const lists = [];
  const re = /\.hasOnly\(\s*\[([^\]]*)\]\s*\)/g;
  let m;
  while ((m = re.exec(fnBody)) !== null) {
    lists.push(parseQuotedList(m[1]));
  }
  return lists;
}

const CONTRACT_MAPPINGS = [
  { file: 'eventoCecom.ts', iface: 'EntregaTurno', rulesFn: 'esEntregaTurnoValida' },
  { file: 'eventoCecom.ts', iface: 'TurnoCecom', rulesFn: 'esTurnoCecomValido' },
  { file: 'eventoCecom.ts', iface: 'EventoCecom', rulesFn: 'esEventoCecomValido' },
  { file: 'eventoCecom.ts', iface: 'OperadorRadioProyeccion', rulesFn: 'esOperadorRadioProyeccionValido' },
  { file: 'registroRadio.ts', iface: 'CanalRadio', rulesFn: 'esCanalRadioV2Valido' },
  {
    file: 'registroRadio.ts',
    iface: 'RegistroBitacoraRadio',
    rulesFn: 'esRegistroBitacoraRadioV2Valido',
    ignoreClientFields: ['sync_status'],
  },
  { file: 'registroRadio.ts', iface: 'ConfigAppTesla', rulesFn: 'esTeslaConfigAppValido' },
  { file: 'unidad.ts', iface: 'UnidadDespliegue', rulesFn: 'esUnidadDespliegueValida' },
  { file: 'unidad.ts', iface: 'PlantillaUnidades', rulesFn: 'esPlantillaUnidadesValida' },
  { file: 'hito.ts', iface: 'HitoOperativo', rulesFn: 'esHitoOperativoValido' },
  { file: 'triage.ts', iface: 'TriageOperativo', rulesFn: 'esTriageOperativoValido' },
  { file: 'triage.ts', iface: 'TriagePrivado', rulesFn: 'esTriagePrivadoValido' },
  { file: 'triage.ts', iface: 'AvisoPrivacidadConfig', rulesFn: 'esTriageConfigAvisoValido' },
  { file: 'triage.ts', iface: 'CatalogosTriageConfig', rulesFn: 'esTriageConfigCatalogosValido' },
  {
    file: 'activo.ts',
    iface: 'ActivoInventario',
    rulesFn: 'esActivoTeslaValido',
    extraConditionalKeys: ['contenedor_padre_id'],
  },
  { file: 'activo.ts', iface: 'PrestamoActivo', rulesFn: 'puedeCrearPrestamo' },
  { file: 'activo.ts', iface: 'MovimientoActivo', rulesFn: 'esMovimientoActivoValido' },
  { file: 'activo.ts', iface: 'FallaActivo', rulesFn: 'esFallaActivoValida' },
  { file: 'activo.ts', iface: 'MediaDocumento', rulesFn: 'esMediaTeslaValida' },
  { file: 'operativoEquipo.ts', iface: 'OperativoEquipo', rulesFn: 'esOperativoEquipoValido' },
  { file: 'maquinaria.ts', iface: 'UsoActivoResumen', rulesFn: 'mUA' },
  { file: 'maquinaria.ts', iface: 'UnidadMaquinaria', rulesFn: 'mUnOk' },
  { file: 'maquinaria.ts', iface: 'UsoMaquinaria', rulesFn: 'mUsOk' },
  { file: 'maquinaria.ts', iface: 'MantenimientoMaquinaria', rulesFn: 'mMtOk' },
  { file: 'personalTesla.ts', iface: 'PerfilPersonalTesla', rulesFn: 'esPerfilPersonalTeslaValido' },
];

const PARTIAL_HASONLY_CHECKS = [
  { file: 'maquinaria.ts', iface: 'UnidadMaquinaria', rulesFn: 'mUnUpP' },
  { file: 'maquinaria.ts', iface: 'UsoMaquinaria', rulesFn: 'mUsUp' },
  {
    file: 'registroRadio.ts',
    iface: 'RegistroBitacoraRadio',
    rulesFn: 'puedeActualizarRegistroBitacoraRadioV2',
    ignoreClientFields: ['sync_status'],
  },
];

function diffSets(expected, actual) {
  const expSet = new Set(expected);
  const actSet = new Set(actual);
  return {
    missingInActual: expected.filter((k) => !actSet.has(k)),
    extraInActual: actual.filter((k) => !expSet.has(k)),
  };
}

function main() {
  const cliArgs = parseArgs(process.argv.slice(2));
  const { stbupc, sabupc, rulesPath } = resolvePaths(cliArgs);
  const log = (msg) => {
    if (!cliArgs.json) {
      console.log(msg);
    }
  };

  const emitFatal = (message, details = []) => {
    if (cliArgs.json) {
      console.log(
        JSON.stringify(
          {
            status: 'fail',
            passed: 0,
            warnings: [],
            errors: [message, ...details],
            collectionsVerified: 0,
            totalChecks: 0,
          },
          null,
          2,
        ),
      );
    } else {
      console.error(`[ERROR] ${message}`);
      for (const line of details) {
        console.error(`  ${line}`);
      }
    }
    process.exit(1);
  };

  if (!stbupc || !sabupc) {
    emitFatal('No se pudieron localizar ambos repositorios BUPC.', [
      `STBUPC detectado: ${stbupc ?? '(no encontrado)'}`,
      `SABUPC detectado: ${sabupc ?? '(no encontrado)'}`,
      'Usa: node verify-contracts.mjs --stbupc <ruta> --sabupc <ruta> [--rules <archivo>]',
    ]);
  }

  const contractsDir = path.join(stbupc, 'src', 'shared-contracts');

  if (!rulesPath || !fs.existsSync(rulesPath) || !fs.existsSync(contractsDir)) {
    emitFatal('Falta firestore.rules o src/shared-contracts/.', [
      `rules: ${rulesPath ?? '(no resuelto)'}`,
      `shared-contracts: ${contractsDir}`,
    ]);
  }

  const rulesContent = fs.readFileSync(rulesPath, 'utf8');
  const fileCache = new Map();
  const readContract = (file) => {
    if (!fileCache.has(file)) {
      fileCache.set(file, fs.readFileSync(path.join(contractsDir, file), 'utf8'));
    }
    return fileCache.get(file);
  };

  const errors = [];
  const warnings = [];
  let passedContracts = 0;
  let totalChecks = 0;
  let passedChecks = 0;

  const recordCheck = (ok, okMsg, errMsg) => {
    totalChecks += 1;
    if (ok) {
      passedChecks += 1;
      log(`  [OK] ${okMsg}`);
    } else {
      errors.push(errMsg);
    }
  };

  log('=== 1. Validación de contratos shared-contracts/ <-> firestore.rules ===');
  for (const mapping of CONTRACT_MAPPINGS) {
    totalChecks += 1;
    const content = readContract(mapping.file);
    const fields = extractTsInterfaceFields(content, mapping.iface);
    if (!fields) {
      errors.push(`No se encontró la interfaz ${mapping.iface} en ${mapping.file}`);
      continue;
    }

    const ignore = new Set(mapping.ignoreClientFields ?? []);
    const tsKeys = fields.map((f) => f.name).filter((k) => !ignore.has(k));

    const fnBody = extractRulesFunctionBody(rulesContent, mapping.rulesFn);
    if (!fnBody) {
      errors.push(`No se encontró la función ${mapping.rulesFn} en firestore.rules`);
      continue;
    }

    const rulesInfo = extractRulesContractInfo(fnBody, mapping.extraConditionalKeys ?? []);
    const { missingInActual, extraInActual } = diffSets(tsKeys, rulesInfo.keys);

    const sizeMismatch =
      rulesInfo.declaredSizes.length > 0 && !rulesInfo.declaredSizes.includes(tsKeys.length);

    if (missingInActual.length > 0 || extraInActual.length > 0 || sizeMismatch) {
      errors.push(
        `[DESFASE] ${mapping.iface} (${tsKeys.length} llaves) <-> ${mapping.rulesFn} (${rulesInfo.keys.length} llaves, size==${rulesInfo.declaredSizes.join('/') || 'hasOnly'}): ` +
          `faltan en rules=[${missingInActual.join(', ')}], sobran en rules=[${extraInActual.join(', ')}]`,
      );
    } else {
      passedContracts += 1;
      passedChecks += 1;
      const modeLabel = rulesInfo.usesHasOnly
        ? 'hasAll+hasOnly'
        : `size==${rulesInfo.declaredSizes.join('|')}+hasAll`;
      log(`  [OK] ${mapping.iface} <-> ${mapping.rulesFn} (${tsKeys.length} llaves, ${modeLabel})`);
    }
  }

  log('\n=== 2. Validación de listas blancas hasOnly([...]) en updates parciales ===');
  for (const check of PARTIAL_HASONLY_CHECKS) {
    totalChecks += 1;
    const content = readContract(check.file);
    const fields = extractTsInterfaceFields(content, check.iface);
    const ignore = new Set(check.ignoreClientFields ?? []);
    const tsKeySet = new Set((fields ?? []).map((f) => f.name).filter((k) => !ignore.has(k)));
    const fnBody = extractRulesFunctionBody(rulesContent, check.rulesFn);

    if (!fnBody) {
      errors.push(`No se encontró ${check.rulesFn} en firestore.rules`);
      continue;
    }
    const lists = extractInlineHasOnlyLists(fnBody);
    if (lists.length === 0) {
      errors.push(`No se encontraron llamadas hasOnly([...]) en ${check.rulesFn}`);
      continue;
    }
    let unknownFound = false;
    for (const list of lists) {
      const unknown = list.filter((k) => !tsKeySet.has(k));
      if (unknown.length > 0) {
        unknownFound = true;
        errors.push(
          `[DESFASE hasOnly] ${check.rulesFn} menciona llaves ausentes en ${check.iface}: [${unknown.join(', ')}]`,
        );
      }
    }
    if (!unknownFound) {
      passedChecks += 1;
      log(`  [OK] ${check.rulesFn}: ${lists.length} cláusula(s) hasOnly([...]) cubiertas por ${check.iface}`);
    }
  }

  log('\n=== 3. Paridad esOperativoSabupcProgramado (STBUPC) <-> clasificarOperativo (SABUPC) ===');
  const stbOpPath = path.join(stbupc, 'src', 'modules', 'inventario', 'domain', 'operativosInventarioUi.ts');
  const sabOpPath = path.join(sabupc, 'frontend', 'src', 'components', 'operativos', 'helpers.ts');

  if (!fs.existsSync(stbOpPath) || !fs.existsSync(sabOpPath)) {
    recordCheck(
      false,
      '',
      'Faltan archivos de clasificación de operativos programados en STBUPC o SABUPC.',
    );
  } else {
    const stbOp = fs.readFileSync(stbOpPath, 'utf8');
    const sabOp = fs.readFileSync(sabOpPath, 'utf8');

    const stbOk =
      /export\s+function\s+esOperativoSabupcProgramado\b/.test(stbOp) &&
      /recepcionAbierta/.test(stbOp) &&
      /inicioMs\s*>\s*ahoraMs/.test(stbOp);
    const sabOk =
      /export\s+function\s+clasificarOperativo\b/.test(sabOp) &&
      /!op\.recepcion_abierta/.test(sabOp) &&
      /inicioMs\s*>\s*referenciaMs/.test(sabOp) &&
      /['"]programados['"]/.test(sabOp);

    recordCheck(
      stbOk && sabOk,
      'Regla fecha+hora futura con recepción cerrada alineada entre STBUPC y SABUPC.',
      `[DESFASE OPERATIVOS] Paridad rota (STBUPC ok=${stbOk}, SABUPC ok=${sabOk}). Revisa esOperativoSabupcProgramado y clasificarOperativo.`,
    );
  }

  log('\n=== 4. Paridad QR (src/shared-contracts/qr.ts <-> frontend/src/lib/qrStbupc.ts) ===');
  const stbQrPath = path.join(stbupc, 'src', 'shared-contracts', 'qr.ts');
  const sabQrPath = path.join(sabupc, 'frontend', 'src', 'lib', 'qrStbupc.ts');

  if (!fs.existsSync(stbQrPath) || !fs.existsSync(sabQrPath)) {
    recordCheck(false, '', 'Faltan archivos de QR (qr.ts o qrStbupc.ts) en STBUPC o SABUPC.');
  } else {
    const stbQr = fs.readFileSync(stbQrPath, 'utf8');
    const sabQr = fs.readFileSync(sabQrPath, 'utf8');

    const checks = [
      { label: 'Host canónico stbupc-colima.web.app', re: /stbupc-colima\.web\.app/ },
      { label: 'Ruta /q/act/', re: /\/q\/act\// },
      { label: 'Prefijo legado STBUPC:ACT:v1', re: /STBUPC:ACT:v1/ },
      { label: 'Modos sal/con/ver', re: /'sal'[\s\S]*'con'[\s\S]*'ver'/ },
    ];

    for (const item of checks) {
      const inStb = item.re.test(stbQr);
      const inSab = item.re.test(sabQr);
      recordCheck(
        inStb && inSab,
        item.label,
        `[DESFASE QR] ${item.label}: STBUPC=${inStb}, SABUPC=${inSab}`,
      );
    }

    const maqInStb = /\/q\/maq\//.test(stbQr);
    const maqInSab = /\/q\/maq\//.test(sabQr);
    if (maqInStb && !maqInSab) {
      warnings.push(
        'Aviso QR: `/q/maq/` existe en STBUPC (qr.ts) pero aún no se detecta en SABUPC (qrStbupc.ts).',
      );
    } else if (maqInStb && maqInSab) {
      recordCheck(true, 'Ruta /q/maq/ presente en ambos repositorios.', '');
    }
  }

  log('\n=== 5. Campos médicos y de emergencia (usuario.ts, DatosMedicos y firestore.rules) ===');
  const CAMPOS_MEDICOS_OBLIGATORIOS = [
    'tipo_sangre',
    'alergias',
    'padecimientos_medicamentos',
    'contacto_emergencia_nombre',
    'contacto_emergencia_telefono',
  ];
  const CAMPO_MEDICO_OPCIONAL = 'contacto_emergencia_parentesco';
  const CAMPOS_MEDICOS_TODOS = [
    'tipo_sangre',
    'alergias',
    'padecimientos_medicamentos',
    'contacto_emergencia_nombre',
    'contacto_emergencia_parentesco',
    'contacto_emergencia_telefono',
  ];
  const CAMPOS_MEDICOS_CAMEL = [
    'tipoSangre',
    'alergias',
    'padecimientosMedicamentos',
    'contactoEmergenciaNombre',
    'contactoEmergenciaParentesco',
    'contactoEmergenciaTelefono',
  ];

  const usuarioContract = readContract('usuario.ts');
  const usuarioRawFields = new Set((extractTsInterfaceFields(usuarioContract, 'UsuarioRaw') ?? []).map((f) => f.name));
  const missingInUsuarioRaw = CAMPOS_MEDICOS_TODOS.filter((k) => !usuarioRawFields.has(k));
  recordCheck(
    missingInUsuarioRaw.length === 0,
    'UsuarioRaw (usuario.ts) contiene los 6 campos médicos/emergencia.',
    `[DESFASE MÉDICO] Faltan en UsuarioRaw: [${missingInUsuarioRaw.join(', ')}]`,
  );

  const usuarioNormFields = new Set(
    (extractTsInterfaceFields(usuarioContract, 'UsuarioNormalizado') ?? []).map((f) => f.name),
  );
  const missingInUsuarioNorm = CAMPOS_MEDICOS_CAMEL.filter((k) => !usuarioNormFields.has(k));
  recordCheck(
    missingInUsuarioNorm.length === 0,
    'UsuarioNormalizado (usuario.ts) contiene los 6 equivalentes camelCase.',
    `[DESFASE MÉDICO] Faltan en UsuarioNormalizado: [${missingInUsuarioNorm.join(', ')}]`,
  );

  const sabTypesPath = path.join(sabupc, 'frontend', 'src', 'types', 'index.ts');
  if (!fs.existsSync(sabTypesPath)) {
    recordCheck(false, '', 'Falta frontend/src/types/index.ts en SABUPC.');
  } else {
    const sabTypes = fs.readFileSync(sabTypesPath, 'utf8');
    const datosMedicosFields = new Set(
      (extractTsInterfaceFields(sabTypes, 'DatosMedicos') ?? []).map((f) => f.name),
    );
    const missingInDatosMedicos = CAMPOS_MEDICOS_TODOS.filter((k) => !datosMedicosFields.has(k));
    recordCheck(
      missingInDatosMedicos.length === 0,
      'DatosMedicos (SABUPC types/index.ts) contiene los 6 campos médicos/emergencia.',
      `[DESFASE MÉDICO] Faltan en DatosMedicos (SABUPC): [${missingInDatosMedicos.join(', ')}]`,
    );
  }

  const fnBaseBody = extractRulesFunctionBody(rulesContent, 'camposUsuarioBase');
  const keysBase = new Set(fnBaseBody ? parseQuotedList(fnBaseBody) : []);
  const missingInBase = CAMPOS_MEDICOS_OBLIGATORIOS.filter((k) => !keysBase.has(k));
  recordCheck(
    fnBaseBody !== null && missingInBase.length === 0,
    'camposUsuarioBase() incluye los 5 campos médicos obligatorios.',
    `[DESFASE MÉDICO] Faltan en camposUsuarioBase(): [${missingInBase.join(', ')}]`,
  );

  const fnOpcBody = extractRulesFunctionBody(rulesContent, 'camposUsuarioOpcionales');
  const keysOpc = new Set(fnOpcBody ? parseQuotedList(fnOpcBody) : []);
  recordCheck(
    fnOpcBody !== null && keysOpc.has(CAMPO_MEDICO_OPCIONAL),
    `camposUsuarioOpcionales() incluye '${CAMPO_MEDICO_OPCIONAL}'.`,
    `[DESFASE MÉDICO] Falta '${CAMPO_MEDICO_OPCIONAL}' en camposUsuarioOpcionales().`,
  );

  const fnEditPendBody = extractRulesFunctionBody(rulesContent, 'camposEditablesPorDuenoPendiente');
  const keysEditPend = new Set(fnEditPendBody ? parseQuotedList(fnEditPendBody) : []);
  const missingInEditPend = CAMPOS_MEDICOS_TODOS.filter((k) => !keysEditPend.has(k));
  recordCheck(
    fnEditPendBody !== null && missingInEditPend.length === 0,
    'camposEditablesPorDuenoPendiente() incluye los 6 campos médicos/emergencia.',
    `[DESFASE MÉDICO] Faltan en camposEditablesPorDuenoPendiente(): [${missingInEditPend.join(', ')}]`,
  );

  const fnEditActBody = extractRulesFunctionBody(rulesContent, 'camposEditablesPorDuenoActivo');
  const keysEditAct = new Set(fnEditActBody ? parseQuotedList(fnEditActBody) : []);
  const missingInEditAct = CAMPOS_MEDICOS_TODOS.filter((k) => !keysEditAct.has(k));
  recordCheck(
    fnEditActBody !== null && missingInEditAct.length === 0,
    'camposEditablesPorDuenoActivo() incluye los 6 campos médicos/emergencia.',
    `[DESFASE MÉDICO] Faltan en camposEditablesPorDuenoActivo(): [${missingInEditAct.join(', ')}]`,
  );

  const fnUsuarioValidoBody = extractRulesFunctionBody(rulesContent, 'esUsuarioValido');
  const cotasFaltantes = [];
  if (!fnUsuarioValidoBody) {
    cotasFaltantes.push('función esUsuarioValido ausente');
  } else {
    const cotasChecks = [
      {
        label: 'tipo_sangre catálogo ABO/Rh',
        re: /d\.tipo_sangre\s+in\s+\['O\+',\s*'O-',\s*'A\+',\s*'A-',\s*'B\+',\s*'B-',\s*'AB\+',\s*'AB-'\]/,
      },
      { label: 'alergias <= 300', re: /cadenaMax\(\s*d\.alergias\s*,\s*300\s*\)/ },
      {
        label: 'padecimientos_medicamentos <= 500',
        re: /cadenaMax\(\s*d\.padecimientos_medicamentos\s*,\s*500\s*\)/,
      },
      {
        label: 'contacto_emergencia_nombre 1..120',
        re: /cadena\(\s*d\.contacto_emergencia_nombre\s*,\s*1\s*,\s*120\s*\)/,
      },
      {
        label: 'contacto_emergencia_telefono 1..20',
        re: /cadena\(\s*d\.contacto_emergencia_telefono\s*,\s*1\s*,\s*20\s*\)/,
      },
      {
        label: 'contacto_emergencia_parentesco opcional <= 60',
        re: /'contacto_emergencia_parentesco'\s+in\s+d[\s\S]*?cadenaMax\(\s*d\.contacto_emergencia_parentesco\s*,\s*60\s*\)/,
      },
    ];
    for (const c of cotasChecks) {
      if (!c.re.test(fnUsuarioValidoBody)) cotasFaltantes.push(c.label);
    }
  }
  recordCheck(
    cotasFaltantes.length === 0,
    'esUsuarioValido() valida las 6 cotas de campos médicos/emergencia.',
    `[DESFASE MÉDICO] Cotas faltantes en esUsuarioValido(): [${cotasFaltantes.join(', ')}]`,
  );

  const fnPerfilOpBody = extractRulesFunctionBody(rulesContent, 'esPerfilOperativoValido');
  const keysPerfilOp = new Set(fnPerfilOpBody ? parseQuotedList(fnPerfilOpBody) : []);
  const medicosEnPerfilOp = CAMPOS_MEDICOS_TODOS.filter((k) => keysPerfilOp.has(k));
  recordCheck(
    fnPerfilOpBody !== null && medicosEnPerfilOp.length === 0,
    'esPerfilOperativoValido() expone 0 campos médicos (minimización LGPDPPSO).',
    `[DESFASE LGPDPPSO] esPerfilOperativoValido() expone campos médicos: [${medicosEnPerfilOp.join(', ')}]`,
  );

  log('\n=== 6. Contrato QR credencial_bupc v1 (qr.ts <-> asistenciasService.ts) ===');
  const qrContract = readContract('qr.ts');
  const payloadCredBody = extractTsInterfaceBody(qrContract, 'PayloadQrCredencial');
  const payloadCredOk =
    payloadCredBody !== null &&
    /\bv\s*:\s*1\b/.test(payloadCredBody) &&
    /\btipo\s*:\s*['"]credencial_bupc['"]/.test(payloadCredBody) &&
    /\buid\s*:\s*string\b/.test(payloadCredBody) &&
    /\bcuenta\s*:\s*string\b/.test(payloadCredBody) &&
    /\bqr\s*:\s*string\b/.test(payloadCredBody);
  recordCheck(
    payloadCredOk,
    "PayloadQrCredencial (qr.ts) define v: 1, tipo: 'credencial_bupc', uid, cuenta y qr.",
    '[DESFASE QR CREDENCIAL] PayloadQrCredencial no cumple v: 1, tipo: credencial_bupc, uid, cuenta, qr.',
  );

  const construirCredBody = extractTsFunctionBody(qrContract, 'construirPayloadQrCredencial');
  const construirCredOk =
    construirCredBody !== null &&
    /\bv\s*:\s*1\b/.test(construirCredBody) &&
    /\btipo\s*:\s*['"]credencial_bupc['"]/.test(construirCredBody) &&
    /\|\|\s*uidLimpio\b/.test(construirCredBody);
  recordCheck(
    construirCredOk,
    'construirPayloadQrCredencial (qr.ts) emite v: 1 / credencial_bupc con respaldo qr || uid.',
    '[DESFASE QR CREDENCIAL] construirPayloadQrCredencial sin contrato v1 o sin respaldo qr || uid.',
  );

  const parsearUnivBody = extractTsFunctionBody(qrContract, 'parsearQrUniversal');
  const parsearUnivOk =
    parsearUnivBody !== null &&
    /\.v\s*===\s*1\b/.test(parsearUnivBody) &&
    /\.tipo\s*===\s*['"]credencial_bupc['"]/.test(parsearUnivBody);
  recordCheck(
    parsearUnivOk,
    "parsearQrUniversal (qr.ts) valida v === 1 y tipo === 'credencial_bupc'.",
    '[DESFASE QR CREDENCIAL] parsearQrUniversal no valida v === 1 y tipo === credencial_bupc.',
  );

  const sabAsistPath = path.join(sabupc, 'frontend', 'src', 'services', 'asistenciasService.ts');
  if (!fs.existsSync(sabAsistPath)) {
    recordCheck(false, '', 'Falta frontend/src/services/asistenciasService.ts en SABUPC.');
  } else {
    const sabAsist = fs.readFileSync(sabAsistPath, 'utf8');
    const parsearEscBody = extractTsFunctionBody(sabAsist, 'parsearQrEscaneado');
    const parsearEscOk =
      parsearEscBody !== null &&
      /data\.tipo\s*===\s*['"]credencial_bupc['"]/.test(parsearEscBody) &&
      /typeof\s+data\.uid\s*===\s*['"]string['"]/.test(parsearEscBody) &&
      /typeof\s+data\.qr\s*===\s*['"]string['"]/.test(parsearEscBody) &&
      /data\.cuenta/.test(parsearEscBody);
    recordCheck(
      parsearEscOk,
      "parsearQrEscaneado (SABUPC asistenciasService.ts) maneja 'credencial_bupc' (uid, cuenta, qr).",
      '[DESFASE QR CREDENCIAL] parsearQrEscaneado en SABUPC no maneja credencial_bupc completo.',
    );
  }

  const strictFailed = cliArgs.strict && warnings.length > 0;
  const failed = errors.length > 0 || strictFailed;

  if (cliArgs.json) {
    console.log(
      JSON.stringify(
        {
          status: failed ? 'fail' : 'pass',
          passed: passedChecks,
          warnings,
          errors,
          collectionsVerified: passedContracts,
          totalChecks,
        },
        null,
        2,
      ),
    );
    process.exit(failed ? 1 : 0);
  }

  log('\n=== Resumen ===');
  log(`Contratos de colección verificados: ${passedContracts}/${CONTRACT_MAPPINGS.length}`);
  log(`Verificaciones totales: ${passedChecks}/${totalChecks}`);
  if (warnings.length > 0) {
    for (const w of warnings) console.log(`[WARN] ${w}`);
  }
  if (errors.length > 0) {
    for (const e of errors) console.error(`[FAIL] ${e}`);
    process.exit(1);
  }
  if (strictFailed) {
    console.error(`[FAIL] Modo --strict activado: se detectaron ${warnings.length} advertencia(s).`);
    process.exit(1);
  }
  log(
    `[PASS] Sincronía de contratos BUPC verificada sin errores (${passedChecks}/${totalChecks} verificaciones).`,
  );
  process.exit(0);
}

main();
