/// <reference path="../pb_data/types.d.ts" />

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const AVAILABLE_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (추천 · 기본값)" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (고성능 · 추론)" },
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro (Preview · 고정밀)" },
  { id: "gemini-3-flash-preview", label: "Gemini 3 Flash (Preview)" }
];

const LEGACY_OWNER_PROMPT_LINE = '  "owner": "아래 등록된 소유자 옵션 중 문맥상 적절한 값 (알 수 없으면 빈 문자열)",';
const LEGACY_MEMO_PROMPT_LINE = '  "memo": "가맹점명 및 핵심 구매 품목 요약 (간결하게)",';
const LEGACY_METHOD_PROMPT_LINE = '  "method": "아래 등록된 결제수단 옵션 중 가장 적절한 값 (예: Card, Cash, Transfer 등)",';

const DEFAULT_PROMPT = [
  "당신은 가계부 영수증 및 카드 명세표 분석 도우미입니다.",
  "제공된 영수증 이미지 또는 결제 텍스트에서 지출 내역을 추출하여 반드시 아래 JSON 형식으로만 응답하세요 (설명이나 마크다운 코드블록 없이 순수 JSON만 출력):",
  "{",
  '  "date": "YYYY-MM-DD 형식의 결제 날짜 (알 수 없으면 빈 문자열)",',
  '  "currency": "아래 등록된 통화 옵션 중 가장 적절한 값 (없으면 추론된 통화명)",',
  '  "kind": "아래 등록된 분류 옵션 중 가장 적절한 값 (없으면 가장 가까운 분류)",',
  '  "price": 총 결제 금액 숫자만 (쉼표나 통화기호 제외, 예: 15000),',
  '  "installment_months": 할부 개월수 정수 (일시불이거나 할부 정보가 없으면 1)',
  "}"
].join("\n");

function maskApiKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "••••";
  return s.slice(0, 4) + "••••••" + s.slice(-4);
}

function bytesToBase64(bytes) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const len = bytes && bytes.length ? bytes.length : 0;
  const chunks = [];
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i] & 0xff;
    const hasB1 = i + 1 < len;
    const hasB2 = i + 2 < len;
    const b1 = hasB1 ? (bytes[i + 1] & 0xff) : 0;
    const b2 = hasB2 ? (bytes[i + 2] & 0xff) : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    chunks.push(
      alphabet.charAt((triple >> 18) & 0x3f) +
      alphabet.charAt((triple >> 12) & 0x3f) +
      (hasB1 ? alphabet.charAt((triple >> 6) & 0x3f) : "=") +
      (hasB2 ? alphabet.charAt(triple & 0x3f) : "=")
    );
  }
  return chunks.join("");
}

function inferImageMimeType(filename, providedMime) {
  const mime = String(providedMime || "").trim().toLowerCase();
  if (mime.indexOf("image/") === 0) {
    return mime;
  }
  const lower = String(filename || "").trim().toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".heif")) return "image/heif";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "";
}

function inferTextMimeType(filename, providedMime) {
  const mime = String(providedMime || "").trim().toLowerCase();
  if (mime.indexOf("text/") === 0 || mime === "application/json") {
    return mime;
  }
  const lower = String(filename || "").trim().toLowerCase();
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".json")) return "application/json";
  if (lower.endsWith(".md")) return "text/markdown";
  return "text/plain";
}

function localToday() {
  const now = new Date();
  return (
    String(now.getFullYear()).padStart(4, "0") +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(now.getDate()).padStart(2, "0")
  );
}

function getGroupedOptions(app) {
  const grouped = {
    currencies: [],
    kinds: [],
    methods: [],
    owners: []
  };
  try {
    const records = app.findAllRecords("options");
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const cat = String(rec.get("category") || "").trim().toLowerCase();
      const opt = String(rec.get("option") || "").trim();
      if (!opt) continue;
      if (cat === "currency" || cat === "country") {
        if (grouped.currencies.indexOf(opt) === -1) grouped.currencies.push(opt);
      } else if (cat === "kind") {
        if (grouped.kinds.indexOf(opt) === -1) grouped.kinds.push(opt);
      } else if (cat === "method") {
        if (grouped.methods.indexOf(opt) === -1) grouped.methods.push(opt);
      } else if (cat === "owner") {
        if (grouped.owners.indexOf(opt) === -1) grouped.owners.push(opt);
      }
    }
  } catch (_) {}
  return grouped;
}

