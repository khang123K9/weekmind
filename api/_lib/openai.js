"use strict";

function getAIConfig() {
  const provider = process.env.AI_PROVIDER || "gemini";

  if (provider === "gemini") {
    return {
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      provider: "gemini",
      baseUrl: process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta",
    };
  }

  if (provider === "claude") {
    return {
      apiKey: process.env.ANTHROPIC_API_KEY,
      model: process.env.CLAUDE_MODEL || "claude-3-haiku-20240307",
      provider: "claude",
    };
  }

  if (provider === "ollama") {
    return {
      apiKey: null,
      model: process.env.OLLAMA_MODEL || "llama3.2:3b",
      provider: "ollama",
      baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
    };
  }

  return {
    apiKey: process.env.OPENAI_API_KEY,
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    provider: "openai",
  };
}

async function callAI(prompt) {
  return callAIWithOptions(prompt, {});
}

function normalizeRequestOptions(options = {}) {
  return {
    temperature: Number.isFinite(options.temperature) ? options.temperature : 0.4,
    maxOutputTokens: Number.isFinite(options.maxOutputTokens) ? options.maxOutputTokens : 1200,
    timeoutMs: Number.isFinite(options.timeoutMs)
      ? options.timeoutMs
      : Number(process.env.AI_TIMEOUT_MS || 20000),
  };
}

function createJsonRequest(body, timeoutMs, extraHeaders = {}) {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  };
}

async function callAIWithOptions(prompt, options = {}) {
  const { apiKey, model, provider, baseUrl } = getAIConfig();
  const requestOptions = normalizeRequestOptions(options);
  const selectedModel = options.model || model;

  if (provider === "gemini") {
    if (!apiKey) {
      throw new Error("Missing GEMINI_API_KEY.");
    }
    return await callGemini(prompt, apiKey, selectedModel, baseUrl, requestOptions);
  }

  if (provider === "claude") {
    if (!apiKey) {
      throw new Error("Missing ANTHROPIC_API_KEY.");
    }
    return await callClaude(prompt, apiKey, selectedModel, requestOptions);
  }

  if (provider === "ollama") {
    return await callOllama(prompt, selectedModel, baseUrl, requestOptions);
  }

  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY.");
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", createJsonRequest({
    model: selectedModel,
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
    response_format: {
      type: "json_object",
    },
    temperature: requestOptions.temperature,
    max_tokens: requestOptions.maxOutputTokens,
  }, requestOptions.timeoutMs, {
    Authorization: `Bearer ${apiKey}`,
  }));

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || "OpenAI request failed.");
  }

  return data.choices?.[0]?.message?.content || "";
}

