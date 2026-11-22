/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hooks for Gemini AI Receipt/Text Analysis & Settings
 * - GET  /api/ai/settings : Retrieve masked AI configuration and defaults
 * - POST /api/ai/settings : Update API key, model, and prompt
 * - POST /api/ai/test     : Test Gemini AI server connectivity and credentials
 * - POST /api/ai/analyze  : Analyze uploaded image or text via Gemini API without persisting sources
 *
 * Note: PocketBase executes callbacks in isolated Goja VM scopes,
 * so shared helpers are loaded via require(__hooks + "/ai_shared.js") inside each callback.
 */

routerAdd("GET", "/api/ai/settings", (e) => {
  try {
    const shared = require(__hooks + "/ai_shared.js");
    const rec = shared.getOrCreateAiSettings($app);
    return e.json(200, shared.serializeSettings(rec));
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});

routerAdd("POST", "/api/ai/settings", (e) => {
  try {
    const shared = require(__hooks + "/ai_shared.js");
    const body = e.requestInfo().body || {};
    const rec = shared.getOrCreateAiSettings($app);

    if (body.clearApiKey === true) {
      rec.set("api_key", "");
    } else if (typeof body.apiKey === "string" && body.apiKey.trim() !== "") {
      rec.set("api_key", body.apiKey.trim());
    }

    if (body.model !== undefined) {
      const modelVal = String(body.model || "").trim();
      if (modelVal) {
        if (!/^[a-zA-Z0-9._-]+$/.test(modelVal)) {
          return e.json(400, { success: false, error: "유효하지 않은 모델 이름입니다." });
        }
        rec.set("model", modelVal);
      } else {
        rec.set("model", shared.DEFAULT_MODEL);
      }
    }

    if (body.prompt !== undefined) {
      const promptVal = String(body.prompt || "").trim();
      rec.set("prompt", promptVal || shared.DEFAULT_PROMPT);
    }

    $app.save(rec);

    const payload = shared.serializeSettings(rec);
    payload.message = "AI 설정이 저장되었습니다.";
    return e.json(200, payload);
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});

routerAdd("POST", "/api/ai/test", (e) => {
  try {
    const shared = require(__hooks + "/ai_shared.js");
    const settingsRec = shared.getOrCreateAiSettings($app);

    let body = {};
    try {
      body = e.requestInfo().body || {};
    } catch (_) {
      body = {};
    }

    const bodyKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const apiKey = bodyKey || String(settingsRec.get("api_key") || "").trim();
    if (!apiKey) {
      return e.json(400, {
        success: false,
        code: "API_KEY_MISSING",
        error: "Gemini API Key가 설정되지 않았습니다. API Key를 입력한 뒤 연결 테스트를 실행해 주세요."
      });
    }

    const bodyModel = typeof body.model === "string" ? body.model.trim() : "";
    if (bodyModel && !/^[a-zA-Z0-9._-]+$/.test(bodyModel)) {
      return e.json(400, { success: false, error: "유효하지 않은 모델 이름입니다." });
    }
    const model = bodyModel || String(settingsRec.get("model") || "").trim() || shared.DEFAULT_MODEL;

    const geminiBaseUrl = String($os.getenv("GEMINI_API_BASE_URL") || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
    const geminiUrl = geminiBaseUrl + "/v1beta/models/" + encodeURIComponent(model) + ":generateContent";

    const startedAt = Date.now();
    const geminiRes = $http.send({
      url: geminiUrl,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: 'Respond with {"status":"ok"}' }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 16
        }
      }),
      timeout: 20
    });
    const latencyMs = Math.max(0, Date.now() - startedAt);

    if (geminiRes.statusCode < 200 || geminiRes.statusCode >= 300) {
      let errMsg = "";
      try {
        const errJson = geminiRes.json || JSON.parse(toString(geminiRes.body));
        errMsg = errJson && errJson.error && errJson.error.message ? String(errJson.error.message) : "";
      } catch (_) {}

      if (geminiRes.statusCode === 401 || geminiRes.statusCode === 403) {
        return e.json(502, {
          success: false,
          error: "Gemini API 인증에 실패했습니다. API Key를 확인해 주세요." + (errMsg ? " (" + errMsg + ")" : "")
        });
      }
      if (geminiRes.statusCode === 429) {
        return e.json(502, {
          success: false,
          error: "Gemini API 요청 한도(Quota)를 초과했습니다. 잠시 후 다시 시도해 주세요." + (errMsg ? " (" + errMsg + ")" : "")
        });
      }
      if (geminiRes.statusCode === 404) {
        return e.json(502, {
          success: false,
          error: "선택한 Gemini 모델(" + model + ")을 찾을 수 없습니다. 설정에서 모델을 확인해 주세요."
        });
      }
      return e.json(502, {
        success: false,
        error: "Gemini API 연결 오류 (HTTP " + geminiRes.statusCode + ")" + (errMsg ? ": " + errMsg : "")
      });
    }

    return e.json(200, {
      success: true,
      model: model,
      latencyMs: latencyMs,
      message: "AI 서버(" + model + ") 연결에 성공했습니다."
    });
  } catch (err) {
    return e.json(502, { success: false, error: "AI 서버 연결 실패: " + String(err) });
  }
});

