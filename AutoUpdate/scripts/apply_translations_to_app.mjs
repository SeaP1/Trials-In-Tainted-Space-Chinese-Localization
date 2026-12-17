import fs from 'node:fs';
import path from 'node:path';
import { DIR, TRANSLATED, EXTRACTED, enabled, option, jsonFiles, sourceFor, sha1, parseJs, structureIssues, writeJson, rowUnits, approvedTranslationStatus } from './pipeline.mjs';
import { buildRuntimeCnHelpers, wrapCombatPronounDisplayCalls } from './cn_runtime_helpers.mjs';

const output = path.join(DIR, 'translated_app');
const prepared = [];
const report = { generatedAt: new Date().toISOString(), files: [] };
const selectedFile = option('--file', '');
const summaryPath = path.join(DIR, 'apply_translations_summary.json');
const glossaryDir = path.join(DIR, 'glossary');
const localizedGlossaryPath = (localizedName, legacyName) => {
  const localized = path.join(glossaryDir, localizedName);
  return fs.existsSync(localized) ? localized : path.join(glossaryDir, legacyName);
};
const runtimeMappingPath = localizedGlossaryPath('mapping_en_zh.json', 'mapping.json');
const runtimeStructurePath = localizedGlossaryPath('mapping_struction_en_zh.json', 'mapping_struction.json');
const cnFunctionMappingPath = path.join(glossaryDir, 'mapping_cnfunction.json');
const glossaryPath = localizedGlossaryPath('glossary_en_zh.json', 'glossary.json');
const internalDisplayContexts = new Map([
  ['assignment.short', 'short'],
  ['assignment.storageName', 'storageName'],
  ['property.storageName', 'storageName'],
  ['assignment.longName', 'longName'],
  ['property.longName', 'longName'],
  ['assignment.attackNoun', 'attackNoun'],
  ['property.attackNoun', 'attackNoun'],
  ['assignment.locationName', 'locationName'],
  ['property.locationName', 'locationName'],
]);
const classificationContexts = new Map([
  ['assignment.description', 'description'],
  ['property.description', 'description'],
]);

function collectFieldMappings(documents, contexts) {
  const fields = new Map();
  for (const document of documents) {
    for (const row of document.rows || []) {
      const field = contexts.get(row.context);
      if (!field || !enabled(row) || !approvedTranslationStatus(row)) continue;
      if (typeof row.original !== 'string' || typeof row.translation !== 'string' || !row.original || !row.translation || row.original === row.translation) continue;
      if (!fields.has(field)) fields.set(field, new Map());
      const byOriginal = fields.get(field);
      const key = row.original.toLowerCase();
      if (!byOriginal.has(key)) byOriginal.set(key, { original: row.original, translations: new Map() });
      const entry = byOriginal.get(key);
      entry.translations.set(row.translation, (entry.translations.get(row.translation) || 0) + 1);
    }
  }
  return Object.fromEntries([...fields].map(([field, entries]) => [field, [...entries.values()].map(entry => {
    const translations = [...entry.translations].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return { original: entry.original, translation: translations[0][0], translations: translations.map(([translation]) => translation) };
  })]));
}

function fieldReverseData(fieldMappings, includeAmbiguous = false) {
  return Object.fromEntries(Object.entries(fieldMappings).map(([field, entries]) => {
    const candidates = new Map();
    for (const entry of entries) {
      for (const translation of entry.translations) {
        const key = translation.toLowerCase();
        if (!candidates.has(key)) candidates.set(key, new Set());
        candidates.get(key).add(entry.original);
      }
    }
    return [field, Object.fromEntries([...candidates]
      .filter(([, originals]) => includeAmbiguous || originals.size === 1)
      .map(([translation, originals]) => [translation, [...originals][0]]))];
  }));
}

function collectRuntimeMappings(value, result = []) {
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (entry && typeof entry.original === 'string' && typeof entry.translation === 'string' && entry.translation) {
        const placeholders = Array.isArray(entry.placeholders) ? entry.placeholders : [entry.placeholder || ''];
        for (const placeholder of placeholders) result.push({ original: entry.original, translation: entry.translation, matchMode: entry.matchMode || 'exact', placeholder });
      } else collectRuntimeMappings(entry, result);
    }
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) collectRuntimeMappings(child, result);
  }
  return result;
}

function collectScopedDisplayExact(document, ranges) {
  const candidates = new Map();
  for (const row of document.rows || []) {
    if (!ranges.some(([start, end]) => row.line >= start && row.line <= end)) continue;
    if (!String(row.translationStatus || '').startsWith('manual_')) continue;
    if (typeof row.original !== 'string' || typeof row.translation !== 'string' || !row.original || !row.translation) continue;
    if (!candidates.has(row.original)) candidates.set(row.original, new Set());
    candidates.get(row.original).add(row.translation);
  }
  return [...candidates]
    .filter(([, translations]) => translations.size === 1)
    .map(([original, translations]) => [original, [...translations][0]]);
}

function installTavrosNippleColorDisplay(source, file) {
  if (!/^content_tavros\.[\da-f]+\.js$/i.test(file)) return source;
  const from = 'sera.nippleColor +\n              "乳头，在"';
  if (source.split(from).length - 1 !== 1) throw Error('Sera nipple color display anchor mismatch');
  return source.replace(from, 'window.__titsCnColor(sera.nippleColor) +\n              "乳头，在"');
}

