// Builds the JavaScript injected into main.*.js for Chinese-only display mapping.
// Mapping data remains in glossary JSON files; this module contains runtime code only.
export function buildRuntimeCnHelpers({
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
  itemTypeDisplayExact,
  insecticiderFlavors,
  colorationValues,
}) {
  const helper = `\n      window.__titsCnColor = (function () {\n        var entries = ${JSON.stringify(colorDisplayExact)};\n        var exact = new Map(entries.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }));\n        var ordered = entries.slice().sort(function (a, b) { return String(b[0]).length - String(a[0]).length; });\n        var escapeRegex = function (value) { return value.replace(/[.*+?^{}$()|[\\]\\\\]/g, "\\\\$&"); };\n        return function (value) {\n          if (typeof value !== "string" || !value) return value;\n          var direct = exact.get(value.toLowerCase());\n          if (direct) return direct;\n          for (var index = 0; index < ordered.length; index++) {\n            var original = String(ordered[index][0]);\n            value = value.replace(new RegExp("(^|[^A-Za-z])(" + escapeRegex(original) + ")(?=$|[^A-Za-z])", "gi"), function (_, prefix) { return prefix + ordered[index][1]; });\n          }\n          return value.replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, "");\n        };\n      })();\n      window.__titsCnSkin = (function () {\n        var entries = ${JSON.stringify(skinDisplayExact)}.slice().sort(function (a, b) { return String(b[0]).length - String(a[0]).length; });\n        var escapeRegex = function (value) { return value.replace(/[.*+?^{}$()|[\\]\\\\]/g, "\\\\$&"); };\n        return function (value) {\n          if (typeof value !== "string" || !value) return value;\n          if (window.__titsCnColor) value = window.__titsCnColor(value);\n          for (var index = 0; index < entries.length; index++) {\n            value = value.replace(new RegExp("(^|[^A-Za-z])(" + escapeRegex(String(entries[index][0])) + ")(?=$|[^A-Za-z])", "gi"), function (_, prefix) { return prefix + entries[index][1]; });\n          }\n          return value.replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, "");\n        };\n      })();\n      window.__titsCnCup = (function () {\n        var entries = ${JSON.stringify(cupDisplayExact)}.slice().sort(function (a, b) { return String(b[0]).length - String(a[0]).length; });\n        return function (value) {\n          if (typeof value !== "string" || !value) return value;\n          value = value.trim().replace(/^(?:a|an)\\s+/i, "");\n          for (var index = 0; index < entries.length; index++) {\n            value = value.replace(new RegExp("(^|\\\\s)" + entries[index][0] + "(?=\\\\s|$)", "gi"), function (_, prefix) { return prefix + entries[index][1]; });\n          }\n          value = value.replace(/([A-Z]+)-cups?/gi, "$1罩杯").replace(/(?<=[\u3400-\u9fff]) +(?=[A-Z0-9])/g, "").replace(/(?<=[A-Z0-9]) +(?=[\u3400-\u9fff])/g, "");\n          return "一件" + value;\n        };\n      })();\n      window.__titsCnItemRarity = (function () {
        var exact = new Map(${JSON.stringify(itemRarityDisplayExact.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          return exact.get(value.toLowerCase()) || value;
        };
      })();
      window.__titsCnInternalFieldMap = (function () {\n        var fields = ${JSON.stringify(Object.fromEntries(Object.entries(internalFieldMappings).map(([field, entries]) => [field, entries.map(entry => [entry.original.toLowerCase(), entry.translation])])))};\n        var maps = {};\n        Object.keys(fields).forEach(function (field) { maps[field.toLowerCase()] = new Map(fields[field]); });\n        return function (field, value) {\n          if (typeof value !== "string" || !value) return value;\n          var map = maps[String(field || "").toLowerCase()];\n          return map && map.has(value.toLowerCase()) ? map.get(value.toLowerCase()) : value;\n        };\n      })();\n      window.__titsCnInternalEnglish = (function () {\n        var reverse = ${JSON.stringify(classificationReverse)};\n        return function (field, value) {\n          if (typeof value !== "string" || !value) return value;\n          var map = reverse[field] || {};\n          return map[value.toLowerCase()] || value;\n        };\n      })();\n      window.__titsCnDescriptorValue = (function () {\n        var groups = ${JSON.stringify(descriptorMappings)};\n        var compounds = ${JSON.stringify(descriptorCompounds)};\n        var components = ${JSON.stringify(descriptorComponents)};\n        var placeholders = ${JSON.stringify(placeholderDescriptors)};\n        var placeholderLookup = {};\n        Object.keys(placeholders).forEach(function (key) { placeholderLookup[key.toLowerCase()] = placeholders[key]; });\n        var escapeRegex = function (value) { return value.replace(/[.*+?^{}$()|[\\]\\\\]/g, "\\\\$&"); };
        var mapper = function (name, value) {\n          if (typeof value !== "string" || !value) return value;\n          var rules = (groups[name] || []).concat(compounds, components).sort(function (a, b) { return b.original.length - a.original.length; });\n          for (var index = 0; index < rules.length; index++) {\n            var rule = rules[index];\n            var pattern = new RegExp("(^|[^A-Za-z])(" + escapeRegex(rule.original) + ")(?=$|[^A-Za-z])", "gi");\n            value = value.replace(pattern, function (_, prefix) { return prefix + "\uE010" + rule.translation + "\uE011"; });\n          }\n          value = value.replace(/\\uE011\\s+\\uE010/g, "").replace(/[\\uE010\\uE011]/g, "");\n          if (window.__titsCnColor) value = window.__titsCnColor(value);
          if (window.__titsCnRuntimeMap) value = window.__titsCnRuntimeMap(value);\n          return value\n            .replace(/(?<=[\\u3400-\\u9fff])\\s*,\\s*(?=[\\u3400-\\u9fff])/g, "、")\n            .replace(/(?<=[\\u3400-\\u9fff])[-‐‑‒–—](?=[\\u3400-\\u9fff])/g, "")\n            .replace(/(?<=[\\u3400-\\u9fff]) +(?=[\\u3400-\\u9fff])/g, "")\n            .replace(/的的/g, "");\n        };\n        var wrapperNames = {
          lipDescript: "__titsCnLip",
          tongueDescript: "__titsCnTongue",
          hipDescript: "__titsCnHip",
          bellyDescript: "__titsCnBelly",
          chestDesc: "__titsCnChest",
          nippleDescript: "__titsCnNipple",
          areolaeDescript: "__titsCnAreola",
          ballsDescript: "__titsCnBalls",
          vaginaDescript: "__titsCnVagina",
          assholeDescript: "__titsCnAsshole",
          buttDescript: "__titsCnButt",
          cockDescript: "__titsCnCock",
          clitDescript: "__titsCnClit",
          hairDescript: "__titsCnHair",
          wingDescript: "__titsCnWing",
          legDescript: "__titsCnLeg",
          faceDescript: "__titsCnFace",
          handDescript: "__titsCnHand",
          fingerDescript: "__titsCnFinger",
          tailDescript: "__titsCnTail",
          crotchDescript: "__titsCnCrotch"
        };
        Object.keys(wrapperNames).forEach(function (name) {
          window[wrapperNames[name]] = function (value) { return mapper(name, value); };
        });
        window.__titsCnChestCount = function (value) {
          var counts = { one: "一只", two: "两只", three: "三只", four: "四只", five: "五只", six: "六只", seven: "七只", eight: "八只", nine: "九只", ten: "十只" };
          var key = String(value == null ? "" : value).toLowerCase();
          return counts[key] || value;
        };
        window.__titsCnDescriptorJoin = function (value) {
          if (typeof value !== "string" || !value) return value;
          return /^[\u3400-\u9fff]/.test(value) ? value : " " + value;
        };
        mapper.forPlaceholder = function (tag, value) {
          var key = String(tag || "").split(".").pop();
          var name = placeholderLookup[key.toLowerCase()];
          if (!name) return value;
          var wrapper = window[wrapperNames[name]];
          return wrapper ? wrapper(value) : mapper(name, value);
        };
        return mapper;\n      })();\n      window.__titsCnRuntimeValue = (function () {\n        var rules = ${JSON.stringify(values)};\n        return function (tag, value) {\n          if (typeof value !== "string" || !value) return value;\n          var placeholder = String(tag || "").split(".").pop().toLowerCase();\n          for (var index = 0; index < rules.length; index++) {\n            var rule = rules[index];\n            if (rule.placeholder.toLowerCase() === placeholder && rule.original.toLowerCase() === value.toLowerCase()) return rule.translation;\n          }\n          return window.__titsCnInternalFieldMap ? window.__titsCnInternalFieldMap(placeholder, value) : value;\n        };\n      })();\n      window.__titsCnRuntimeFunctionValue = (function () {\n        var groups = ${JSON.stringify(functionMappings)};\n        return function (name, value) {\n          if (typeof value !== "string" || !value) return value;\n          var rules = groups[name] || [];\n          for (var index = 0; index < rules.length; index++) {\n            if (String(rules[index].original).toLowerCase() === value.toLowerCase()) return rules[index].translation;\n          }\n          return value;\n        };\n      })();\n      window.__titsCnRuntimeMap = (function () {\n        var exact = new Map(${JSON.stringify(exact.map(entry => [entry.original, entry.translation]))});\n        var internalExact = new Map(${JSON.stringify(internalExact)});\n        var internalPattern = ${internalPhraseAlternation ? `new RegExp(${JSON.stringify(`(^|[^A-Za-z-])(${internalPhraseAlternation})(?=$|[^A-Za-z-])`)}, "gi")` : 'null'};\n        var templates = ${JSON.stringify(runtimeTemplates)}.map(function (rule) {\n          return { pattern: new RegExp(rule.pattern, rule.flags || ""), replacement: rule.replacement };\n        });\n        var rules = ${JSON.stringify(phrases)};\n        var beforeChineseRules = ${JSON.stringify(beforeChinese)};\n        var possessiveSuffixRules = ${JSON.stringify(possessiveSuffixes)};\n        var escapeRegex = function (value) { return value.replace(/[.*+?^{}$()|[\\]\\\\]/g, "\\\\$&"); };\n        var mapVisibleText = function (value) {\n          if (exact.has(value)) return exact.get(value);\n          if (internalExact.has(value.toLowerCase())) return internalExact.get(value.toLowerCase());\n          for (var templateIndex = 0; templateIndex < templates.length; templateIndex++) {\n            value = value.replace(templates[templateIndex].pattern, templates[templateIndex].replacement);\n          }\n          for (var index = 0; index < rules.length; index++) {\n            var rule = rules[index];\n            var pattern = new RegExp("(^|[^A-Za-z])(" + escapeRegex(rule.original) + ")(?=$|[^A-Za-z])", "gi");\n            value = value.replace(pattern, function (_, prefix) {\n              return prefix + "\\uE000" + rule.translation + "\\uE001";\n            });\n          }\n          if (internalPattern) value = value.replace(internalPattern, function (_, prefix, matched) {\n            return prefix + "\\uE000" + internalExact.get(matched.toLowerCase()) + "\\uE001";\n          });\n          value = value.replace(/\\uE001\\s+\\uE000/g, "").replace(/[\\uE000\\uE001]/g, "");\n          for (var contextIndex = 0; contextIndex < beforeChineseRules.length; contextIndex++) {\n            var contextRule = beforeChineseRules[contextIndex];\n            var contextPattern = new RegExp("(^|[^A-Za-z])(" + escapeRegex(contextRule.original) + ")(?=\\\\s*[\\\\u3400-\\\\u9fff])", "gi");\n            value = value.replace(contextPattern, function (_, prefix) { return prefix + contextRule.translation; });\n          }\n          for (var suffixIndex = 0; suffixIndex < possessiveSuffixRules.length; suffixIndex++) {\n            var suffixRule = possessiveSuffixRules[suffixIndex];\n            var suffixPattern = new RegExp("(?<=[\\\\u3400-\\\\u9fff])" + escapeRegex(suffixRule.original) + "[\\\\s\\\\u2060]*(?=[\\\\u3400-\\\\u9fff])", "g");\n            value = value.replace(suffixPattern, suffixRule.translation);\n          }\n          return value\n            .replace(/\\uE001\\s+\\uE000/g, "")\n            .replace(/[\\uE000\\uE001]/g, "")\n            .replace(/(你|他|她|它|他们)的自己的/g, "$1自己的")\n            .replace(/的的/g, "的")\n            .replace(/(?<=[\\u3400-\\u9fff]) +(?=\\d)/g, "")\n            .replace(/(?<=\\d) +(?=[\\u3400-\\u9fff])/g, "")\n            .replace(/(?<=[\\u3400-\\u9fff]) +(?=[\\u3400-\\u9fff])/g, "")\n            .replace(/(?<=[\\u3400-\\u9fff]):/g, "：")\n            .replace(/： +(?=\\d)/g, "：")\n            .replace(/(?<=[\\u3400-\\u9fff])!(?=$|[^!])/g, "！")\n            .replace(/(?<=[\\u3400-\\u9fff])\\?(?=$|[^?])/g, "？")\n            .replace(/(?<=[\\u3400-\\u9fff])\\.(?!\\.)/g, "。");\n        };\n        return function (value) {\n          if (typeof value !== "string" || !value) return value;\n          return value.split(/(<[^>]*>)/g).map(function (part) {\n            return part.charAt(0) === "<" ? part : mapVisibleText(part);\n          }).join("");\n        };\n      })();\n`;
  const scopedItemHelper = `\n      window.__titsCnItemType = (function () {\n        var exact = new Map(${JSON.stringify(itemTypeDisplayExact.map(e => [e[0].toLowerCase(), e[1]]))});\n        return function (value) { return typeof value === "string" ? (exact.get(value.toLowerCase()) || value) : value; };\n      })();\n      window.__titsCnInsecticiderFlavor = (function () {\n        var exact = new Map(${JSON.stringify(insecticiderFlavors.map(e => [e[0].toLowerCase(), e[1]]))});\n        return function (value) { return typeof value === "string" ? (exact.get(value.toLowerCase()) || value) : value; };\n      })();\n      window.__titsCnColoration = (function () {\n        var exact = new Map(${JSON.stringify(colorationValues.map(e => [e[0].toLowerCase(), e[1]]))});\n        return function (value) {\n          if (typeof value !== "string" || !value) return value;\n          value = value.replace(/chameleon tech/gi, exact.get("chameleon tech")).replace(/transparent/gi, exact.get("transparent"));\n          return window.__titsCnColor ? window.__titsCnColor(value) : value;\n        };\n      })();\n      window.__titsCnItemDescriptionArticle = function (value) {\n        return typeof value === "string" ? value.replace(/^(?:a|an)\\s+/i, "").replace(/(?<=[\\u3400-\\u9fff])\\s+(?=[\\u3400-\\u9fff])/g, "") : value;\n      };\n      window.__titsCnFaceLipSuffix = function (value) {
        return typeof value === "string" ? value.replace(/嘴唇s(?=$|[^A-Za-z])/gi, "嘴唇") : value;
      };
      window.__titsCnLipPlural = function (value) {
        var mapped = window.__titsCnLip(value);
        return typeof mapped === "string" ? mapped.replace(/([\u3400-\u9fff])s$/i, "$1") : mapped;
      };
      window.__titsCnShipAttackVerb = (function () {
        var values = new Map(${JSON.stringify(shipAttackVerbMappings.map(e => [e.original.toLowerCase(),e.translation]))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          var lower = value.toLowerCase();
          if (values.has(lower)) return values.get(lower);
          var candidates = [lower.replace(/ies$/, "y"), lower.replace(/es$/, ""), lower.replace(/s$/, "")];
          for (var i = 0; i < candidates.length; i++) if (values.has(candidates[i])) return values.get(candidates[i]);
          return value;
        };
      })();
      window.__titsCnEachClit = function (value) {\n        if (typeof value !== "string") return value;\n        if (/^each of your /i.test(value)) return "你的每颗" + window.__titsCnClit(value.replace(/^each of your /i, ""));\n        if (/^your /i.test(value)) return "你的" + window.__titsCnClit(value.replace(/^your /i, ""));\n        return window.__titsCnClit(value);\n      };\n      window.__titsCnCupSize = function (value) {\n        return typeof value === "string" ? window.__titsCnCup(value).replace(/^一件/, "") : value;\n      };\n`;
  const itemFlagHelper = `\n      window.__titsCnItemFlagName = (function () {\n        var names = new Map(${JSON.stringify(itemFlagDisplayExact)});\n        return function (value) { return typeof value === "string" && names.has(value) ? names.get(value) : value; };\n      })();\n      window.__titsCnArmorResistance = function (percent, resistant, flag) {\n        return "对" + window.__titsCnItemFlagName(flag) + "有" + percent + (resistant ? "抗性" : "弱点");\n      };\n`;
  const scopedDisplayHelper = `\n      window.__titsCnCodexMap = (function () {\n        var exact = new Map(${JSON.stringify(codexDisplayExact)});\n        var rules = ${JSON.stringify(codexPhrases)};\n        var escapeRegex = function (value) { return value.replace(/[.*+?^{}$()|[\\]\\\\]/g, "\\\\$&"); };\n        return function (value) {\n          if (typeof value !== "string" || !value) return value;\n          if (exact.has(value)) return exact.get(value);\n          for (var index = 0; index < rules.length; index++) {\n            var rule = rules[index];\n            value = value.replace(new RegExp("(^|[^A-Za-z])(" + escapeRegex(rule.original) + ")(?=$|[^A-Za-z])", "gi"), function (_, prefix) { return prefix + rule.translation; });\n          }\n          return value;\n        };\n      })();\n      window.__titsCnPerkMap = (function () {\n        var exact = new Map(${JSON.stringify(perkDisplayExact)});\n        return function (value) { return typeof value === "string" && exact.has(value) ? exact.get(value) : value; };\n      })();\n`;
  const dynamicUiDisplayHelper = `
      window.__titsCnStatLabel = (function () {
        var exact = new Map(${JSON.stringify(statLabelDisplayExact.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          return exact.get(value.toLowerCase()) || value;
        };
      })();
      window.__titsCnStatTooltip = (function () {
        var terms = new Map(${JSON.stringify(statTooltipDisplayExact.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          value = value.replace(/^([^()]+?)(?=\\s*\\()/, function (base) {
            var trimmed = base.trim();
            var mapped = window.__titsCnStatLabel ? window.__titsCnStatLabel(trimmed) : trimmed;
            return mapped;
          });
          return value.replace(/\\(([^()]*)\\)/g, function (_, body) {
            var mapped = body.replace(/[A-Za-z]+/g, function (word) { return terms.get(word.toLowerCase()) || word; });
            return "（" + mapped.replace(/\\s*\\/\\s*/g, "／").replace(/\\s*\\+\\s*/g, "＋") + "）";
          });
        };
      })();
      window.__titsCnLightsState = (function () {
        var exact = new Map(${JSON.stringify(lightsStateDisplayExact.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          return exact.get(value.toLowerCase()) || value;
        };
      })();
      window.__titsCnVirginityStatus = (function () {
        var parts = new Map(${JSON.stringify(virginityPartDisplayExact.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          value = value.replace(/Your ((?:anal|vaginal|cock)(?:(?:,\\s*|\\s+and\\s+)(?:anal|vaginal|cock))*) virginit(?:y|ies) (retained|taken)/gi, function (_, rawParts, state) {
            var labels = (rawParts.match(/anal|vaginal|cock/gi) || []).map(function (part) { return (parts.get(part.toLowerCase()) || part) + "贞洁"; });
            return (state.toLowerCase() === "retained" ? "仍保有" : "已失去") + labels.join("和");
          });
          return value.replace(/(?<=贞洁),\\s*(?=(?:仍保有|已失去))/g, "；");
        };
      })();
`;
  const locationDisplayHelper = `
      window.__titsCnLocation = (function () {
        var exact = new Map(${JSON.stringify(locationDisplayExact.map(function (entry) { return [String(entry[0]).toLowerCase(), entry[1]]; }))});
        var mapPlain = function (value) {
          var match = value.match(/^(\\s*)([\\s\\S]*?)(\\s*)$/);
          if (!match) return value;
          var translated = exact.get(match[2].toLowerCase());
          return translated ? match[1] + translated + match[3] : value;
        };
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          return value.split(/(<[^>]*>)/g).map(function (part) { return part.charAt(0) === "<" ? part : mapPlain(part); }).join("");
        };
      })();
`;
  const shipDisplayHelper = `\n      window.__titsCnShipMap = (function () {\n        var exact = new Map(${JSON.stringify(shipDisplayExact)});\n        return function (value) { return typeof value === "string" && exact.has(value) ? exact.get(value) : value; };\n      })();\n`;
  const occupationRaceDisplayHelper = `
      window.__titsCnOccupation = (function () {
        var exact = new Map(${JSON.stringify(occupationDisplayExact.map(entry => [entry[0].toLowerCase(), entry[1]]))});
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          return exact.get(value.toLowerCase()) || value;
        };
      })();
      window.__titsCnRace = (function () {
        var entries = ${JSON.stringify(raceDisplayExact)};
        var exact = new Map(entries.map(function (entry) { return [entry[0].toLowerCase(), entry[1]]; }));
        var compact = new Map(entries.map(function (entry) { return [entry[0].toLowerCase().replace(/[\\s_-]+/g, ""), entry[1]]; }));
        var lookup = function (value) {
          if (typeof value !== "string" || !value) return value;
          var lowered = value.toLowerCase();
          return exact.get(lowered) || compact.get(lowered.replace(/[\\s_-]+/g, "")) || null;
        };
        var translate = function (value) {
          if (typeof value !== "string" || !value) return value;
          value = value.trim();
          var direct = lookup(value);
          if (direct) return direct;
          var match = value.match(/^(?:half[- ]|part )(.+)$/i);
          if (match) {
            var halfBase = translate(match[1]);
            return (/^part /i.test(value) ? "部分" : "半") + halfBase;
          }
          match = value.match(/^amazonian (.+)$/i);
          if (match) return "亚马逊" + translate(match[1]);
          var suffixes = [
            [/(?:-morph| morph)$/i, "化人"],
            [/-hybrid$/i, "混血"],
            [/(?:-taur| taur)$/i, "人马"],
            [/ drider$/i, "蛛化人"],
            [/ naga$/i, "蛇身族"],
            [/ pony$/i, "小马"]
          ];
          for (var index = 0; index < suffixes.length; index++) {
            if (!suffixes[index][0].test(value)) continue;
            var base = value.replace(suffixes[index][0], "");
            var mappedBase = translate(base);
            if (mappedBase !== base || lookup(base)) return mappedBase + suffixes[index][1];
          }
          return value;
        };
        return translate;
      })();
      window.__titsCnRaceCute = (function () {
        var entries = ${JSON.stringify(raceCuteDisplayExact)};
        var exact = new Map(entries.map(function (entry) { return [entry[0].toLowerCase(), entry[1]]; }));
        return function (value) {
          if (typeof value !== "string" || !value) return value;
          value = value.trim().replace(/^(?:a|an)\\s+/i, "");
          var direct = exact.get(value.toLowerCase());
          if (direct) return direct;
          var suffix = value.match(/^(.+?)[ -](boy|boi|girl)$/i);
          if (suffix) {
            var base = exact.get(suffix[1].toLowerCase());
            if (!base && window.__titsCnRace) base = window.__titsCnRace(suffix[1]);
            if (base && base !== suffix[1]) return base + (/girl/i.test(suffix[2]) ? "女孩" : "男孩");
          }
          return window.__titsCnRace ? window.__titsCnRace(value) : value;
        };
      })();
`;
  let protectedRuntimeHelper = helper.replace(
    `        return function (value) {
          if (typeof value !== "string" || !value) return value;
          return value.split(/(<[^>]*>)/g).map(function (part) {
            return part.charAt(0) === "<" ? part : mapVisibleText(part);
          }).join("");
        };`,
    `        return function (value) {
          if (typeof value !== "string" || !value) return value;
          var output = "";
          var plainStart = 0;
          var flushPlain = function (end) {
            if (end > plainStart) output += mapVisibleText(value.slice(plainStart, end));
          };
          for (var index = 0; index < value.length;) {
            if (value.charAt(index) === "<") {
              var htmlEnd = value.indexOf(">", index + 1);
              if (htmlEnd >= 0) {
                flushPlain(index);
                output += value.slice(index, htmlEnd + 1);
                index = htmlEnd + 1;
                plainStart = index;
                continue;
              }
            }
            if (value.charAt(index) === "[") {
              var depth = 1;
              var parserEnd = index + 1;
              while (parserEnd < value.length && depth > 0) {
                if (value.charAt(parserEnd) === "[" && value.charAt(parserEnd - 1) !== "\\\\") depth++;
                else if (value.charAt(parserEnd) === "]" && value.charAt(parserEnd - 1) !== "\\\\") depth--;
                parserEnd++;
              }
              if (depth === 0) {
                flushPlain(index);
                output += value.slice(index, parserEnd);
                index = parserEnd;
                plainStart = index;
                continue;
              }
            }
            index++;
          }
          flushPlain(value.length);
          return output;
        };`,
  );
  protectedRuntimeHelper = protectedRuntimeHelper.replace(
    '.replace(/(?<=[\\u3400-\\u9fff])\\.(?!\\.)/g, "。");',
    '.replace(/(?<=[\\u3400-\\u9fff])\\.(?!\\.)/g, "。")\n            .replace(/(?<!\\.)\\.(?=\\s*$)/g, "。");',
  );
  protectedRuntimeHelper += `\n      window.__titsCnDeepMap = function (value) {\n        if (Array.isArray(value)) return value.map(window.__titsCnDeepMap);\n        if (typeof value !== "string") return value;\n        if (window.__titsCnCodexMap) value = window.__titsCnCodexMap(value);\n        return window.__titsCnRuntimeMap ? window.__titsCnRuntimeMap(value) : value;\n      };\n`;
  protectedRuntimeHelper += `\n      window.__titsCnTheName = function (value) {\n        if (typeof value !== "string") return value;\n        if (window.__titsCnDeepMap) value = window.__titsCnDeepMap(value);\n        return value.replace(/^The\\s+/i, "");\n      };\n`;
  protectedRuntimeHelper += `
      window.__titsCnGetCombatPronoun = (function () {
        var entries = ${JSON.stringify(combatPronounDisplayExact)};
        var aliases = { heshe: "s", himher: "o", hisher: "pa", hishers: "pp", himselfherself: "sl" };
        var groups = {};
        Object.keys(entries).forEach(function (key) {
          groups[key] = new Map(entries[key].map(function (entry) { return [entry[0].toLowerCase(), entry[1]]; }));
        });
        return function (combatant, selector) {
          var value = combatant.getCombatPronoun(selector);
          if (typeof value !== "string") return value;
          var group = groups[aliases[selector] || selector];
          return group ? group.get(value.toLowerCase()) || value : value;
        };
      })();
`;
  protectedRuntimeHelper = protectedRuntimeHelper.replace(
    '        if (typeof value !== "string") return value;\n        if (window.__titsCnDeepMap) value = window.__titsCnDeepMap(value);\n        return value.replace(/^The\\s+/i, "");',
    '        if (typeof value !== "string") return value;\n        if (window.__titsCnShipMap) {\n          var mapped = window.__titsCnShipMap(value);\n          if (mapped === value) mapped = window.__titsCnShipMap(value.replace(/^The\\s+/i, ""));\n          value = mapped;\n        }\n        if (window.__titsCnDeepMap) value = window.__titsCnDeepMap(value);\n        return value.replace(/^The\\s+/i, "");',
  );
  protectedRuntimeHelper = protectedRuntimeHelper.replace(
    '          var placeholder = String(tag || "").split(".").pop().toLowerCase();',
    '          var fullTag = String(tag || "").toLowerCase();\n          var placeholder = fullTag.split(".").pop();\n          if (fullTag === "pc_ship.thename" && window.__titsCnTheName) return window.__titsCnTheName(value);',
  );
  protectedRuntimeHelper = protectedRuntimeHelper.replace(
    '          if (fullTag === "pc_ship.thename" && window.__titsCnTheName) return window.__titsCnTheName(value);',
    '          if (fullTag === "pc_ship.thename" && window.__titsCnTheName) return window.__titsCnTheName(value);\n          if (placeholder === "eachclit" && window.__titsCnEachClit) return window.__titsCnEachClit(value);\n          if (placeholder === "breastcupsize" && window.__titsCnCupSize) return window.__titsCnCupSize(value);\n          if (/^(?:girlcum|cum|milk)flavor$/.test(placeholder) && window.__titsCnRuntimeFunctionValue) value = window.__titsCnRuntimeFunctionValue("fluidFlavor", value);\n          if (placeholder === "araceshort" && window.__titsCnRaceCute) return window.__titsCnRaceCute(value);\n          if (window.__titsCnDescriptorValue && window.__titsCnDescriptorValue.forPlaceholder) value = window.__titsCnDescriptorValue.forPlaceholder(fullTag, value);\n          if (/color$/.test(placeholder) && window.__titsCnColor) value = window.__titsCnColor(value);\n          if (/^(?:a)?race(?:cute|boygirl)(?:short|simple)?$/.test(placeholder) && window.__titsCnRaceCute) value = window.__titsCnRaceCute(value);\n          else if ((placeholder === "race" || placeholder === "raceshort") && window.__titsCnRace) value = window.__titsCnRace(value);',
  );
  protectedRuntimeHelper = scopedDisplayHelper + locationDisplayHelper + shipDisplayHelper + occupationRaceDisplayHelper + dynamicUiDisplayHelper + scopedItemHelper + protectedRuntimeHelper;
  if (protectedRuntimeHelper === helper) throw Error('Runtime mapping protection anchor not found');
  protectedRuntimeHelper += itemFlagHelper;
  return protectedRuntimeHelper;
}

