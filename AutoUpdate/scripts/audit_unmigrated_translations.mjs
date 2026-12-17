import fs from 'node:fs';
import path from 'node:path';
import { jsonNames, moduleKey, readJson, writeJson } from './migration_common.mjs';

const argv = process.argv.slice(2);
const arg = name => argv[argv.indexOf(name) + 1];
const newRoot = path.resolve(arg('--new-root'));
const baselineDir = path.resolve(arg('--baseline-dir'));
const translatorRoot = path.join(newRoot, 'translator');
const reportsDir = path.join(translatorRoot, 'reports');
const translatedDir = path.join(translatorRoot, 'translated_json');
const unmatchedPath = path.join(reportsDir, 'old_unmatched.json');

const unmatched = readJson(unmatchedPath).rows || [];
const oldDocs = new Map(jsonNames(baselineDir).map(name => [name, readJson(path.join(baselineDir, name))]));
const newDocs = new Map(jsonNames(translatedDir).map(name => [moduleKey(name), readJson(path.join(translatedDir, name))]));
const newByModuleAndOriginal = new Map();

for (const [module, document] of newDocs) {
  const byOriginal = new Map();
  for (const row of document.rows || []) {
    if (!byOriginal.has(row.original)) byOriginal.set(row.original, []);
    byOriginal.get(row.original).push(row);
  }
  newByModuleAndOriginal.set(module, byOriginal);
}

const completed = [];
for (const record of unmatched) {
  const document = oldDocs.get(record.file);
  const row = document?.rows?.[record.rowIndex];
  if (!row || row.id !== record.id) throw new Error(`Old unmatched row lookup failed: ${record.id}`);
  if (typeof row.translation === 'string' && row.translation.trim()) completed.push(row);
}

const represented = [];
const recoverable = [];
const ambiguousExact = [];
const changedOrRemoved = [];
for (const oldRow of completed) {
  const candidates = newByModuleAndOriginal.get(moduleKey(oldRow.file))?.get(oldRow.original) || [];
  const sameTranslation = candidates.filter(row => row.translation === oldRow.translation && row.translation.trim());
  const blank = candidates.filter(row => row.shouldTranslate === true && !(typeof row.translation === 'string' && row.translation.trim()));
  const detail = {
    oldId: oldRow.id,
    file: oldRow.file,
    original: oldRow.original,
    translation: oldRow.translation,
    translationStatus: oldRow.translationStatus || '',
    exactNewIds: candidates.map(row => row.id),
  };
  if (sameTranslation.length) represented.push(detail);
  else if (blank.length === 1 && candidates.length === 1) recoverable.push(detail);
  else if (blank.length) ambiguousExact.push(detail);
  else changedOrRemoved.push(detail);
}

const report = {
  generatedAt: new Date().toISOString(),
  allRecoverableTranslationsMigrated: recoverable.length === 0,
  oldUnmatchedRows: unmatched.length,
  completedOldTranslations: completed.length,
  exactTranslationAlreadyRepresented: represented.length,
  recoverableExactTranslationsUnresolved: recoverable.length,
  ambiguousExactContextTranslations: ambiguousExact.length,
  changedOrRemovedTranslations: changedOrRemoved.length,
  represented,
  recoverable,
  ambiguousExact,
  changedOrRemoved,
};
writeJson(path.join(reportsDir, 'final_unmigrated_translations.json'), report);
console.log(JSON.stringify({
  allRecoverableTranslationsMigrated: report.allRecoverableTranslationsMigrated,
  oldUnmatchedRows: report.oldUnmatchedRows,
  completedOldTranslations: report.completedOldTranslations,
  exactTranslationAlreadyRepresented: report.exactTranslationAlreadyRepresented,
  recoverableExactTranslationsUnresolved: report.recoverableExactTranslationsUnresolved,
  ambiguousExactContextTranslations: report.ambiguousExactContextTranslations,
  changedOrRemovedTranslations: report.changedOrRemovedTranslations,
}, null, 2));
if (recoverable.length) throw new Error(`${recoverable.length} exact translated records remain recoverable but unmigrated`);