routerAdd("POST", "/api/ai/analyze", (e) => {
  try {
    const shared = require(__hooks + "/ai_shared.js");
    const settingsRec = shared.getOrCreateAiSettings($app);
    const apiKey = String(settingsRec.get("api_key") || "").trim();

    if (!apiKey) {
      return e.json(400, {
        success: false,
        code: "API_KEY_MISSING",
        error: "Gemini API Key가 설정되지 않았습니다. 설정(⚙️) → AI 설정 탭에서 API Key를 입력해 주세요."
      });
    }

    const model = String(settingsRec.get("model") || "").trim() || shared.DEFAULT_MODEL;
    const userPrompt = String(settingsRec.get("prompt") || "").trim() || shared.DEFAULT_PROMPT;

    let body = {};
    try {
      body = e.requestInfo().body || {};
    } catch (_) {
      body = {};
    }

    let uploadedFiles = [];
    try {
      uploadedFiles = e.findUploadedFiles("file") || [];
    } catch (_) {
      uploadedFiles = [];
    }
    const uploadedFile = uploadedFiles.length > 0 ? uploadedFiles[0] : null;

    let inputType = String(body.inputType || "").trim().toLowerCase();
    if (inputType !== "image" && inputType !== "text") {
      if (uploadedFile && shared.inferImageMimeType(uploadedFile.originalName || uploadedFile.name, body.mimeType)) {
        inputType = "image";
      } else if (body.text || uploadedFile) {
        inputType = "text";
      } else {
        inputType = "image";
      }
    }

    let sourceText = "";
    let sourceFilename = "";
    let mimeType = "";
    let imageBase64 = "";

    if (inputType === "image") {
      if (!uploadedFile) {
        return e.json(400, { success: false, error: "분석할 이미지 파일을 선택하거나 드래그해 주세요." });
      }
      sourceFilename = String(uploadedFile.originalName || uploadedFile.name || "receipt.png");
      if (uploadedFile.size <= 0) {
        return e.json(400, { success: false, error: "빈 이미지 파일은 분석할 수 없습니다." });
      }
      if (uploadedFile.size > 15728640) {
        return e.json(400, { success: false, error: "이미지 파일 크기는 15MB 이하여야 합니다." });
      }

      mimeType = shared.inferImageMimeType(sourceFilename, body.mimeType);
      if (!mimeType) {
        return e.json(400, { success: false, error: "지원되는 이미지 파일(PNG, JPG, WEBP, GIF, HEIC)만 업로드할 수 있습니다." });
      }

      const rawBase64 = String(body.imageBase64 || "").trim();
      if (rawBase64) {
        imageBase64 = rawBase64.replace(/^data:[^;]+;base64,/i, "").trim();
      }

      if (!imageBase64) {
        let reader = null;
        let bytes = null;
        try {
          reader = uploadedFile.reader.open();
          bytes = toBytes(reader);
        } finally {
          if (reader) {
            try { reader.close(); } catch (_) {}
          }
        }
        if (!bytes || bytes.length === 0) {
          return e.json(400, { success: false, error: "이미지 파일 데이터를 읽을 수 없습니다." });
        }
        imageBase64 = shared.bytesToBase64(bytes);
      }
    } else {
      sourceText = String(body.text || "").trim();
      if (uploadedFile) {
        sourceFilename = String(uploadedFile.originalName || uploadedFile.name || "input.txt");
        mimeType = shared.inferTextMimeType(sourceFilename, body.mimeType);
        if (uploadedFile.size > 15728640) {
          return e.json(400, { success: false, error: "텍스트 파일 크기는 15MB 이하여야 합니다." });
        }
        let reader = null;
        let bytes = null;
        try {
          reader = uploadedFile.reader.open();
          bytes = toBytes(reader);
        } finally {
          if (reader) {
            try { reader.close(); } catch (_) {}
          }
        }
        if (!sourceText && bytes && bytes.length > 0) {
          sourceText = toString(bytes).trim();
        }
      } else {
        mimeType = "text/plain";
      }

      if (!sourceText) {
        return e.json(400, { success: false, error: "분석할 텍스트 또는 텍스트 파일을 입력해 주세요." });
      }
      if (sourceText.length > 100000) {
        return e.json(400, { success: false, error: "텍스트 입력은 100,000자 이하여야 합니다." });
      }
    }

    const groupedOptions = shared.getGroupedOptions($app);
    const fullPrompt = shared.buildRuntimePrompt(userPrompt, groupedOptions, shared.localToday());

    const parts = inputType === "image"
      ? [
          { text: fullPrompt },
          { inline_data: { mime_type: mimeType, data: imageBase64 } }
        ]
      : [
          { text: fullPrompt + "\n\n[분석할 입력 텍스트]\n" + sourceText }
        ];

    const geminiBaseUrl = String($os.getenv("GEMINI_API_BASE_URL") || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
    const geminiUrl = geminiBaseUrl + "/v1beta/models/" + encodeURIComponent(model) + ":generateContent";

    const geminiRes = $http.send({
      url: geminiUrl,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json"
        }
      }),
      timeout: 60
    });

    if (geminiRes.statusCode < 200 || geminiRes.statusCode >= 300) {
      let errMsg = "";
      try {
        const errJson = geminiRes.json || JSON.parse(toString(geminiRes.body));
        errMsg = errJson && errJson.error && errJson.error.message ? String(errJson.error.message) : "";
      } catch (_) {}

      if (geminiRes.statusCode === 401 || geminiRes.statusCode === 403) {
        return e.json(502, {
          success: false,
          error: "Gemini API 인증에 실패했습니다. API Key를 확인해 주세요." + (errMsg ? " (" + errMsg + ")" : "")
        });
      }
      if (geminiRes.statusCode === 429) {
        return e.json(502, {
          success: false,
          error: "Gemini API 요청 한도(Quota)를 초과했습니다. 잠시 후 다시 시도해 주세요." + (errMsg ? " (" + errMsg + ")" : "")
        });
      }
      if (geminiRes.statusCode === 404) {
        return e.json(502, {
          success: false,
          error: "선택한 Gemini 모델(" + model + ")을 찾을 수 없습니다. 설정에서 모델을 확인해 주세요."
        });
      }
      return e.json(502, {
        success: false,
        error: "Gemini API 호출 오류 (HTTP " + geminiRes.statusCode + ")" + (errMsg ? ": " + errMsg : "")
      });
    }

    let geminiJson = geminiRes.json;
    if (!geminiJson) {
      try {
        geminiJson = JSON.parse(toString(geminiRes.body));
      } catch (_) {
        geminiJson = null;
      }
    }

    const candidateText = shared.extractCandidateText(geminiJson);
    const parsedObj = shared.parseJsonFromAiText(candidateText);
    if (!parsedObj) {
      return e.json(502, {
        success: false,
        error: "Gemini 응답에서 JSON 지출 데이터를 해석하지 못했습니다. 프롬프트 또는 입력 내용을 확인해 주세요."
      });
    }

    const normalized = shared.normalizeExtractedExpense(parsedObj, groupedOptions);

    return e.json(200, {
      success: true,
      inputType: inputType,
      model: model,
      filename: sourceFilename,
      extracted: normalized
    });
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});