function buildRuntimePrompt(userPrompt, groupedOptions, todayStr) {
  const basePrompt = String(userPrompt || "").trim() || DEFAULT_PROMPT;
  const opts = groupedOptions || {};
  const formatOpts = (arr) => (arr && arr.length > 0 ? arr.join(", ") : "(등록된 옵션 없음)");
  return [
    basePrompt,
    "",
    "[참고: 현재 가계부에 등록된 옵션 및 기준 정보]",
    "- 오늘 날짜: " + (todayStr || localToday()),
    "- 등록된 통화(currency): " + formatOpts(opts.currencies),
    "- 등록된 분류(kind): " + formatOpts(opts.kinds),
    "- 등록된 결제수단(method): " + formatOpts(opts.methods),
    "- 등록된 소유자(owner): " + formatOpts(opts.owners),
    "- 연도가 생략된 날짜(예: 11/15)는 오늘 날짜 기준 가장 가까운 과거 또는 현재 연도로 보정하세요."
  ].join("\n");
}

function extractCandidateText(geminiJson) {
  if (!geminiJson || !Array.isArray(geminiJson.candidates) || geminiJson.candidates.length === 0) {
    return "";
  }
  const candidate = geminiJson.candidates[0];
  const parts = candidate && candidate.content && Array.isArray(candidate.content.parts)
    ? candidate.content.parts
    : [];

  const nonThoughtTexts = [];
  const allTexts = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part || typeof part.text !== "string") continue;
    allTexts.push(part.text);
    if (part.thought !== true) {
      nonThoughtTexts.push(part.text);
    }
  }

  if (nonThoughtTexts.length > 0) {
    return nonThoughtTexts.join("\n").trim();
  }
  return allTexts.join("\n").trim();
}

function parseJsonFromAiText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;

  // Strip optional markdown fences
  let cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
      return parsed[0];
    }
  } catch (_) {}

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      const parsedSlice = JSON.parse(slice);
      if (parsedSlice && typeof parsedSlice === "object" && !Array.isArray(parsedSlice)) {
        return parsedSlice;
      }
    } catch (_) {}
  }

  return null;
}

function normalizeDateString(rawDate) {
  const s = String(rawDate || "").trim();
  if (!s) return "";
  const match = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s);
  if (!match) return "";
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return "";
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  ) {
    return "";
  }
  return (
    String(y).padStart(4, "0") +
    "-" +
    String(m).padStart(2, "0") +
    "-" +
    String(d).padStart(2, "0")
  );
}

function normalizePriceNumber(rawPrice) {
  if (typeof rawPrice === "number") {
    return Number.isFinite(rawPrice) && rawPrice >= 0
      ? Math.round(rawPrice * 1000000) / 1000000
      : 0;
  }
  const str = String(rawPrice || "").trim();
  if (!str) return 0;
  const cleaned = str.replace(/,/g, "");
  const match = /-?\d+(?:\.\d+)?/.exec(cleaned);
  if (!match) return 0;
  const num = Number(match[0]);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 1000000) / 1000000;
}

function matchRegisteredOption(rawVal, optionsList, aliasGroups) {
  const val = String(rawVal || "").trim();
  if (!val) return "";
  const list = Array.isArray(optionsList) ? optionsList : [];
  if (list.length === 0) return val;

  // 1. Exact match
  for (let i = 0; i < list.length; i++) {
    if (list[i] === val) return list[i];
  }
  // 2. Case-insensitive match
  const lower = val.toLowerCase();
  for (let i = 0; i < list.length; i++) {
    if (String(list[i]).toLowerCase() === lower) return list[i];
  }
  // 3. Alias group match against registered options
  if (Array.isArray(aliasGroups)) {
    for (let g = 0; g < aliasGroups.length; g++) {
      const group = aliasGroups[g];
      let valMatchesGroup = false;
      for (let k = 0; k < group.length; k++) {
        const token = group[k].toLowerCase();
        if (lower === token || lower.indexOf(token) !== -1) {
          valMatchesGroup = true;
          break;
        }
      }
      if (valMatchesGroup) {
        for (let i = 0; i < list.length; i++) {
          const optLower = String(list[i]).toLowerCase();
          for (let k = 0; k < group.length; k++) {
            const token = group[k].toLowerCase();
            if (optLower === token || optLower.indexOf(token) !== -1) {
              return list[i];
            }
          }
        }
      }
    }
  }
  return val;
}

