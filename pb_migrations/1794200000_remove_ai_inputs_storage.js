/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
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

  try {
    const aiInputs = app.findCollectionByNameOrId("ai_inputs");
    if (aiInputs) {
      app.delete(aiInputs);
    }
  } catch (_) {}

  try {
    const geminiRec = app.findFirstRecordByData("ai_settings", "key", "gemini");
    if (geminiRec) {
      const legacyLines = [
        '  "owner": "아래 등록된 소유자 옵션 중 문맥상 적절한 값 (알 수 없으면 빈 문자열)",',
        '  "memo": "가맹점명 및 핵심 구매 품목 요약 (간결하게)",',
        '  "method": "아래 등록된 결제수단 옵션 중 가장 적절한 값 (예: Card, Cash, Transfer 등)",'
      ];
      const currentPrompt = String(geminiRec.get("prompt") || "");
      const cleanedPrompt = currentPrompt
        .split(/\r?\n/)
        .filter((line) => !legacyLines.includes(line))
        .join("\n");
      if (cleanedPrompt !== currentPrompt) {
        geminiRec.set("prompt", cleanedPrompt);
        app.save(geminiRec);
      }
    }
  } catch (_) {}
}, (app) => {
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
});