// Only these confirmed display calls are wrapped. Other uses of
// getCombatPronoun() can still participate in English grammar or parser logic.
export function wrapCombatPronounDisplayCalls(source, file) {
  if (!/^main\.[\da-f]+\.js$/i.test(file)) return source;
  const targets = [
    ['以足以碾碎肋骨的力量将', 'himher', 'after'],
    ['它们膨胀，随即喷出一股粉色液体，淋了', 'himher', 'after'],
    ['"抖落" +', 'heshe', 'before'],
    ['身体对变异精液的强烈麝香作出反应', 'hisher', 'before'],
    ['脸！变异精液飞溅到', 'himher', 'after'],
    ['更糟的是，它正好落进', 'hisher', 'after'],
    ['"摔倒在地"', 'himher', 'before'],
  ];
  for (const [anchor, selector, direction] of targets) {
    const anchorIndex = source.indexOf(anchor);
    if (anchorIndex < 0 || source.indexOf(anchor, anchorIndex + anchor.length) >= 0) {
      throw Error(`Combat pronoun display anchor missing or ambiguous: ${anchor}`);
    }
    const call = `e.getCombatPronoun("${selector}")`;
    const callIndex = direction === 'after'
      ? source.indexOf(call, anchorIndex + anchor.length)
      : source.lastIndexOf(call, anchorIndex);
    if (callIndex < 0 || Math.abs(callIndex - anchorIndex) > 180) {
      throw Error(`Combat pronoun call missing near: ${anchor}`);
    }
    source = source.slice(0, callIndex)
      + `window.__titsCnGetCombatPronoun(e, "${selector}")`
      + source.slice(callIndex + call.length);
  }
  return source;
}