function normalizeExtractedExpense(rawObj, groupedOptions) {
  const obj = rawObj && typeof rawObj === "object" ? rawObj : {};
  const opts = groupedOptions || {};

  const currencyAliases = [
    ["korea", "krw", "won", "원", "₩", "한국", "대한민국"],
    ["usa", "usd", "dollar", "달러", "$", "미국"],
    ["japan", "jpy", "yen", "엔", "¥", "일본"],
    ["europe", "eur", "euro", "유로", "€", "유럽"]
  ];
  const kindAliases = [
    ["food", "식비", "음식", "외식", "식당", "카페", "커피", "배달"],
    ["living", "생활", "생활비", "생필품", "마트"],
    ["transport", "교통", "택시", "버스", "지하철", "주유", "철도"],
    ["shopping", "쇼핑", "의류", "온라인쇼핑"],
    ["utility", "공과금", "통신", "관리비", "전기", "수도", "가스"],
    ["medical", "의료", "병원", "약국", "건강"],
    ["etc", "기타"]
  ];
  const methodAliases = [
    ["card", "카드", "신용카드", "체크카드", "credit", "debit"],
    ["cash", "현금"],
    ["transfer", "이체", "계좌이체", "송금", "무통장"]
  ];

  const rawMonths = Number(obj.installment_months);
  const installmentMonths =
    Number.isInteger(rawMonths) && rawMonths >= 2 && rawMonths <= 120
      ? rawMonths
      : 1;

  return {
    date: normalizeDateString(obj.date),
    currency: matchRegisteredOption(obj.currency || obj.country, opts.currencies, currencyAliases),
    kind: matchRegisteredOption(obj.kind, opts.kinds, kindAliases),
    method: matchRegisteredOption(obj.method, opts.methods, methodAliases),
    owner: matchRegisteredOption(obj.owner, opts.owners, null),
    price: normalizePriceNumber(obj.price),
    memo: String(obj.memo || "").trim(),
    installment_months: installmentMonths
  };
}

function getOrCreateAiSettings(app) {
  let rec = null;
  try {
    rec = app.findFirstRecordByData("ai_settings", "key", "gemini");
  } catch (_) {
    rec = null;
  }

  if (!rec) {
    const col = app.findCollectionByNameOrId("ai_settings");
    rec = new Record(col, {
      key: "gemini",
      api_key: "",
      model: DEFAULT_MODEL,
      prompt: DEFAULT_PROMPT
    });
    app.save(rec);
  } else {
    const legacyLines = [
      LEGACY_OWNER_PROMPT_LINE,
      LEGACY_MEMO_PROMPT_LINE,
      LEGACY_METHOD_PROMPT_LINE
    ];
    const currentPrompt = String(rec.get("prompt") || "");
    if (legacyLines.some((line) => currentPrompt.indexOf(line) !== -1)) {
      const cleanedPrompt = currentPrompt
        .split(/\r?\n/)
        .filter((line) => !legacyLines.includes(line))
        .join("\n");
      if (cleanedPrompt !== currentPrompt) {
        rec.set("prompt", cleanedPrompt);
        app.save(rec);
      }
    }
  }
  return rec;
}

function serializeSettings(rec) {
  const apiKey = rec ? String(rec.get("api_key") || "").trim() : "";
  const model = (rec && String(rec.get("model") || "").trim()) || DEFAULT_MODEL;
  const prompt = (rec && String(rec.get("prompt") || "").trim()) || DEFAULT_PROMPT;

  return {
    success: true,
    hasApiKey: Boolean(apiKey),
    apiKeyMasked: maskApiKey(apiKey),
    model: model,
    prompt: prompt,
    defaultModel: DEFAULT_MODEL,
    defaultPrompt: DEFAULT_PROMPT,
    availableModels: AVAILABLE_MODELS
  };
}

module.exports = {
  DEFAULT_MODEL,
  AVAILABLE_MODELS,
  DEFAULT_PROMPT,
  maskApiKey,
  bytesToBase64,
  inferImageMimeType,
  inferTextMimeType,
  localToday,
  getGroupedOptions,
  buildRuntimePrompt,
  extractCandidateText,
  parseJsonFromAiText,
  normalizeDateString,
  normalizePriceNumber,
  normalizeExtractedExpense,
  getOrCreateAiSettings,
  serializeSettings
};
