#!/usr/bin/env node
/**
 * build-rules.mjs — Ensamblador determinista sin dependencias para firestore.rules
 *
 * Modos:
 *   node scripts/build-rules.mjs          -> genera firestore.rules desde rules/*.rules (LF)
 *   node scripts/build-rules.mjs --check  -> falla (exit 1) si firestore.rules difiere de rules/*.rules
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(REPO_ROOT, 'rules');
const OUTPUT_FILE = path.join(REPO_ROOT, 'firestore.rules');

const GENERATED_HEADER = [
  '// Archivo generado automaticamente por scripts/build-rules.mjs (NO editar directamente).',
  '// Fuente canonica editable: rules/*.rules (regenerar con `npm run rules:build` en firestore-tests/).',
  '// Ecosistema BUPC (S.A.B.U.P.C. + S.T.B.U.P.C.) - Proyecto Firebase: sabupc-colima.',
].join('\n');

function normalizeLf(text) {
  return text.replace(/\r\n/g, '\n');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Elimina comentarios // y /* ... *\/ respetando cadenas con comillas simples/dobles
 * y secuencias escapadas, recorta indentacion/espacios al inicio y final de cada linea
 * y omite lineas vacias preservando los saltos de linea entre sentencias.
 */
function compactRules(source) {
  let stripped = '';
  let i = 0;
  const len = source.length;
  let quote = null;

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (quote !== null) {
      stripped += ch;
      if (ch === '\\' && i + 1 < len) {
        stripped += next;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      stripped += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      let hadNewline = false;
      while (i < len) {
        if (source[i] === '*' && i + 1 < len && source[i + 1] === '/') {
          i += 2;
          break;
        }
        if (source[i] === '\n') {
          hadNewline = true;
        }
        i += 1;
      }
      stripped += hadNewline ? '\n' : ' ';
      continue;
    }

    stripped += ch;
    i += 1;
  }

  const lines = stripped
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return `${GENERATED_HEADER}\n${lines.join('\n')}\n`;
}

function loadPartials() {
  if (!fs.existsSync(RULES_DIR) || !fs.statSync(RULES_DIR).isDirectory()) {
    throw new Error(`No existe el directorio de parciales: ${RULES_DIR}`);
  }

  const files = fs
    .readdirSync(RULES_DIR)
    .filter((name) => name.endsWith('.rules'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (files.length === 0) {
    throw new Error(`No se encontraron archivos *.rules en ${RULES_DIR}`);
  }

  const parts = [];
  for (const name of files) {
    const fullPath = path.join(RULES_DIR, name);
    let content = normalizeLf(fs.readFileSync(fullPath, 'utf8'));
    if (content.length > 0 && !content.endsWith('\n')) {
      content += '\n';
    }
    parts.push({ name, content, lines: content ? content.split('\n').length - 1 : 0 });
  }

  const combined = parts.map((p) => p.content).join('');
  return { parts, combined };
}

function findFirstDiffLine(expected, actual) {
  const expLines = expected.split('\n');
  const actLines = actual.split('\n');
  const max = Math.max(expLines.length, actLines.length);
  for (let i = 0; i < max; i += 1) {
    if (expLines[i] !== actLines[i]) {
      return {
        line: i + 1,
        expected: expLines[i] ?? '<EOF>',
        actual: actLines[i] ?? '<EOF>',
      };
    }
  }
  return null;
}

function main() {
  const args = new Set(process.argv.slice(2));
  const checkOnly = args.has('--check');

  const { parts, combined: rawCombined } = loadPartials();
  const combined = compactRules(rawCombined);
  const totalLines = combined ? combined.split('\n').length - 1 : 0;
  const totalBytes = Buffer.byteLength(combined, 'utf8');
  const expectedHash = sha256(combined);

  if (checkOnly) {
    if (!fs.existsSync(OUTPUT_FILE)) {
      console.error(`[FAIL] No existe ${OUTPUT_FILE}. Ejecuta rules:build.`);
      process.exit(1);
    }

    const current = normalizeLf(fs.readFileSync(OUTPUT_FILE, 'utf8'));
    const actualHash = sha256(current);

    if (current !== combined) {
      const diff = findFirstDiffLine(combined, current);
      console.error('[FAIL] firestore.rules no coincide con rules/*.rules.');
      console.error(`  Esperado (rules/*.rules): sha256=${expectedHash}`);
      console.error(`  Actual (firestore.rules): sha256=${actualHash}`);
      if (diff) {
        console.error(`  Primera diferencia en línea ${diff.line}:`);
        console.error(`    esperado: ${diff.expected}`);
        console.error(`    actual:   ${diff.actual}`);
      }
      console.error('  Ejecuta: node scripts/build-rules.mjs');
      process.exit(1);
    }

    console.log(
      `[OK] rules:check verificado (${parts.length} parciales, ${totalLines} líneas, ${totalBytes} bytes, sha256=${expectedHash.slice(0, 12)}).`,
    );
    process.exit(0);
  }

  fs.writeFileSync(OUTPUT_FILE, combined, 'utf8');
  console.log(
    `[OK] firestore.rules generado desde ${parts.length} parciales (${totalLines} líneas, ${totalBytes} bytes, sha256=${expectedHash.slice(0, 12)}).`,
  );
}

try {
  main();
} catch (err) {
  console.error(`[ERROR] build-rules.mjs: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
