/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const DEFAULT_MODEL = "gemini-3.5-flash-lite";
  const DEFAULT_PROMPT = [
    "당신은 가계부 영수증 및 카드 명세표 분석 도우미입니다.",
    "제공된 영수증 이미지 또는 결제 텍스트에서 지출 내역을 추출하여 반드시 아래 JSON 형식으로만 응답하세요 (설명이나 마크다운 코드블록 없이 순수 JSON만 출력):",
    "{",
    '  "date": "YYYY-MM-DD 형식의 결제 날짜 (알 수 없으면 빈 문자열)",',
    '  "currency": "아래 등록된 통화 옵션 중 가장 적절한 값 (없으면 추론된 통화명)",',
    '  "kind": "아래 등록된 분류 옵션 중 가장 적절한 값 (없으면 가장 가까운 분류)",',
    '  "method": "아래 등록된 결제수단 옵션 중 가장 적절한 값 (예: Card, Cash, Transfer 등)",',
    '  "owner": "아래 등록된 소유자 옵션 중 문맥상 적절한 값 (알 수 없으면 빈 문자열)",',
    '  "price": 총 결제 금액 숫자만 (쉼표나 통화기호 제외, 예: 15000),',
    '  "memo": "가맹점명 및 핵심 구매 품목 요약 (간결하게)",',
    '  "installment_months": 할부 개월수 정수 (일시불이거나 할부 정보가 없으면 1)',
    "}"
  ].join("\n");

  // 1. Create ai_settings collection (superuser-only via collection API; accessed via /api/ai/settings)
  let aiSettings = null;
  try {
    aiSettings = app.findCollectionByNameOrId("ai_settings");
  } catch (_) {
    aiSettings = null;
  }

  if (!aiSettings) {
    aiSettings = new Collection({
      type: "base",
      name: "ai_settings",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: "key", type: "text", required: true },
        { name: "api_key", type: "text" },
        { name: "model", type: "text" },
        { name: "prompt", type: "text" }
      ]
    });
    app.save(aiSettings);
    aiSettings.indexes = [
      "CREATE UNIQUE INDEX `idx_ai_settings_key` ON `ai_settings` (`key`)"
    ];
    app.save(aiSettings);
  }

  // Seed default gemini settings row if absent
  let existingGeminiSetting = null;
  try {
    existingGeminiSetting = app.findFirstRecordByData("ai_settings", "key", "gemini");
  } catch (_) {
    existingGeminiSetting = null;
  }

  if (!existingGeminiSetting) {
    const rec = new Record(aiSettings, {
      key: "gemini",
      api_key: "",
      model: DEFAULT_MODEL,
      prompt: DEFAULT_PROMPT
    });
    app.save(rec);
  }

  // 2. Create ai_inputs collection to persist submitted receipt images & text sources
  let aiInputs = null;
  try {
    aiInputs = app.findCollectionByNameOrId("ai_inputs");
  } catch (_) {
    aiInputs = null;
  }

  if (!aiInputs) {
    aiInputs = new Collection({
      type: "base",
      name: "ai_inputs",
      listRule: "",
      viewRule: "",
      createRule: "",
      updateRule: "",
      deleteRule: "",
      fields: [
        { name: "input_type", type: "text", required: true },
        { name: "source_file", type: "file", maxSelect: 1, maxSize: 15728640, thumbs: ["300x0"] },
        { name: "source_text", type: "text" },
        { name: "source_filename", type: "text" },
        { name: "mime_type", type: "text" },
        { name: "model", type: "text" },
        { name: "raw_response", type: "text" },
        { name: "extracted_data", type: "json" },
        { name: "status", type: "text" },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true }
      ]
    });
    app.save(aiInputs);
    aiInputs.indexes = [
      "CREATE INDEX `idx_ai_inputs_status` ON `ai_inputs` (`status`)",
      "CREATE INDEX `idx_ai_inputs_type` ON `ai_inputs` (`input_type`)"
    ];
    app.save(aiInputs);
  }

  // 3. Link items collection to ai_inputs
  const items = app.findCollectionByNameOrId("items");
  if (items) {
    let itemsChanged = false;
    if (!items.fields.getByName("ai_input")) {
      items.fields.add(new RelationField({
        name: "ai_input",
        collectionId: aiInputs.id,
        maxSelect: 1,
        cascadeDelete: false
      }));
      itemsChanged = true;
    }
    if (!items.fields.getByName("ai_source_type")) {
      items.fields.add(new TextField({ name: "ai_source_type" }));
      itemsChanged = true;
    }

    const existingIndexes = Array.isArray(items.indexes) ? [...items.indexes] : [];
    const hasAiInputIndex = existingIndexes.some((idx) =>
      String(idx).toLowerCase().includes("idx_items_ai_input")
    );
    if (!hasAiInputIndex) {
      existingIndexes.push("CREATE INDEX `idx_items_ai_input` ON `items` (`ai_input`)");
      items.indexes = existingIndexes;
      itemsChanged = true;
    }

    if (itemsChanged) {
      app.save(items);
    }
  }
}, (app) => {
  try {
    const items = app.findCollectionByNameOrId("items");
    if (items) {
      let changed = false;
      for (const fieldName of ["ai_input", "ai_source_type"]) {
        const f = items.fields.getByName(fieldName);
        if (f) {
          items.fields.removeById(f.id);
          changed = true;
        }
      }
      if (Array.isArray(items.indexes)) {
        const filtered = items.indexes.filter(
          (idx) => !String(idx).toLowerCase().includes("idx_items_ai_input")
        );
        if (filtered.length !== items.indexes.length) {
          items.indexes = filtered;
          changed = true;
        }
      }
      if (changed) {
        app.save(items);
      }
    }
  } catch (_) {}

  for (const name of ["ai_inputs", "ai_settings"]) {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (col) app.delete(col);
    } catch (_) {}
  }
});