async function callGemini(prompt, apiKey, model, baseUrl, options) {
  const response = await fetch(`${baseUrl}/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, createJsonRequest({
    contents: [
      {
        role: "user",
        parts: [
          {
            text: prompt,
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
    },
  }, options.timeoutMs));

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || "Gemini request failed.");
  }

  const parts = data.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    return "";
  }

  return parts
    .map((part) => part?.text || "")
    .join("")
    .trim();
}

async function callClaude(prompt, apiKey, model, options) {
  const response = await fetch("https://api.anthropic.com/v1/messages", createJsonRequest({
    model,
    max_tokens: options.maxOutputTokens,
    messages: [
      {
        role: "user",
        content: prompt,
      },
    ],
    temperature: options.temperature,
  }, options.timeoutMs, {
    "x-api-key": apiKey,
    "anthropic-version": "2023-06-01",
  }));

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || "Claude request failed.");
  }

  return data.content?.[0]?.text || "";
}

async function callOllama(prompt, model, baseUrl, options) {
  const response = await fetch(`${baseUrl}/api/generate`, createJsonRequest({
    model,
    prompt,
    stream: false,
    format: "json",
    options: {
      temperature: options.temperature,
      num_predict: options.maxOutputTokens,
    },
  }, options.timeoutMs));

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Ollama request failed.");
  }

  return data.response || "";
}

function buildSurveyPrompt(payload) {
  return `
Ban la AI tao khao sat cho Week Mind.
Tao khao sat cuc ngan gon, bam sat ho so nguoi dung va phai du du kien de phan tich dong luc hoc tap/lam viec.

Tra ve JSON dung schema:
{
  "questions": [
    {
      "prompt": "string",
      "options": ["string", "string", "string", "string"]
    }
  ]
}

Yeu cau:
- Tao dung 8 cau hoi.
- Moi cau co dung 4 lua chon.
- 8 cau phai lan luot bao phu: muc hien tai, rao can chinh, trang thai dong luc, loai task nen uu tien, kieu phan bo lich, thoi quen lam truot ke hoach, dau ra 4 tuan, kieu AI dong hanh.
- It nhat 1 cau hoi phai hoi truc dien ve viec thieu dong luc hoc tap/lam viec.
- Neu ho so cho thay muc tieu la hoc tap, cau hoi phai thien ve hoc tap; neu la cong viec/ky nang thi dieu chinh ngu canh cho phu hop.
- Prompt ngan, ro, toi da 14 tu.
- Lua chon ngan, toi da 8 tu.
- Cau hoi phai hop ly theo trinh tu chan doan, khong hoi trung y.
- Khong them giai thich.
- Ngon ngu: tieng Viet tu nhien.

Du lieu:
${JSON.stringify(payload)}

Tra ve CHI JSON, khong co text khac.
`;
}

function buildAnalysisPrompt(payload) {
  return `
Ban la chuyen gia lap ke hoach ca nhan cua Week Mind.
Hay phan tich du lieu nguoi dung mot cach thuc te, thiet thuc va co the hanh dong ngay.
Khong tang boc, khong nhan xet chung chung, khong danh gia kha thi cao cho muc tieu phi thuc te trong ngan han.
Neu muc tieu qua xa, phai noi ro muc kha thi thap hoac rat thap, dong thoi de xuat phien ban muc tieu thu nho phu hop cho 4 tuan toi.
Phai phan tich ro trang thai dong luc hoc tap/lam viec. Neu nguoi dung dang thieu dong luc, phai noi thang day la diem nghen chinh va neu vi sao.
Day la phan phan tich kem lo trinh, khong chi la phan nhan xet.

Tra ve JSON dung schema:
{
  "summary": "string",
  "feasibility": "Rat thap|Thap|Trung binh|Kha|Cao",
  "motivation": ["string"],
  "encouragement": ["string"],
  "supportInfo": ["string"],
  "strengths": ["string"],
  "improvements": ["string"],
  "habits": ["string"],
  "nextActions": ["string"],
  "risks": ["string"],
  "roadmap": [
    {
      "week": "Tuan 1",
      "goal": "string",
      "focus": ["string"]
    }
  ]
}

Yeu cau chat luong:
- summary phai neu ro hien trang, muc kha thi, trang thai dong luc va huong di hop ly nhat trong 4 tuan.
- motivation gom 2 den 4 y, neu ro dong luc dang den tu dau hoac dang hut o dau.
- encouragement gom 2 den 4 cau ngan giup nguoi dung de tiep can muc tieu hon, tao cam giac tien len duoc bang buoc nho.
- supportInfo gom 3 den 5 y bo sung thong tin thuc te, goi y cach hoc/lam, nguon luc, kieu tiep can, hoac cach chia nho muc tieu phu hop voi ho so hien tai.
- Neu nguoi dung thieu dong luc, improvements, nextActions, risks va roadmap deu phai phan anh van de nay thay vi chi noi ve thoi gian/ky nang.
- Neu da co du lieu journal, phai doc journal de xem nhip thuc hien dang tang len hay hut xuong, roi dua nhan xet dong vien nhung van thuc te.
- Phan tich phai giup nguoi dung thay duoc minh van co the tien len bang nhung buoc nho, khong duoc viet theo kieu phan xet lam nguoi dung mat dong luc hon.
- nextActions gom 3 den 5 viec co the lam ngay trong 24 den 72 gio toi.
- risks gom 2 den 4 rui ro thuc te co the lam truot ke hoach.
- roadmap phai co du 4 tuan: Tuan 1 den Tuan 4.
- Moi tuan can co mot muc tieu nho ro rang va 2 den 4 diem trong tam.
- Neu muc tieu hien tai qua lon, roadmap phai chuyen sang huong xay nen tang thay vi gia vo dat dich lon ngay.
- Ngon ngu: tieng Viet, ro rang, ngan gon, thuc te.

Du lieu:
${JSON.stringify(payload)}

Tra ve CHI JSON, khong co text khac.
`;
}

function buildPlanPrompt(payload) {
  return `
Ban la AI lap ke hoach cua Week Mind.
Hay tao bang ke hoach tuan thuc te, khong lap may moc giua cac ngay.
Moi ngay can khac nhau ve trong tam, dua tren muc tieu, phan tich, thoi gian ranh, khung gio uu tien va nhat ky gan day.
Neu muc tieu bi danh gia thap hoac rat thap, hay danh task dau tien de thu nho muc tieu thanh moc gan hon.
Neu nguoi dung dang thieu dong luc hoc tap/lam viec, ke hoach phai co cac task mo may nhe, tao cam giac tien bo va co che duy tri dong luc qua tung ngay.

Tra ve JSON dung schema:
{
  "plan": [
    {
      "day": "Thu 2",
      "focus": "string",
      "tasks": [
        {
          "task": "string",
          "time": "string",
          "priority": "high|medium|low"
        }
      ]
    }
  ]
}

Yeu cau:
- Chi tao 6 ngay: Thu 2 den Thu 7.
- Moi ngay 3 den 4 task.
- Khong copy nguyen cum task giua cac ngay.
- Neu nguoi dung thieu dong luc, it nhat 3 ngay phai co task kieu bat dau rat nho, tu ghi nhan tien bo hoac nhac lai ly do hoc/lam.
- Neu journal gan day cho thay hoc/làm dang hut nhip, phai giam do nang task o cac ngay tiep theo va chen them task de lay lai da.
- Neu journal gan day cho thay tien do tot, co the tang nhe do kho o cac ngay sau nhung van phai giu 1 task tao cam giac hoan thanh.
- Ke hoach phai giup nguoi dung cam thay muon tiep tuc co gang, nen focus moi ngay can co ngu khi tao dong luc, khong duoc kho khan va lanh lung.
- Task phai du cu the de nguoi dung co the bat dau ngay, tranh cau chung chung kieu "co gang hon".
- Ngon ngu: tieng Viet.

Du lieu:
${JSON.stringify(payload)}

Tra ve CHI JSON, khong co text khac.
`;
}

function buildCoachPrompt(payload) {
  return `
Ban la AI dong hanh giai doan 4 cua Week Mind.
Nhiem vu cua ban la doc nhat ky moi nhat, du lieu phan tich, ke hoach hien tai va tra ve phan hoi ngan gon nhung huu ich de:
- bo sung thong tin cho nguoi dung de de tiep can muc tieu hon;
- giu dong luc o muc thuc te;
- dieu chinh cach hanh dong cho 24-72 gio toi.

Tra ve JSON dung schema:
{
  "summary": "string",
  "motivationBoost": ["string"],
  "insights": ["string"],
  "adjustments": ["string"],
  "microSteps": ["string"],
  "recommendedResources": ["string"]
}

Yeu cau:
- Tap trung vao du lieu journal moi nhat va xu huong 3-5 ban ghi gan day neu co.
- summary phai neu ro hom nay nguoi dung dang tien len, dang khung, hay dang hut nhip, kem huong xu ly.
- motivationBoost gom 2 den 4 y ngan, giup nguoi dung thay minh van co the tien tiep.
- insights gom 2 den 4 nhan xet cu the ve hanh vi, nang luong, rao can, hoac cach bat dau.
- adjustments gom 3 den 5 dieu chinh ro rang cho ke hoach sap toi.
- microSteps gom 3 den 5 buoc rat nho co the lam ngay trong 10-30 phut.
- recommendedResources gom 2 den 4 goi y bo sung thong tin, kieu tai lieu, tu khoa tu hoc, mau checklist, hay cach tim nguon tham khao; khong dua link gia.
- Neu nguoi dung thieu dong luc, uu tien giup ho bat dau bang viec nho va nhac lai ly do hoc/lam.
- Ngon ngu: tieng Viet tu nhien, ro rang, thuc te, khong len lop.

Du lieu:
${JSON.stringify(payload)}

Tra ve CHI JSON, khong co text khac.
`;
}

function safeJsonParse(text) {
  const candidate = extractJsonCandidate(text);
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

function extractJsonCandidate(text) {
  if (typeof text !== "string") {
    return "";
  }

  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }

  return trimmed;
}

module.exports = {
  callAI,
  callAIWithOptions,
  callOpenAI: callAI,
  buildSurveyPrompt,
  buildAnalysisPrompt,
  buildPlanPrompt,
  buildCoachPrompt,
  safeJsonParse,
};