function installRuntimeDisplayMapping(source, file, document, internalFieldMappings, classificationFieldMappings) {
  if (!/^main\.[\da-f]+\.js$/i.test(file) || !fs.existsSync(runtimeMappingPath)) return source;
  const mappingDocument = JSON.parse(fs.readFileSync(runtimeMappingPath, 'utf8'));
  const mappings = collectRuntimeMappings(mappingDocument);
  const structureDocument = fs.existsSync(runtimeStructurePath)
    ? JSON.parse(fs.readFileSync(runtimeStructurePath, 'utf8'))
    : { runtimeTemplates: [], functionMappings: {} };
  const cnFunctionDocument = fs.existsSync(cnFunctionMappingPath)
    ? JSON.parse(fs.readFileSync(cnFunctionMappingPath, 'utf8'))
    : {};
  const runtimeTemplates = Array.isArray(structureDocument.runtimeTemplates) ? structureDocument.runtimeTemplates : [];
  const functionMappings = cnFunctionDocument.functionMappings && typeof cnFunctionDocument.functionMappings === 'object'
    ? cnFunctionDocument.functionMappings
    : {};
  const descriptorMappings = cnFunctionDocument.descriptorMappings && typeof cnFunctionDocument.descriptorMappings === 'object'
    ? cnFunctionDocument.descriptorMappings
    : {};
  const descriptorCompounds = Array.isArray(cnFunctionDocument.descriptorCompounds)
    ? cnFunctionDocument.descriptorCompounds
    : [];
  const descriptorComponents = Array.isArray(cnFunctionDocument.descriptorComponents)
    ? cnFunctionDocument.descriptorComponents
    : [];
  const placeholderDescriptors = cnFunctionDocument.placeholderDescriptors && typeof cnFunctionDocument.placeholderDescriptors === 'object'
    ? cnFunctionDocument.placeholderDescriptors
    : {};
  const occupationMappings = Array.isArray(cnFunctionDocument.cnOccupation) ? cnFunctionDocument.cnOccupation : [];
  const raceMappings = Array.isArray(cnFunctionDocument.cnRace) ? cnFunctionDocument.cnRace : [];
  const raceCuteMappings = Array.isArray(cnFunctionDocument.cnRaceCute) ? cnFunctionDocument.cnRaceCute : [];
  const colorMappings = [
    ...(Array.isArray(functionMappings.fluidColor) ? functionMappings.fluidColor : []),
    ...(Array.isArray(cnFunctionDocument.cnColor) ? cnFunctionDocument.cnColor : []),
  ];
  const skinMappings = Array.isArray(cnFunctionDocument.cnSkin) ? cnFunctionDocument.cnSkin : [];
  const cupMappings = Array.isArray(cnFunctionDocument.cnCup) ? cnFunctionDocument.cnCup : [];
  const itemRarityMappings = Array.isArray(cnFunctionDocument.cnItemRarity) ? cnFunctionDocument.cnItemRarity : [];
  const statLabelMappings = Array.isArray(cnFunctionDocument.cnStatLabel) ? cnFunctionDocument.cnStatLabel : [];
  const statTooltipMappings = Array.isArray(cnFunctionDocument.cnStatTooltip) ? cnFunctionDocument.cnStatTooltip : [];
  const lightsStateMappings = Array.isArray(cnFunctionDocument.cnLightsState) ? cnFunctionDocument.cnLightsState : [];
  const virginityPartMappings = Array.isArray(cnFunctionDocument.cnVirginityPart) ? cnFunctionDocument.cnVirginityPart : [];
  const locationMappings = Array.isArray(cnFunctionDocument.cnLocation) ? cnFunctionDocument.cnLocation : [];
  const shipAttackVerbMappings = Array.isArray(cnFunctionDocument.cnShipAttackVerb) ? cnFunctionDocument.cnShipAttackVerb : [];
  const itemFlagMappings = Array.isArray(cnFunctionDocument.cnItemFlagName) ? cnFunctionDocument.cnItemFlagName : [];
  const itemTypeMappings = Array.isArray(cnFunctionDocument.cnItemType) ? cnFunctionDocument.cnItemType : [];
  const insecticiderFlavors = Array.isArray(cnFunctionDocument.cnInsecticiderFlavor) ? cnFunctionDocument.cnInsecticiderFlavor.map(e => [e.original,e.translation]) : [];
  const colorationValues = Array.isArray(cnFunctionDocument.cnColoration) ? cnFunctionDocument.cnColoration.map(e => [e.original,e.translation]) : [];
  const codexConfiguredExact = mappings.filter(entry => entry.matchMode === 'codexExact');
  const codexPhrases = mappings
    .filter(entry => entry.matchMode === 'codexPhrase' || entry.matchMode === 'codexExact')
    .sort((a, b) => b.original.length - a.original.length);
  const codexDisplayExact = [...new Map([
    ...collectScopedDisplayExact(document, [
    [601220, 605110],
    [611390, 622100],
    ]),
    ...codexConfiguredExact.map(entry => [entry.original, entry.translation]),
  ])];
  const glossaryDocument = fs.existsSync(glossaryPath) ? JSON.parse(fs.readFileSync(glossaryPath, 'utf8')) : {};
  const collectDisplayPairs = (entries) => {
    const pairs = [];
    if (!Array.isArray(entries)) return pairs;
    for (const entry of entries) {
      if (!entry || typeof entry.original !== 'string' || typeof entry.translation !== 'string' || !entry.translation) continue;
      const originals = entry.original.split(' / ');
      const translations = entry.translation.split(' / ');
      if (translations.length === originals.length) {
        for (let index = 0; index < originals.length; index++) pairs.push([originals[index], translations[index]]);
      } else {
        for (const original of originals) pairs.push([original, entry.translation]);
      }
    }
    return pairs;
  };
  const collectDisplayPairsDeep = (node) => {
    if (Array.isArray(node)) return collectDisplayPairs(node);
    if (!node || typeof node !== 'object') return [];
    return Object.values(node).flatMap(collectDisplayPairsDeep);
  };
  const occupationDisplayExact = collectDisplayPairs(occupationMappings);
  const raceDisplayExact = [
    ...collectDisplayPairs(glossaryDocument?.['Universe, Lore & Mechanics']?.Races),
    ...collectDisplayPairs(glossaryDocument?.['Game & Engine Mechanics']?.['Racial Score']),
    ...collectDisplayPairs(raceMappings),
  ];
  const raceCuteDisplayExact = collectDisplayPairs(raceCuteMappings);
  const colorDisplayExact = collectDisplayPairs(colorMappings);
  const skinDisplayExact = collectDisplayPairs(skinMappings);
  const cupDisplayExact = collectDisplayPairs(cupMappings);
  const itemRarityDisplayExact = collectDisplayPairs(itemRarityMappings);
  const statLabelDisplayExact = collectDisplayPairs(statLabelMappings);
  const statTooltipDisplayExact = collectDisplayPairs(statTooltipMappings);
  const lightsStateDisplayExact = collectDisplayPairs(lightsStateMappings);
  const virginityPartDisplayExact = collectDisplayPairs(virginityPartMappings);
  const itemFlagDisplayExact = collectDisplayPairs(itemFlagMappings);
  const locationDisplayMap = new Map();
  for (const pair of [
    ...collectDisplayPairsDeep(glossaryDocument?.Locations),
    ...collectDisplayPairsDeep(mappingDocument?.Locations),
    ...collectDisplayPairs(locationMappings),
  ]) locationDisplayMap.set(String(pair[0]).toLowerCase(), pair);
  const locationDisplayExact = [...locationDisplayMap.values()];
  const combatPronounDisplayExact = Object.fromEntries(
    Object.entries(cnFunctionDocument.cnGetCombatPronoun || {})
      .map(([selector, entries]) => [selector, collectDisplayPairs(entries)]),
  );
  const perkEntries = glossaryDocument?.['Game & Engine Mechanics']?.Perks;
  const perkDisplayExact = Array.isArray(perkEntries)
    ? perkEntries
      .filter(entry => entry && typeof entry.original === 'string' && typeof entry.translation === 'string' && entry.translation)
      .map(entry => [entry.original, entry.translation])
    : [];
  const shipEntries = glossaryDocument?.Locations?.Ships;
  const shipDisplayExact = [];
  if (Array.isArray(shipEntries)) {
    for (const entry of shipEntries) {
      if (!entry || typeof entry.original !== 'string' || typeof entry.translation !== 'string' || !entry.translation) continue;
      const originals = entry.original.split(' / ');
      const translations = entry.translation.split(' / ');
      if (originals.length === translations.length) {
        for (let index = 0; index < originals.length; index++) shipDisplayExact.push([originals[index], translations[index]]);
      } else shipDisplayExact.push([entry.original, entry.translation]);
    }
  }
  const exact = mappings.filter(entry => entry.matchMode === 'exact');
  const values = mappings.filter(entry => entry.matchMode === 'value');
  const beforeChinese = mappings.filter(entry => entry.matchMode === 'beforeChinese');
  const possessiveSuffixes = mappings.filter(entry => entry.matchMode === 'possessiveSuffix');
  const phrases = mappings
    .filter(entry => entry.matchMode === 'phrase' || entry.matchMode === 'component')
    .sort((a, b) => b.original.length - a.original.length);
  const internalFlat = Object.values(internalFieldMappings).flat();
  const internalExactMap = new Map();
  for (const entry of internalFlat) if (!internalExactMap.has(entry.original.toLowerCase())) internalExactMap.set(entry.original.toLowerCase(), entry.translation);
  const internalExact = [...internalExactMap];
  const internalPhraseAlternation = internalExact
    .filter(([original]) => original.length > 1)
    .sort((a, b) => b[0].length - a[0].length)
    .map(([original]) => original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const classificationReverse = fieldReverseData(classificationFieldMappings, true);
  const protectedRuntimeHelper = buildRuntimeCnHelpers({
    internalFieldMappings,
    classificationReverse,
    descriptorMappings,
    shipAttackVerbMappings,
    descriptorCompounds,
    descriptorComponents,
    placeholderDescriptors,
    values,
    functionMappings,
    exact,
    internalExact,
    internalPhraseAlternation,
    runtimeTemplates,
    phrases,
    beforeChinese,
    possessiveSuffixes,
    codexDisplayExact,
    codexPhrases,
    perkDisplayExact,
    shipDisplayExact,
    locationDisplayExact,
    occupationDisplayExact,
    raceDisplayExact,
    raceCuteDisplayExact,
    colorDisplayExact,
    skinDisplayExact,
    cupDisplayExact,
    itemRarityDisplayExact,
    statLabelDisplayExact,
    statTooltipDisplayExact,
    lightsStateDisplayExact,
    virginityPartDisplayExact,
    combatPronounDisplayExact,
    itemFlagDisplayExact,
    itemTypeDisplayExact: itemTypeMappings.map(e => [e.original,e.translation]),
    insecticiderFlavors,
    colorationValues,
  });
  const itemPageStart = source.indexOf('            "Item Mechanics": {');
  const itemPageEnd = source.indexOf('                T.dI.viewedEntry("Item Mechanics");', itemPageStart);
  if (itemPageStart < 0 || itemPageEnd < 0) throw Error('Item Mechanics page not found');
  let itemPage = source.slice(itemPageStart, itemPageEnd);
  const itemPagePairs = [
    ['var i = L.G.DamageFlagNames[n];', 'var i = window.__titsCnItemFlagName(L.G.DamageFlagNames[n]);'],
    ['var f = L.G.DamageFlagNames[h];', 'var f = window.__titsCnItemFlagName(L.G.DamageFlagNames[h]);'],
    ['                    J(g));', '                    g.length && J(g));'],
  ];
  for (const [before, after] of itemPagePairs) {
    if (itemPage.split(before).length !== 2) throw Error('Item Mechanics display anchor mismatch: ' + before);
    itemPage = itemPage.replace(before, after);
  }
  const armorLinesBefore = `g.push(
                      ""
                        .concat(C.m.percent(Math.abs(m)), " ")
                        .concat(m > 0 ? "resistant" : "vulnerable", " to ")
                        .concat(L.G.DamageFlagNames[p]),
                    );`;
  const armorLinesAfter = 'g.push(window.__titsCnArmorResistance(C.m.percent(Math.abs(m)), m > 0, L.G.DamageFlagNames[p]));';
  if (itemPage.split(armorLinesBefore).length !== 2) throw Error('Armor resistance display anchor mismatch');
  itemPage = itemPage.replace(armorLinesBefore, armorLinesAfter);
  source = source.slice(0, itemPageStart) + itemPage + source.slice(itemPageEnd);
  const installAnchor = '      c.simpleReplacements = {};';
  if (!source.includes(installAnchor)) throw Error('Runtime mapping install anchor not found');
  // Use a callback so replacement tokens such as "$&" inside the injected
  // regular-expression helper remain literal JavaScript source.
  source = source.replace(installAnchor, () => `${installAnchor}${protectedRuntimeHelper}`);
  const filterAnchor = `                    return e;\n                  },\n                },\n                {\n                  key: "tempParser",`;
  if (!source.includes(filterAnchor)) throw Error('Runtime mapping parser anchor not found');
  source = source.replace(filterAnchor, `                    return window.__titsCnRuntimeMap ? window.__titsCnRuntimeMap(e) : e;\n                  },\n                },\n                {\n                  key: "tempParser",`);
  const showNameAnchor = '                  ((this.state.nameShown = e), this.render());';
  if (source.split(showNameAnchor).length - 1 !== 1) throw Error('Runtime showName mapping anchor count mismatch');
  source = source.replace(showNameAnchor, `                  window.__titsCnRuntimeMap && (e = window.__titsCnRuntimeMap(e));\n${showNameAnchor}`);
  // Apply scoped display mappings; underlying item types, occupation and wing descriptors remain English.
  const displayPatches = [
    ['OL("职业", pc.occupationDisplay())', 'OL("职业", window.__titsCnOccupation(pc.occupationDisplay()))', 1],
    ['re.m.toDisplayCase(e.wingsDescript(!0))', 're.m.toDisplayCase(window.__titsCnWing(e.wingsDescript(!0)))', 4],
    ['"你现在无法改变 " +\n                      e.wingsDescript(!0)', '"你现在无法改变 " +\n                      window.__titsCnWing(e.wingsDescript(!0))', 1],
    ['"调整 " + e.wingsDescript(!0)', '"调整 " + window.__titsCnWing(e.wingsDescript(!0))', 1],
    ['GLOBAL.ITEM_TYPE_NAMES[this.item.type]', 'window.__titsCnItemType(GLOBAL.ITEM_TYPE_NAMES[this.item.type])', 2],
    ['GLOBAL.ITEM_TYPE_NAMES[e.type],', 'window.__titsCnItemType(GLOBAL.ITEM_TYPE_NAMES[e.type]),', 1],
    ['"".concat(GLOBAL.ITEM_TYPE_NAMES[t])', '"".concat(window.__titsCnItemType(GLOBAL.ITEM_TYPE_NAMES[t]))', 1],
    ['GLOBAL.ITEM_TYPE_NAMES[pc.inventory.equippedItems[e].type]', 'window.__titsCnItemType(GLOBAL.ITEM_TYPE_NAMES[pc.inventory.equippedItems[e].type])', 1],
    ['GLOBAL.ITEM_TYPE_NAMES[o],', 'window.__titsCnItemType(GLOBAL.ITEM_TYPE_NAMES[o]),', 1],
    ['.concat(this.creditName)', '.concat(window.__titsCnRuntimeFunctionValue("shopCreditName", this.creditName))', 9],
    ['__html: this.className', '__html: window.__titsCnOccupation(this.className)', 1],
    ['__html: this.state.cachedRace', '__html: window.__titsCnRace(this.state.cachedRace)', 1],
    ['CS(E.title ? E.title : A, !1, "side")', 'CS(window.__titsCnRuntimeMap(E.title ? E.title : A), !1, "side")', 1],
    ['idx: e,\n                                text: t.name,\n                                f: function () {\n                                  return t.func(t.cost);', 'idx: e,\n                                text: t.long,\n                                f: function () {\n                                  return t.func(t.cost);', 1],
  ];
  for (const [from, to, expected] of displayPatches) {
    const count = source.split(from).length - 1;
    if (count !== expected) throw Error('Scoped display patch count ' + count + '/' + expected + ': ' + from);
    source = source.replaceAll(from, to);
  }
  // Ship weapon verbs remain English in item state; translate only their combat narration.
  const shipAttackStart = source.indexOf('              key: "performShipWeaponAttack",');
  const shipAttackEnd = source.indexOf('              key: "EvasionImpl",', shipAttackStart);
  if (shipAttackStart < 0 || shipAttackEnd < 0) throw Error('Ship attack display block missing');
  let shipAttackBlock = source.slice(shipAttackStart, shipAttackEnd);
  const pluralCall = 'h.m.plural(o.attackVerb)';
  if (shipAttackBlock.split(pluralCall).length - 1 !== 3) throw Error('Ship attack plural verb count mismatch');
  shipAttackBlock = shipAttackBlock.replaceAll(pluralCall, '__CN_SHIP_PLURAL__');
  const attackVerbUses = [...shipAttackBlock.matchAll(/\b(?:o|a)\.attackVerb\b/g)].length;
  if (attackVerbUses !== 11) throw Error('Ship attack verb display count: ' + attackVerbUses);
  shipAttackBlock = shipAttackBlock.replace(/\b(?:o|a)\.attackVerb\b/g, value => 'window.__titsCnShipAttackVerb(' + value + ')');
  shipAttackBlock = shipAttackBlock.replaceAll('__CN_SHIP_PLURAL__', 'window.__titsCnShipAttackVerb(h.m.plural(o.attackVerb))');
  // The ship weapon name precedes the attack verb in Chinese narration.
  const playerHitFrom = '"你 " +\n                        window.__titsCnShipAttackVerb(o.attackVerb) +\n                        " 用你的 " +\n                        o.longName +\n                        " 进行攻击并命中 " +';
  const playerHitTo = '"你用" +\n                        o.longName +\n                        window.__titsCnShipAttackVerb(o.attackVerb) +\n                        "，命中了" +';
  if (shipAttackBlock.split(playerHitFrom).length - 1 !== 1) throw Error('Ship player hit connector mismatch');
  shipAttackBlock = shipAttackBlock.replace(playerHitFrom, playerHitTo);
  const noPowerCases = [
    ['a', 1], ['o', 1],
  ];
  for (const [weapon, expected] of noPowerCases) {
    const from = '"你想用 " +\n' + (weapon === 'a' ? '                            ' : '                                ') + 'window.__titsCnShipAttackVerb(' + weapon + '.attackVerb) +\n' + (weapon === 'a' ? '                            ' : '                                ') + '" 你的 " +\n' + (weapon === 'a' ? '                            ' : '                                ') + weapon + '.longName +';
    const to = '"你想用" +\n' + (weapon === 'a' ? '                            ' : '                                ') + weapon + '.longName +\n' + (weapon === 'a' ? '                            ' : '                                ') + 'window.__titsCnShipAttackVerb(' + weapon + '.attackVerb) +';
    if (shipAttackBlock.split(from).length - 1 !== expected) throw Error('Ship no-power connector mismatch: ' + weapon);
    shipAttackBlock = shipAttackBlock.replace(from, to);
  }
  source = source.slice(0, shipAttackStart) + shipAttackBlock + source.slice(shipAttackEnd);
  // The variant is stored in English; only the displayed insecticider name and tooltip use its Chinese form.
  const flavorStart = source.indexOf('(n.flavor = a),');
  const flavorEnd = source.indexOf('(n.basePrice = 3e3)', flavorStart);
  if (flavorStart < 0 || flavorEnd < 0) throw Error('Insecticider display block not found');
  let flavorBlock = source.slice(flavorStart, flavorEnd);
  const flavorUses = flavorBlock.split('a, "虫化苹果酒').length - 1;
  if (flavorUses !== 2) throw Error('Insecticider flavor display count: ' + flavorUses);
  flavorBlock = flavorBlock.replaceAll('a, "虫化苹果酒', 'window.__titsCnInsecticiderFlavor(a), "虫化苹果酒');
  const tooltipFlavor = '                  a,\n                  "虫化苹果酒';
  if (!flavorBlock.includes(tooltipFlavor)) throw Error('Insecticider tooltip flavor missing');
  flavorBlock = flavorBlock.replace(tooltipFlavor, '                  window.__titsCnInsecticiderFlavor(a),\n                  "虫化苹果酒');
  const longFlavor = '"bottle of ".concat(a, " Insecticider")';
  if (!flavorBlock.includes(longFlavor)) throw Error('Insecticider long name missing');
  flavorBlock = flavorBlock.replace(longFlavor, '"一瓶".concat(window.__titsCnInsecticiderFlavor(a), "虫化苹果酒")');
  source = source.slice(0, flavorStart) + flavorBlock + source.slice(flavorEnd);
  // coloration() returns an English color/style token; translate it only in visible item descriptions.
  let getterCount = 0;
  source = source.replace(/(key: "description",\n\s+get: function \(\) \{\n\s+)var e = this\.coloration\(!0\);(\n\s+return [ch]\.m\.indefiniteArticle\()/g, function (_, prefix, suffix) {
    getterCount++;
    return prefix + 'var e = window.__titsCnColoration(this.coloration(!0));' + suffix.replace('return ', 'return window.__titsCnItemDescriptionArticle(');
  });
  if (getterCount !== 19) throw Error('Item coloration getter count: ' + getterCount);
  const articles = [...source.matchAll(/return window\.__titsCnItemDescriptionArticle\([ch]\.m\.indefiniteArticle\(/g)].map(match => match.index);
  if (articles.length !== 19) throw Error('Item article call count: ' + articles.length);
  for (const pos of articles.reverse()) {
    const end = source.indexOf('set: function (e) {},', pos);
    if (end < 0) throw Error('Item article getter end missing');
    const block = source.slice(pos,end);
    const last = block.lastIndexOf(');');
    if (last < 0) throw Error('Item article call end missing');
    source = source.slice(0,pos) + block.slice(0,last) + '));' + block.slice(last+2) + source.slice(end);
  }
  const cardCredit = 'ParseText(this.creditName)';
  if (source.split(cardCredit).length - 1 !== 4) throw Error('Item card currency call count');
  source = source.replaceAll(cardCredit, 'window.__titsCnRuntimeFunctionValue("shopCreditName", ParseText(this.creditName))');
  const shopCurrencyDisplayAnchor = 'ParseText(this.props.shopCreditName)';
  if (source.split(shopCurrencyDisplayAnchor).length - 1 !== 3) throw Error('Shop currency display anchor count mismatch');
  source = source.replaceAll(shopCurrencyDisplayAnchor, 'window.__titsCnRuntimeFunctionValue("shopCreditName", ParseText(this.props.shopCreditName))');
  const iconDescriptionAnchor = '                    o = this.description.toLowerCase(),';
  if (source.split(iconDescriptionAnchor).length - 1 !== 1) throw Error('Item icon description anchor count mismatch');
  source = source.replace(iconDescriptionAnchor, '                    o = (window.__titsCnInternalEnglish ? window.__titsCnInternalEnglish("description", this.description) : this.description).toLowerCase(),');
  const valueAnchors = [
    ['                                  b(G),', '                                  b(window.__titsCnRuntimeValue ? window.__titsCnRuntimeValue(A, G) : G),'],
    ['                                b(Z),', '                                b(window.__titsCnRuntimeValue ? window.__titsCnRuntimeValue(A, Z) : Z),'],
    ['                              b(q),', '                              b(window.__titsCnRuntimeValue ? window.__titsCnRuntimeValue(A, q) : q),'],
  ];
  for (const [from, to] of valueAnchors) {
    const count = source.split(from).length - 1;
    if (count !== 1) throw Error(`Runtime value mapping anchor count ${count}: ${from.trim()}`);
    source = source.replace(from, to);
  }
  const wrapFunctionReturn = (key, from, to) => {
    const start = source.indexOf(`key: "${key}"`);
    if (start < 0) throw Error(`Runtime function mapping key not found: ${key}`);
    const end = source.indexOf('\n                {\n                  key:', start + 1);
    if (end < 0) throw Error(`Runtime function mapping end not found: ${key}`);
    const block = source.slice(start, end);
    if (block.split(from).length - 1 !== 1) throw Error(`Runtime function mapping anchor mismatch: ${key}`);
    source = source.slice(0, start) + block.replace(from, to) + source.slice(end);
  };
  wrapFunctionReturn(
    'fluidViscosity',
    'return t.length <= 0 ? "fluid" : RandomInCollection(t);',
    'return window.__titsCnRuntimeFunctionValue("fluidViscosity", t.length <= 0 ? "fluid" : RandomInCollection(t));',
  );
  wrapFunctionReturn(
    'fluidNoun',
    'RandomInCollection(t)',
    'window.__titsCnRuntimeFunctionValue("fluidNoun", RandomInCollection(t))',
  );
  wrapFunctionReturn(
    'fluidColor',
    'RandomInCollection(t)',
    'window.__titsCnRuntimeFunctionValue("fluidColor", RandomInCollection(t))',
  );
  const faceDescStart = source.indexOf('                  key: "faceDesc",');
  const faceDescEnd = source.indexOf('\n                {\n                  key:', faceDescStart + 1);
  if (faceDescStart < 0 || faceDescEnd < 0) throw Error('faceDesc function block not found');
  let faceDescBlock = source.slice(faceDescStart, faceDescEnd);
  let faceLipCallCount = 0;
  faceDescBlock = faceDescBlock.replace(/\b[A-Za-z_$][\w$]*\.m\.plural\(this\.lipDescript\(([^()\n]*)\)\)/g, function (matched) {
    faceLipCallCount++;
    return 'window.__titsCnLipPlural(' + matched + ')';
  });
  faceDescBlock = faceDescBlock.replace(/(?<!\.m\.plural\()this\.lipDescript\(([^()\n]*)\)/g, function (matched) {
    faceLipCallCount++;
    return 'window.__titsCnLip(' + matched + ')';
  });
  if (faceLipCallCount !== 13) throw Error('Unexpected faceDesc lip call count: ' + faceLipCallCount);
  const mouthDisplay = 're.m.indefiniteArticle(e.tongueDescript(!0))';
  // The English article is only for display; map the descriptor after the source function returns.
  if (source.split(mouthDisplay).length - 1 !== 1) throw Error('Appearance tongue display anchor mismatch');
  source = source.replace(mouthDisplay, 'window.__titsCnTongue(e.tongueDescript(!0))');
  const faceLipSuffixAnchor = 'e.faceDesc(!0) +';
  if (source.split(faceLipSuffixAnchor).length - 1 !== 1) throw Error('Appearance faceDesc display anchor mismatch');
  source = source.replace(faceLipSuffixAnchor, 'window.__titsCnFaceLipSuffix(e.faceDesc(!0)) +');
  source = source.slice(0, faceDescStart) + faceDescBlock + source.slice(faceDescEnd);
  const assholeRecoveryCall = '"<b>你的\u2060" +\n                                    this.assholeDescript() +';
  if (source.split(assholeRecoveryCall).length - 1 !== 2) throw Error('Asshole recovery display anchor mismatch');
  source = source.replaceAll(assholeRecoveryCall, '"<b>你的\u2060" +\n                                    window.__titsCnAsshole(this.assholeDescript()) +');
  const appearanceInfoStart = source.indexOf('      function iL(e) {');
  const appearanceInfoEnd = source.indexOf('      function sL(e) {', appearanceInfoStart);
  if (appearanceInfoStart < 0 || appearanceInfoEnd < 0) throw Error('Appearance info function block not found');
  let appearanceInfoBlock = source.slice(appearanceInfoStart, appearanceInfoEnd);
  const appearanceInfoReplacements = [
    ['(s.innerHTML = re.m.toTitleCase(n))', '(s.innerHTML = window.__titsCnOccupation ? window.__titsCnOccupation(re.m.toTitleCase(n)) : re.m.toTitleCase(n))'],
    ['(s.innerHTML = re.m.toTitleCase(i))', '(s.innerHTML = window.__titsCnRace ? window.__titsCnRace(re.m.toTitleCase(i)) : re.m.toTitleCase(i))'],
  ];
  for (const [from, to] of appearanceInfoReplacements) {
    if (appearanceInfoBlock.split(from).length - 1 !== 1) throw Error('Appearance info mapping anchor mismatch: ' + from);
    appearanceInfoBlock = appearanceInfoBlock.replace(from, to);
  }
  source = source.slice(0, appearanceInfoStart) + appearanceInfoBlock + source.slice(appearanceInfoEnd);

  const appearanceStart = source.indexOf('      function sL(e) {');
  const appearanceEnd = source.indexOf('      function dL()', appearanceStart);
  if (appearanceStart < 0 || appearanceEnd < 0) throw Error('Appearance function group not found');
  let appearanceBlock = source.slice(appearanceStart, appearanceEnd);
  let appearanceRaceCount = 0;
  appearanceBlock = appearanceBlock.replace(/re\.m\.indefiniteArticle\(e\.originalRace\)/g, function () {
    appearanceRaceCount++;
    return 'window.__titsCnRace(e.originalRace)';
  });
  appearanceBlock = appearanceBlock.replace(/re\.m\.indefiniteArticle\(e\.race\(\)\)/g, function () {
    appearanceRaceCount++;
    return 'window.__titsCnRace(e.race())';
  });
  if (appearanceRaceCount !== 4) throw Error('Unexpected Appearance race call count: ' + appearanceRaceCount);
  let appearanceSkinCount = 0;
  appearanceBlock = appearanceBlock.replace(/e\.skin\(!0, !0, !0\)/g, function (matched) {
    appearanceSkinCount++;
    return 'window.__titsCnSkin(' + matched + ')';
  });
  if (appearanceSkinCount !== 32) throw Error('Unexpected Appearance skin call count: ' + appearanceSkinCount);
  let appearanceNippleColorCount = 0;
  appearanceBlock = appearanceBlock.replace(/e\.nippleColor/g, function (matched) {
    appearanceNippleColorCount++;
    return 'window.__titsCnColor(' + matched + ')';
  });
  if (appearanceNippleColorCount !== 6) throw Error('Unexpected Appearance nipple color count: ' + appearanceNippleColorCount);
  let appearanceWingColorCount = 0;
  appearanceBlock = appearanceBlock.replace(/\be\.wingColor\(\)/g, function (matched) {
    appearanceWingColorCount++;
    return 'window.__titsCnColor(' + matched + ')';
  });
  if (appearanceWingColorCount !== 22) throw Error('Unexpected Appearance wing color count: ' + appearanceWingColorCount);
  const descriptorWrappers = {
    hipDescript: '__titsCnHip',
    hipsDescript: '__titsCnHip',
    chestDesc: '__titsCnChest',
    breastDescript: '__titsCnChest',
    nippleDescript: '__titsCnNipple',
    areolaeDescript: '__titsCnAreola',
    areolaDescript: '__titsCnAreola',
    areolaSizeDescript: '__titsCnAreola',
    ballDescript: '__titsCnBalls',
    ballsDescript: '__titsCnBalls',
    vaginaDescript: '__titsCnVagina',
    vaginasDescript: '__titsCnVagina',
    assholeDescript: '__titsCnAsshole',
    buttDescript: '__titsCnButt',
    multiCockDescript: '__titsCnCock',
    cockDescript: '__titsCnCock',
  };
  let descriptorCallCount = 0;
  appearanceBlock = appearanceBlock.replace(/\be\.(hipDescript|hipsDescript|chestDesc|breastDescript|nippleDescript|areolaeDescript|areolaDescript|areolaSizeDescript|ballDescript|ballsDescript|vaginaDescript|vaginasDescript|assholeDescript|buttDescript|multiCockDescript|cockDescript)\(([^()\n]*)\)/g, function (matched, name) {
    descriptorCallCount++;
    return 'window.' + descriptorWrappers[name] + '(' + matched + ')';
  });
  if (descriptorCallCount !== 109) throw Error('Unexpected Appearance descriptor call count: ' + descriptorCallCount);
  let appearanceHairCount = 0;
  appearanceBlock = appearanceBlock.replace(/\be\.hairDescript\(([^()\n]*)\)/g, function (matched) {
    appearanceHairCount++;
    return 'window.__titsCnHair(' + matched + ')';
  });
  if (appearanceHairCount !== 1) throw Error('Unexpected Appearance hair descriptor count: ' + appearanceHairCount);
  let vaginaArticleCount = 0;
  appearanceBlock = appearanceBlock.replace(/re\.m\.indefiniteArticle\((window\.__titsCnVagina\(e\.vaginaDescript\([^\n]+?\)\))\)/g, function (_matched, call) {
    vaginaArticleCount++;
    return call;
  });
  if (vaginaArticleCount !== 2) throw Error('Unexpected Appearance vagina article count: ' + vaginaArticleCount);
  let cupCallCount = 0;
  appearanceBlock = appearanceBlock.replace(/re\.m\.indefiniteArticle\(e\.breastCup\(([^()\n]*)\)\)/g, function (_matched, index) {
    cupCallCount++;
    return 'window.__titsCnCup(e.breastCup(' + index + '))';
  });
  if (cupCallCount !== 2) throw Error('Unexpected Appearance cup call count: ' + cupCallCount);
  const sirenColorAnchor = 'e.furColor + "退化羽毛"';
  if (appearanceBlock.split(sirenColorAnchor).length - 1 !== 1) throw Error('Unexpected Siren fur color anchor count');
  appearanceBlock = appearanceBlock.replace(sirenColorAnchor, 'window.__titsCnColor(e.furColor) + "退化羽毛"');
  let chestCountCallCount = 0;
  appearanceBlock = appearanceBlock.replace(/re\.m\.numToText\(e\.breastRows\[[^\]\n]+\]\.breasts\)/g, function (matched) {
    chestCountCallCount++;
    return 'window.__titsCnChestCount(' + matched + ')';
  });
  if (chestCountCallCount !== 6) throw Error('Unexpected Appearance breast-count call count: ' + chestCountCallCount);
  let descriptorJoinCount = 0;
  appearanceBlock = appearanceBlock.replace(/" " \+\r?\n(\s+)(window\.__titsCn(?:Chest|Butt|Hip|Nipple|Areola|Balls|Cock|Vagina|Asshole)\(e\.[^\n]+\))/g, function (_matched, indent, call) {
    descriptorJoinCount++;
    return indent + 'window.__titsCnDescriptorJoin(' + call + ')';
  });
  if (descriptorJoinCount !== 59) throw Error('Unexpected Appearance descriptor-join count: ' + descriptorJoinCount);
  let emptyBallMotionSpacingCount = 0;
  appearanceBlock = appearanceBlock.replace(/\+\s*" "\s*\+\s*\(v \? "" : ""\)\s*\+/g, function () {
    emptyBallMotionSpacingCount++;
    return '+';
  });
  if (emptyBallMotionSpacingCount !== 8) throw Error('Unexpected empty ball-motion spacing count: ' + emptyBallMotionSpacingCount);
  source = source.slice(0, appearanceStart) + appearanceBlock + source.slice(appearanceEnd);
  const runtimeRoundReplaceOnce = (input, from, to, label) => {
    const count = input.split(from).length - 1;
    if (count !== 1) throw Error(label + ' anchor count: ' + count);
    return input.replace(from, to);
  };
  const creatorStart = source.indexOf('      function Bw() {');
  const creatorEnd = source.indexOf('      function Rw() {', creatorStart);
  if (creatorStart < 0 || creatorEnd < 0) throw Error('Character creation race block not found');
  let creatorBlock = source.slice(creatorStart, creatorEnd);
  creatorBlock = runtimeRoundReplaceOnce(creatorBlock, '              a = re.m.toDisplayCase(o),', '              a = window.__titsCnRace ? window.__titsCnRace(re.m.toDisplayCase(o)) : re.m.toDisplayCase(o),', 'Character race button');
  creatorBlock = runtimeRoundReplaceOnce(creatorBlock, '              a + " 母亲",', '              a + "母亲",', 'Character mother tooltip');
  creatorBlock = runtimeRoundReplaceOnce(creatorBlock, '          output(blockHeader(re.m.toTitleCase(e + " 母亲"))),', '          output(blockHeader((window.__titsCnRace ? window.__titsCnRace(e) : re.m.toTitleCase(e)) + "母亲")),', 'Character mother heading');
  source = source.slice(0, creatorStart) + creatorBlock + source.slice(creatorEnd);
  const shipStatsStart = source.indexOf('key: "generateStatComparisons"');
  const shipStatsEnd = source.indexOf('key: "compareSingleStat"', shipStatsStart);
  if (shipStatsStart < 0 || shipStatsEnd < 0) throw Error('Ship statistics block not found');
  let shipStatsBlock = source.slice(shipStatsStart, shipStatsEnd);
  shipStatsBlock = runtimeRoundReplaceOnce(shipStatsBlock, '                for (var G = 0; G < r.length; G++)', '                window.__titsCnDeepMap && (r = window.__titsCnDeepMap(r));\n                for (var G = 0; G < r.length; G++)', 'Ship statistics deep map');
  source = source.slice(0, shipStatsStart) + shipStatsBlock + source.slice(shipStatsEnd);
  // Webpack renames local variables between releases. Locate these three
  // display values by their game calls, then change only their output text.
  const testicleDisplayStart = source.indexOf('re.m.prettifyLength(pc.ballDiameter())');
  const testicleDisplayEnd = source.indexOf('pc.weightQ("testicle")', testicleDisplayStart);
  const testicleDisplayBlock = source.slice(Math.max(0, testicleDisplayStart - 80), testicleDisplayEnd);
  const testicleDiameterVar = testicleDisplayBlock.match(/var ([\w$]+) =\n\s+re\.m\.prettifyLength\(pc\.ballDiameter\(\)\)/)?.[1];
  const testicleVolumeVar = testicleDisplayBlock.match(/var ([\w$]+) = re\.m\.prettifyVolume\(pc\.ballVolume\(\), 1\)/)?.[1];
  const testicleWeightVar = testicleDisplayBlock.match(/var ([\w$]+) = re\.m\.prettifyWeight\(pc\.bodyPartWeight\("testicle"\)\)/)?.[1];
  if (!testicleDiameterVar || !testicleVolumeVar || !testicleWeightVar) throw Error('Testicle display variables not found');
  source = runtimeRoundReplaceOnce(source,
    're.m.prettifyLength(pc.ballDiameter()) +\n              " across, " +\n              re.m.prettifyLength(pc.ballSize()) +\n              " around"',
    '"直径" +\n              re.m.prettifyLength(pc.ballDiameter()) +\n              "，周长" +\n              re.m.prettifyLength(pc.ballSize())', 'Testicle dimensions');
  source = runtimeRoundReplaceOnce(source, `1 !== pc.balls && (${testicleDiameterVar} += ", each")`, `1 !== pc.balls && (${testicleDiameterVar} += "，每颗")`, 'Testicle dimensions each');
  source = runtimeRoundReplaceOnce(source, `1 !== pc.balls && (${testicleVolumeVar} += ", each")`, `1 !== pc.balls && (${testicleVolumeVar} += "，每颗")`, 'Testicle volume each');
  source = runtimeRoundReplaceOnce(source, `1 !== pc.balls && (${testicleWeightVar} += ", total")`, `1 !== pc.balls && (${testicleWeightVar} += "，总计")`, 'Testicle weight total');
  // Level-up core-stat labels are display-only; the lowercase stat keys remain unchanged.
  const levelStatsStart = source.indexOf('              key: "statList",');
  const levelStatsEnd = source.indexOf('              key: "levelUpTitle",', levelStatsStart);
  if (levelStatsStart < 0 || levelStatsEnd < 0) throw Error('Level-up core-stat block not found');
  let levelStatsBlock = source.slice(levelStatsStart, levelStatsEnd);
  levelStatsBlock = runtimeRoundReplaceOnce(levelStatsBlock, '                  o = re.m.toTitleCase(e);', '                  o = window.__titsCnStatLabel ? window.__titsCnStatLabel(re.m.toTitleCase(e)) : re.m.toTitleCase(e);', 'Level-up stat modal title');
  levelStatsBlock = runtimeRoundReplaceOnce(levelStatsBlock, '                      dangerouslySetInnerHTML: { __html: e },', '                      dangerouslySetInnerHTML: { __html: window.__titsCnStatLabel ? window.__titsCnStatLabel(re.m.toTitleCase(e)) : re.m.toTitleCase(e) },', 'Level-up stat row label');
  source = source.slice(0, levelStatsStart) + levelStatsBlock + source.slice(levelStatsEnd);
  // Level-up confirmation and header text are display-only; internal keys remain unchanged.
  const levelCardStart = source.indexOf('      var My = (function (e) {');
  const levelCardEnd = source.indexOf('      function Gy(e) {', levelCardStart);
  if (levelCardStart < 0 || levelCardEnd < 0) throw Error('Level-up occupation card block not found');
  let levelCardBlock = source.slice(levelCardStart, levelCardEnd);
  levelCardBlock = runtimeRoundReplaceOnce(levelCardBlock, "              key: \"className\",\n              get: function () {\n                return this.character.occupationDisplay();\n              },", "              key: \"className\",\n              get: function () {\n                var e = this.character.occupationDisplay();\n                return window.__titsCnOccupation ? window.__titsCnOccupation(e) : e;\n              },", 'Level-up occupation display');
  source = source.slice(0, levelCardStart) + levelCardBlock + source.slice(levelCardEnd);
  const levelPanelStart = source.indexOf('              key: "canAcceptTT",');
  const levelPanelEnd = source.indexOf('      function Lm(e) {', levelPanelStart);
  if (levelPanelStart < 0 || levelPanelEnd < 0) throw Error('Level-up panel block not found');
  let levelPanelBlock = source.slice(levelPanelStart, levelPanelEnd);
  const receiptStatAnchor = 're.m.toDisplayCase(t)';
  const receiptStatCount = levelPanelBlock.split(receiptStatAnchor).length - 1;
  if (receiptStatCount !== 2) throw Error('Level-up receipt stat-label anchor count: ' + receiptStatCount);
  levelPanelBlock = levelPanelBlock.replaceAll(receiptStatAnchor, 'window.__titsCnStatLabel ? window.__titsCnStatLabel(re.m.toDisplayCase(t)) : re.m.toDisplayCase(t)');
  levelPanelBlock = runtimeRoundReplaceOnce(levelPanelBlock, "                      (a += \"<span class=\\\"title\\\">专长\".concat(\n                        1 === i.length ? \"\" : \"s\",\n                        \" 已获得：</span>\",\n                      )),", "                      (a += '<span class=\"title\">获得专长：</span>'),", 'Level-up receipt perk heading');
  levelPanelBlock = runtimeRoundReplaceOnce(levelPanelBlock, "                    e += \"<p><b>专长\"\n                      .concat(1 === o.length ? \"\" : \"s\", \" 已获得：</b> \")\n                      .concat(", "                    e += \"<p><b>获得专长：</b> \"\n                      .concat(", 'Level-up alert perk heading');
  source = source.slice(0, levelPanelStart) + levelPanelBlock + source.slice(levelPanelEnd);
  const statBarStart = source.indexOf('              key: "barTitle",');
  const statBarEnd = source.indexOf('      function Bh(e) {', statBarStart);
  if (statBarStart < 0 || statBarEnd < 0) throw Error('Stat-bar component block not found');
  let statBarBlock = source.slice(statBarStart, statBarEnd);
  statBarBlock = runtimeRoundReplaceOnce(statBarBlock, '                return ParseText(e);', '                return ParseText(window.__titsCnStatLabel ? window.__titsCnStatLabel(e) : e);', 'Stat-bar title');
  statBarBlock = runtimeRoundReplaceOnce(statBarBlock, '                    : ParseText(this.props.altName)', '                    : ParseText(window.__titsCnStatLabel ? window.__titsCnStatLabel(this.props.altName) : this.props.altName)', 'Stat-bar alternate label');
  statBarBlock = runtimeRoundReplaceOnce(statBarBlock, '                    : ParseText(this.props.statName);', '                    : ParseText(window.__titsCnStatLabel ? window.__titsCnStatLabel(this.props.statName) : this.props.statName);', 'Stat-bar label');
  statBarBlock = runtimeRoundReplaceOnce(statBarBlock, '{ className: n, title: p, onClick: c },', '{ className: n, title: window.__titsCnStatTooltip ? window.__titsCnStatTooltip(p) : p, onClick: c },', 'Stat-bar tooltip');
  source = source.slice(0, statBarStart) + statBarBlock + source.slice(statBarEnd);
  const scoreGoalAnchor = '                            __html: this.state.scoreGoal,';
  const scoreGoalCount = source.split(scoreGoalAnchor).length - 1;
  if (scoreGoalCount !== 2) throw Error('Score-goal display anchor count: ' + scoreGoalCount);
  source = source.replaceAll(scoreGoalAnchor, '                            __html: window.__titsCnLightsState ? window.__titsCnLightsState(this.state.scoreGoal) : this.state.scoreGoal,');
  const scoreFailAnchor = '                            __html: this.state.scoreFail,';
  if (source.split(scoreFailAnchor).length - 1 !== 1) throw Error('Score-fail display anchor count mismatch');
  source = source.replace(scoreFailAnchor, '                            __html: window.__titsCnLightsState ? window.__titsCnLightsState(this.state.scoreFail) : this.state.scoreFail,');
  const buttonAnchor = '                  var u = (0, c.Z)(this.state.buttons);';
  if (source.split(buttonAnchor).length - 1 !== 1) throw Error('Runtime button mapping anchor count mismatch');
  source = source.replace(buttonAnchor, `                  window.__titsCnRuntimeMap && ((t = window.__titsCnRuntimeMap(t)), (a = window.__titsCnRuntimeMap(a)), (n = window.__titsCnRuntimeMap(n)));\n${buttonAnchor}`);
  const passiveButtonAnchor = '                    s = (0, c.Z)(this.state.buttons);';
  if (source.split(passiveButtonAnchor).length - 1 !== 2) throw Error('Runtime passive button mapping anchor count mismatch');
  source = source.replaceAll(passiveButtonAnchor, `                    s = (0, c.Z)(this.state.buttons);\n                  window.__titsCnRuntimeMap && ((t = window.__titsCnRuntimeMap(t)), (o = window.__titsCnRuntimeMap(o)), (a = window.__titsCnRuntimeMap(a)));`);
  const appearanceSidebarAnchor = `                          };
                        return y;
                      })(`;
  if (source.split(appearanceSidebarAnchor).length - 1 !== 1) throw Error('Runtime appearance sidebar mapping anchor count mismatch');
  source = source.replace(appearanceSidebarAnchor, `                          };
                        window.__titsCnRuntimeMap && ((y.buttonHeader = window.__titsCnRuntimeMap(y.buttonHeader)), (y.buttonText = window.__titsCnRuntimeMap(y.buttonText)));
                        return y;
                      })(`);
  const coreSidebarAnchor = `                      };
                    return f;
                  },
                  s = [],`;
  if (source.split(coreSidebarAnchor).length - 1 !== 1) throw Error('Runtime core sidebar mapping anchor count mismatch');
  source = source.replace(coreSidebarAnchor, `                      };
                    window.__titsCnRuntimeMap && ((f.buttonHeader = window.__titsCnRuntimeMap(f.buttonHeader)), (f.ttH = window.__titsCnRuntimeMap(f.ttH)), (f.ttB = window.__titsCnRuntimeMap(f.ttB)), (f.buttonText = window.__titsCnRuntimeMap(f.buttonText)));
                    return f;
                  },
                  s = [],`);
  const statusNameAnchor = `                  r = this.props.statusEffect.storageName
                    ? this.props.statusEffect.storageName
                    : "",
                  u = this.props.statusEffect.iconShade`;
  if (source.split(statusNameAnchor).length - 1 !== 1) throw Error('Runtime status name mapping anchor count mismatch');
  source = source.replace(statusNameAnchor, `                  r = this.props.statusEffect.storageName
                    ? this.props.statusEffect.storageName
                    : "",
                  r = window.__titsCnRuntimeMap ? window.__titsCnRuntimeMap(r) : r,
                  u = this.props.statusEffect.iconShade`);
  const statusHeaderAnchor = '                    "data-header": this.props.statusEffect.storageName,';
  if (source.split(statusHeaderAnchor).length - 1 !== 1) throw Error('Runtime status header mapping anchor count mismatch');
  source = source.replace(statusHeaderAnchor, '                    "data-header": r,');
  const statusBodyLabel = '                    "data-body": ';
  const statusHeaderIndex = source.indexOf('                    "data-header": r,');
  const statusBodyStart = source.indexOf(statusBodyLabel, statusHeaderIndex);
  const statusBodyEnd = source.indexOf(',\n                    "data-combat":', statusBodyStart);
  if (statusBodyStart < 0 || statusBodyEnd < 0) throw Error('Runtime status tooltip expression not found');
  const statusBodyExpression = source.slice(statusBodyStart + statusBodyLabel.length, statusBodyEnd);
  source = source.slice(0, statusBodyStart)
    + `${statusBodyLabel}window.__titsCnRuntimeMap ? window.__titsCnRuntimeMap(${statusBodyExpression}) : (${statusBodyExpression})`
    + source.slice(statusBodyEnd);
  let itemRarityCallCount = 0;
  let itemRarityDisplayCount = 0;
  let itemRarityStyleCount = 0;
  source = source.replace(
    /GLOBAL\.(?:SILLY_)?ITEM_RARITY_NAMES\[((?:[^\[\]\n]+|\[[^\[\]\n]*\])*)\]/g,
    function (matched, _expression, offset, fullSource) {
      itemRarityCallCount++;
      // CSS class names must remain English (common, rare, custom).
      const rarityTail = fullSource.slice(offset + matched.length, offset + matched.length + 256);
      const nextRarityCall = rarityTail.search(/GLOBAL\.(?:SILLY_)?ITEM_RARITY_NAMES\[/);
      const lowerCaseCall = rarityTail.indexOf('.toLowerCase()');
      if (lowerCaseCall >= 0 && (nextRarityCall < 0 || lowerCaseCall < nextRarityCall)) {
        itemRarityStyleCount++;
        return matched;
      }
      itemRarityDisplayCount++;
      return 'window.__titsCnItemRarity ? window.__titsCnItemRarity(' + matched + ') : ' + matched;
    },
  );
  if (itemRarityCallCount !== 12 || itemRarityDisplayCount !== 6 || itemRarityStyleCount !== 6) {
    throw Error(
      'Unexpected item rarity call counts: total=' + itemRarityCallCount
      + ', display=' + itemRarityDisplayCount
      + ', style=' + itemRarityStyleCount,
    );
  }
  const perkNameAnchor = `                  key: "perkNameDisplay",
                  get: function () {
                    return "" !== this.perkNameSilly
                      ? this.perkNameSilly
                      : "" !== this.perkName
                        ? this.perkName
                        : this.perkShortName;
                  },`;
  if (source.split(perkNameAnchor).length - 1 !== 1) throw Error('Runtime perk display anchor count mismatch');
  source = source.replace(perkNameAnchor, `                  key: "perkNameDisplay",
                  get: function () {
                    var e = "" !== this.perkNameSilly
                      ? this.perkNameSilly
                      : "" !== this.perkName
                        ? this.perkName
                        : this.perkShortName;
                    return window.__titsCnPerkMap ? window.__titsCnPerkMap(e) : e;
                  },`);
  const wrapShipName = expression => `window.__titsCnTheName ? window.__titsCnTheName(${expression}) : ${expression}`;
  const shipLongNameAnchor = '.concat(this.theName, "</i>")';
  if (source.split(shipLongNameAnchor).length - 1 !== 1) throw Error('Ship long-description theName anchor mismatch');
  source = source.replace(shipLongNameAnchor, `.concat(${wrapShipName('this.theName')}, "</i>")`);
  const wrapShipNamesInBlock = (startAnchor, endAnchor, pattern, expectedCount, label) => {
    const start = source.indexOf(startAnchor);
    const end = source.indexOf(endAnchor, start + startAnchor.length);
    if (start < 0 || end < 0) throw Error(`${label} source block not found`);
    const block = source.slice(start, end);
    const matches = block.match(pattern) || [];
    if (matches.length !== expectedCount) throw Error(`${label} theName count ${matches.length}, expected ${expectedCount}`);
    source = source.slice(0, start)
      + block.replace(pattern, expression => wrapShipName(expression))
      + source.slice(end);
  };
  wrapShipNamesInBlock(
    'key: "storedShipsMenu"',
    'key: "shipActionConfirmPrompt"',
    /\b(?:n|pc_ship|o|t)\.theName\b/g,
    14,
    'Ship management UI',
  );
  wrapShipNamesInBlock(
    'flags.KIRO_SHIP_LOOTED = 1',
    'void 0 === flags.KIRO_LOVED',
    /\b(?:a|i)\.theName\b/g,
    3,
    'Kiro ship-storage UI',
  );
  const expandableMapAnchor = `          n = "";
        return (`;
  let expandableStatsStart = -1;
  let expandableStatsEnd = -1;
  let expandableSearchIndex = 0;
  while ((expandableSearchIndex = source.indexOf(expandableMapAnchor, expandableSearchIndex)) >= 0) {
    const candidateStart = source.lastIndexOf('      function ', expandableSearchIndex);
    const candidateEnd = source.indexOf('      function ', expandableSearchIndex + expandableMapAnchor.length);
    const candidateBlock = candidateStart >= 0 && candidateEnd >= 0 ? source.slice(candidateStart, candidateEnd) : '';
    if (candidateBlock.includes('toggle_text_container') && candidateBlock.includes('toggleStatsView')) {
      expandableStatsStart = candidateStart;
      expandableStatsEnd = candidateEnd;
      break;
    }
    expandableSearchIndex += expandableMapAnchor.length;
  }
  if (expandableStatsStart < 0 || expandableStatsEnd < 0) throw Error('Expandable stats helper block not found');
  const expandableStatsBlock = source.slice(expandableStatsStart, expandableStatsEnd);
  if (expandableStatsBlock.split(expandableMapAnchor).length - 1 !== 1) throw Error('Expandable stats mapping anchor mismatch');
  source = source.slice(0, expandableStatsStart)
    + expandableStatsBlock.replace(expandableMapAnchor, `          n = "";
        window.__titsCnDeepMap && ((t = window.__titsCnDeepMap(t)), (a = window.__titsCnDeepMap(a)));
        return (`)
    + source.slice(expandableStatsEnd);
  // Scoped location display mapping. Internal room/system keys remain English.
  source = runtimeRoundReplaceOnce(
    source,
    '            getSystemName(t ? u : window.game.gamestate.currentLocation, !0),',
    '            window.__titsCnLocation ? window.__titsCnLocation(getSystemName(t ? u : window.game.gamestate.currentLocation, !0)) : getSystemName(t ? u : window.game.gamestate.currentLocation, !0),',
    'Current location system display',
  );
  {
    const before = source;
    source = source.replace(/("" !== s\.name && OL\((?:"Area"|"区域"), )s\.name(\),)/, '$1(window.__titsCnLocation ? window.__titsCnLocation(s.name) : s.name)$2');
    if (source === before) throw Error('Current location area display anchor mismatch');
  }
  {
    const before = source;
    source = source.replace(
      /(title: P \? null : Y \? (?:"Unexplored"|"未探索") : )B\.name,/, 
      '$1window.__titsCnLocation ? window.__titsCnLocation(B.name) : B.name,',
    );
    if (source === before) throw Error('Minimap room title display anchor mismatch');
  }
  {
    const before = source;
    source = source.replace(
      /(\(N = O \? null : P \? (?:"Unexplored"|"未探索") : )I\.name\),/,
      '$1window.__titsCnLocation ? window.__titsCnLocation(I.name) : I.name),',
    );
    if (source === before) throw Error('Full map room title display anchor mismatch');
  }
  source = runtimeRoundReplaceOnce(
    source,
    '                                      : N.name),',
    '                                      : window.__titsCnLocation ? window.__titsCnLocation(N.name) : N.name),',
    'Navigation destination display',
  );
  // Personal virginity status display mapping; saved/internal values remain English.
  const personalVirginityAnchor = '        var o = getSleepingPartnerName(),';
  if (source.split(personalVirginityAnchor).length - 1 !== 1) throw Error('Personal virginity mapping anchor mismatch');
  source = source.replace(personalVirginityAnchor, '        window.__titsCnVirginityStatus && (e = window.__titsCnVirginityStatus(e));\n' + personalVirginityAnchor);
  const statsTableAnchor = `        function i(e) {
          var t = "";
          ((t += re.m.createTable(
            e,
            ["", "per", "min", "cur", "max", "mod"],`;
  if (source.split(statsTableAnchor).length - 1 !== 1) throw Error('Statistics table mapping anchor mismatch');
  source = source.replace(statsTableAnchor, `        function i(e) {
          var t = "";
          window.__titsCnDeepMap && (e = window.__titsCnDeepMap(e));
          ((t += re.m.createTable(
            e,
            window.__titsCnDeepMap ? window.__titsCnDeepMap(["", "per", "min", "cur", "max", "mod"]) : ["", "per", "min", "cur", "max", "mod"],`);
  const itemFlagStart = source.indexOf('key: "showItemFlagInfo"');
  const itemFlagEnd = source.indexOf('key: "itemStatBlockString"', itemFlagStart + 1);
  if (itemFlagStart < 0 || itemFlagEnd < 0) throw Error('Item flag display block not found');
  let itemFlagBlock = source.slice(itemFlagStart, itemFlagEnd);
  const itemFlagDisplayAnchor = '                  var g = "";';
  if (itemFlagBlock.split(itemFlagDisplayAnchor).length - 1 !== 1) throw Error('Item flag display mapping anchor mismatch');
  itemFlagBlock = itemFlagBlock.replace(itemFlagDisplayAnchor, `                  window.__titsCnDeepMap && ((i = window.__titsCnDeepMap(i)), (s = window.__titsCnDeepMap(s)), (r = window.__titsCnDeepMap(r)));
                  var g = "";`);
  source = source.slice(0, itemFlagStart) + itemFlagBlock + source.slice(itemFlagEnd);
  const injectDisplayMapping = (pattern, replacement, minimum, label) => {
    let count = 0;
    source = source.replace(pattern, (...args) => {
      count += 1;
      return replacement(...args);
    });
    if (count < minimum) throw Error(`Runtime display helper anchor mismatch: ${label}`);
  };
  injectDisplayMapping(
    /(      function [A-Za-z_$][\w$]*\(e, t\) \{\n)(        output\(re\.m\.li\(e, t\)\);)/g,
    (_, head, body) => `${head}        window.__titsCnDeepMap && ((e = window.__titsCnDeepMap(e)), (t = window.__titsCnDeepMap(t)));\n${body}`,
    1,
    'two-argument list item',
  );
  injectDisplayMapping(
    /(      function [A-Za-z_$][\w$]*\(e, t\) \{\n        var o = arguments\.length > 2 && void 0 !== arguments\[2\] && arguments\[2\];\n)(        output\(re\.m\.li\(e, t, o\)\);)/g,
    (_, head, body) => `${head}        window.__titsCnDeepMap && ((e = window.__titsCnDeepMap(e)), (t = window.__titsCnDeepMap(t)));\n${body}`,
    1,
    'three-argument list item',
  );
  injectDisplayMapping(
    /(      function [A-Za-z_$][\w$]*\(e, t, o\) \{\n)(        return re\.m\.ld\(e, t, o\);)/g,
    (_, head, body) => `${head}        window.__titsCnDeepMap && ((e = window.__titsCnDeepMap(e)), (t = window.__titsCnDeepMap(t)));\n${body}`,
    1,
    'list detail',
  );
  injectDisplayMapping(
    /(      function [A-Za-z_$][\w$]*\(e, t, o, a\) \{\n)(        return re\.m\.ldNest\(e, t, o, a\);)/g,
    (_, head, body) => `${head}        window.__titsCnDeepMap && ((e = window.__titsCnDeepMap(e)), (t = window.__titsCnDeepMap(t)), (o = window.__titsCnDeepMap(o)));\n${body}`,
    1,
    'nested list detail',
  );
  injectDisplayMapping(
    /(      function [A-Za-z_$][\w$]*\(e\) \{\n        var t =\n          !\(arguments\.length > 1[^]*?\n)(        output\(re\.m\.h3\(e, t\)\);)/g,
    (_, head, body) => `${head}        window.__titsCnDeepMap && (e = window.__titsCnDeepMap(e));\n${body}`,
    1,
    'section heading',
  );
  injectDisplayMapping(
    /(      function [A-Za-z_$][\w$]*\(e\) \{\n)(        output\(\n          [A-Za-z_$][\w$]*\(\n            e,)/g,
    (_, head, body) => `${head}        window.__titsCnDeepMap && (e = window.__titsCnDeepMap(e));\n${body}`,
    1,
    'encounter section heading',
  );
  return source;
}
function applyOfficialMhengaHotfix(source, file) {
  if (!/^content_mhenga\.[0-9a-f]+\.js$/i.test(file)) return source;
  const roomMarker = '          ((Ne.index = "ZILSTUD BED END ROOM"),';
  const roomIndex = source.indexOf(roomMarker);
  if (roomIndex < 0 || source.indexOf(roomMarker, roomIndex + roomMarker.length) >= 0) {
    throw Error('Official Mhen’ga hotfix room anchor mismatch');
  }
  const vicinity = source.slice(Math.max(0, roomIndex - 1200), roomIndex + 1600);
  if (vicinity.includes('(Ne.name = "Fragrant Jungle")') && vicinity.includes('Ne.addVariableFlag("Icon_Charmed"')) {
    return source;
  }
  const startAnchor = '                window.ztudBadEndAvailable()';
  const start = source.lastIndexOf(startAnchor, roomIndex);
  const endAnchor = '            t.addRoom(Ne));';
  const endStart = source.indexOf(endAnchor, roomIndex);
  if (start < 0 || endStart < 0) throw Error('Official Mhen’ga hotfix replacement bounds not found');
  const end = endStart + endAnchor.length;
  const oldBlock = source.slice(start, end);
  for (const required of [
    '(Ne.name = "Gigantic Rock")',
    'Be.southLockedCondition = function ()',
    'Ne.northLockedCondition = function ()',
    'return window.ztudBadEndWarning();',
  ]) {
    if (!oldBlock.includes(required)) throw Error(`Unexpected pre-hotfix Mhen’ga block: missing ${required}`);
  }
  const replacement = `                me.Bq && window.ztudBadEndAvailable()
                  ? output("一股奇异的麝香从那个方向飘来....")
                  : output(
                      "相比之下，这让南边异星植物丛中的洞显得诱人得多。",
                    ),
                uf()
              );
            }),
            Be.addFlags(r.tb.OUTDOOR, r.tb.HAZARD, r.tb.JUNGLE),
            t.addRoom(Be));
          var Ne = new Gp.du();
          ((Ne.index = "ZILSTUD BED END ROOM"),
            (Ne.name = "Fragrant Jungle"),
            (Ne.north = Be),
            (Be.south = Ne),
            (Ne.runOnEnter = function () {
              return me.Bq && window.ztudBadEndAvailable()
                ? window.ztudBadEndWarning()
                : (output(
                    "这片小空地莫名令人感到幽闭。东、南、西三面的树木将这里挤得密不透风，唯一的出口只在北边。尽管行动空间有限，地面的植物却像是被某种气味芬芳甜美的东西踩倒了。",
                  ),
                  uf());
            }),
            Ne.addFlags(r.tb.OUTDOOR, r.tb.HAZARD, r.tb.JUNGLE),
            Ne.addVariableFlag("Icon_Charmed", function () {
              return !!me.Bq && window.ztudBadEndAvailable();
            }),
            t.addRoom(Ne));`;
  return source.slice(0, start) + replacement + source.slice(end);
}

// A targeted writeback must not erase the summary entries for every other
// translated chunk; launch_cn.ps1 uses this list to verify the runtime overlay.
if (selectedFile && fs.existsSync(summaryPath)) {
  const existing = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  if (Array.isArray(existing.files)) report.files.push(...existing.files.filter(file => file.file !== selectedFile));
}
const translationInputs = jsonFiles(path.resolve(option('--input', TRANSLATED)));
const translationDocuments = translationInputs.map(input => ({ input, doc: JSON.parse(fs.readFileSync(input, 'utf8')) }));
const internalFieldMappings = collectFieldMappings(translationDocuments.map(entry => entry.doc), internalDisplayContexts);
const classificationFieldMappings = collectFieldMappings(translationDocuments.map(entry => entry.doc), classificationContexts);
for (const { input, doc } of translationDocuments) {
  if (selectedFile && doc.file !== selectedFile) continue;
  const originalDoc = JSON.parse(fs.readFileSync(path.join(EXTRACTED, `${doc.file}.json`), 'utf8'));
  if (doc.sourceSha1 !== originalDoc.sourceSha1) throw Error(`Extraction mismatch: ${doc.file}`);
  const originals = new Map(originalDoc.rows.map(r => [r.id, r]));
  const source = sourceFor(doc), edits = [];
  for (const unit of rowUnits(doc.rows)) {
    const first = unit[0];
    if (!unit.every(r => enabled(r) && typeof r.translation === 'string' && r.translationStatus !== 'failed')) continue;
    // An explicitly approved empty translation is meaningful for English-only
    // inflection fragments such as "s", "y", and "ies" in Chinese joins.
    if (!unit.some(r => r.translation.trim() || approvedTranslationStatus(r))) continue;
    // A translation frontier can stop in the middle of a dynamic string unit.
    // Never publish only the translated prefix/suffix: leave the whole unit in
    // the source until every fragment has been explicitly approved.
    if (!unit.every(approvedTranslationStatus)) continue;
    for (const row of unit) {
      const original = originals.get(row.id);
      if (!original) throw Error(`Unknown extracted row: ${row.id}`);
      if (enabled(original) !== enabled(row)) throw Error(`Classification state mismatch; resync extracted_json: ${row.id}`);
      for (const key of ['original', 'start', 'end', 'raw', 'unitId']) if (row[key] !== original[key]) throw Error(`Changed extraction metadata ${key}: ${row.id}`);
      if (JSON.stringify(row.joinAfter) !== JSON.stringify(original.joinAfter)) throw Error(`Changed expression: ${row.id}`);
      if (source.slice(row.start, row.end) !== row.raw) throw Error(`Source slice mismatch: ${row.id}`);
    }
    const join = key => unit.map(r => r[key] + (r.joinAfter?.token || '')).join('');
    const issues = structureIssues(join('original'), join('translation'));
    // Structural exceptions are accepted only when every fragment in the
    // reviewed unit carries the same explicit manual approval class.
    const reviewedStructuralException =
      unit.every(row => row.translationStatus === 'manual_abnormal') ||
      unit.every(row => row.translationStatus === 'manual_doNotModify') ||
      unit.every(row => row.translationStatus === 'manual_structural_checked_d41');
    if (issues.length && !reviewedStructuralException) {
      throw Error(`Unsafe translation ${first.id}: ${issues.join('; ')}`);
    }
    const internalRows = unit.filter(row => internalDisplayContexts.has(row.context));
    if (internalRows.length) {
      if (internalRows.length !== unit.length) throw Error(`Mixed internal/display translation unit: ${first.id}`);
      continue;
    }
    for (const row of unit) {
      const literal = JSON.stringify(row.translation).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
      edits.push({ start: row.start, end: row.end, literal });
    }
  }
  edits.sort((a, b) => a.start - b.start);
  let cursor = 0;
  const parts = [];
  for (const edit of edits) {
    if (edit.start < cursor) throw Error(`Overlapping edits: ${doc.file}`);
    parts.push(source.slice(cursor, edit.start), edit.literal); cursor = edit.end;
  }
  parts.push(source.slice(cursor));
  const result = applyOfficialMhengaHotfix(
    wrapCombatPronounDisplayCalls(installRuntimeDisplayMapping(installTavrosNippleColorDisplay(parts.join(''), doc.file), doc.file, doc, internalFieldMappings, classificationFieldMappings), doc.file),
    doc.file,
  );
  parseJs(result);
  if (edits.length) prepared.push({ file: doc.file, result });
  report.files.push({ file: doc.file, replacements: edits.length, sourceSha1: sha1(source), outputSha1: sha1(result), syntaxValid: true });
}
// Do not publish any output until every document and replacement has passed validation.
fs.mkdirSync(output, { recursive: true });
for (const { file, result } of prepared) fs.writeFileSync(path.join(output, file), result);
report.files.sort((a, b) => a.file.localeCompare(b.file));
writeJson(summaryPath, report);
for (const file of report.files) console.log(`${file.file}: ${file.replacements} replacements; syntax OK`);
