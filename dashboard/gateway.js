// Browser stand-in for the FastAPI app. GitHub Pages cannot run Python.
// Scan, redaction, mock replies, the admin log, and company keys follow
// app/proxy/prompt.py, app/scrub/, and app/database/store.py.
(function (root) {
  "use strict";

  var DEMO_PASSWORD = "cedar-demo";
  var FAKE_KEY = "shadow-test";
  var LOG_KEY = "shadow-confirmations-v1";
  var KEYS_KEY = "shadow-provider-keys-v1";
  var HELD_KEY = "shadow-held-prompts-v1";
  var ADMIN_KEY = "shadow-admin-session-v1";

  var FIRST_NAMES = new Set(
    "aaron adam alex alice amy andrea andrew angela anna anthony ashley austin barbara ben benjamin betty beverly billy bobby brandon brenda brian brittany bruce bryan carl carol carolyn catherine charles charlotte cheryl chris christian christina christine christopher cynthia daniel danielle david deborah debra denise dennis diana diane donald donna doris dorothy douglas dylan edward elijah elizabeth emily emma eric ethan eugene evelyn frances frank gabriel gary george gerald gloria grace gregory hannah harold heather helen henry isabella jack jacob jacqueline james jane janet janice jared jason jean jeffrey jennifer jeremy jerry jesse jessica joan joe john jonathan jordan jose joseph josh joshua joyce juan judith judy julia julie justin karen katherine kathleen kathryn kayla keith kelly kenneth kevin kimberly kyle laura lauren lawrence linda lisa logan lori louis madison margaret maria marie marilyn mark martha mary matthew megan melissa michael michelle nancy natalie nathan nicholas nicole noah olivia pamela patricia patrick paul peter philip rachel ralph randy raymond rebecca richard robert roger ronald roy russell ruth ryan samantha samuel sandra sara sarah scott sean sharon shirley sophia stephanie stephen steven susan teresa terry theresa thomas timothy tyler victoria vincent virginia walter wayne william zachary".split(
      " "
    )
  );
  var NOT_LAST_NAMES = new Set(
    "a about after again all also am an and are as asked at back be been before but by called came can cant cleaning come could day did do does dont email for from get got had has have he her here him his how i if in is it its just know last like me my need needs new next no not now of on only or our out over phone said she so some sure than that the their them then there they this to today too tried try up us was we week were what when where which who why will with work would you your".split(
      " "
    )
  );

  var RULE_SPECS = [
    ["ssn", "\\d{3}-\\d{2}-\\d{4}", "[SSN]"],
    ["email", "[\\w.+-]+@[\\w.-]+\\.\\w+", "[EMAIL]"],
    ["phone", "(?:\\+?1[\\s.-])?(?:\\(\\d{3}\\)|\\d{3})[\\s.-]\\d{3}[\\s.-]\\d{4}", "[PHONE]"],
    ["creditCard", "(?:\\d{4}[\\s-]){3}\\d{4}", "[CARD]"],
    ["dateOfBirth", "(?:\\d{1,2}/\\d{1,2}/\\d{2,4}|\\d{4}-\\d{2}-\\d{2}|\\d{2}-\\d{2}-\\d{4})", "[DATE]"],
    [
      "monthDate",
      "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{1,2},?\\s+(?:19|20)\\d{2}",
      "[DATE]",
    ],
    [
      "street",
      "\\d{1,5}\\s+(?:[A-Za-z0-9.'-]+\\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Way|Court|Ct)\\b",
      "[ADDRESS]",
    ],
    ["patientName", "Patient\\s+[A-Z][a-z]+(?:\\s+[A-Z][a-z]+)+", "[PATIENT]"],
  ];

  var OPENAI_MODELS = [
    ["gpt-4o-mini", "OpenAI · gpt-4o-mini"],
    ["gpt-4o", "OpenAI · gpt-4o"],
  ];
  var ANTHROPIC_MODELS = [
    ["claude-3-5-haiku-latest", "Anthropic · Claude Haiku"],
    ["claude-sonnet-4-5", "Anthropic · Claude Sonnet"],
  ];
  var GEMINI_MODELS = [
    ["gemini-2.5-flash", "Gemini · gemini-2.5-flash"],
    ["gemini-2.5-pro", "Gemini · gemini-2.5-pro"],
  ];
  var MOCKS = {
    "mock-openai": "Mock OpenAI",
    "mock-anthropic": "Mock Anthropic",
  };
  var COMPANIES = ["openai", "anthropic", "gemini"];

  function memoryStorage() {
    var data = new Map();
    return {
      getItem: function (key) {
        return data.has(key) ? data.get(key) : null;
      },
      setItem: function (key, value) {
        data.set(key, String(value));
      },
      removeItem: function (key) {
        data.delete(key);
      },
    };
  }

  function browserStorage(name) {
    try {
      var store = root[name];
      var probe = "__shadow_probe__";
      store.setItem(probe, "1");
      store.removeItem(probe);
      return store;
    } catch (err) {
      return memoryStorage();
    }
  }

  var persistent = browserStorage("localStorage");
  var tabSession = browserStorage("sessionStorage");

  function loadJson(store, key, fallback) {
    try {
      var raw = store.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function saveJson(store, key, value) {
    store.setItem(key, JSON.stringify(value));
  }

  function blankKeys() {
    return { openai: "", anthropic: "", gemini: "" };
  }

  function loadKeys() {
    var saved = loadJson(persistent, KEYS_KEY, {});
    var current = blankKeys();
    COMPANIES.forEach(function (name) {
      current[name] = saved[name] || "";
    });
    return current;
  }

  function nowUtc() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");
  }

  function newId() {
    if (root.crypto && root.crypto.randomUUID) {
      return root.crypto.randomUUID().replace(/-/g, "");
    }
    return "p" + Math.random().toString(16).slice(2) + Date.now().toString(16);
  }

  function finditer(pattern, text, flags) {
    return Array.from(text.matchAll(new RegExp(pattern, flags || "g")));
  }

  function fullMatch(pattern, phrase, flags) {
    return new RegExp("^(?:" + pattern + ")$", flags || "").test(phrase);
  }

  function overlaps(start, end, kept) {
    return kept.some(function (item) {
      return start < item.end && end > item.start;
    });
  }

  function patientSpan(match, ruleName) {
    return {
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
      ruleName: ruleName,
      placeholder: "[PATIENT]",
    };
  }

  function nameSpans(text) {
    var spans = [];
    finditer(
      "\\b(?:mr|mrs|ms|dr|patient)\\.?\\s+[A-Za-z]{2,20}(?:\\s+[A-Za-z]{2,20})?\\b",
      text,
      "gi"
    ).forEach(function (match) {
      spans.push(patientSpan(match, "titledName"));
    });
    finditer("\\b([A-Za-z]{2,20})\\s+([A-Za-z]{2,20})\\b", text).forEach(function (match) {
      var rawFirst = match[1];
      var rawLast = match[2];
      var first = rawFirst.toLowerCase();
      var last = rawLast.toLowerCase();
      var titlePair =
        rawFirst[0] === rawFirst[0].toUpperCase() &&
        rawFirst.slice(1) === rawFirst.slice(1).toLowerCase() &&
        rawLast[0] === rawLast[0].toUpperCase() &&
        rawLast.slice(1) === rawLast.slice(1).toLowerCase();
      if (NOT_LAST_NAMES.has(last) || NOT_LAST_NAMES.has(first)) return;
      if (!FIRST_NAMES.has(first) && !titlePair) return;
      spans.push(patientSpan(match, "personName"));
    });
    return spans;
  }

  function findSpans(text) {
    var found = [];
    RULE_SPECS.forEach(function (spec) {
      var ruleName = spec[0];
      var pattern = spec[1];
      var placeholder = spec[2];
      finditer(pattern, text).forEach(function (match) {
        var phrase = match[0];
        if (fullMatch(pattern, phrase) && fullMatch(pattern, phrase)) {
          found.push({
            start: match.index,
            end: match.index + phrase.length,
            text: phrase,
            ruleName: ruleName,
            placeholder: placeholder,
          });
        }
      });
    });
    found = found.concat(nameSpans(text));
    found.sort(function (a, b) {
      return a.start - b.start || a.start - a.end - (b.start - b.end);
    });
    var kept = [];
    found.forEach(function (span) {
      if (overlaps(span.start, span.end, kept)) return;
      kept.push(span);
    });
    kept.sort(function (a, b) {
      return a.start - b.start;
    });
    return kept;
  }

  function flaggedLabels(spans) {
    return spans.map(function (span) {
      return span.text + " → " + span.placeholder;
    });
  }

  function rows() {
    return loadJson(persistent, LOG_KEY, []);
  }

  function writeRows(next) {
    saveJson(persistent, LOG_KEY, next);
  }

  function upsertRow(row) {
    var all = rows();
    var index = all.findIndex(function (item) {
      return item.id === row.id;
    });
    if (index === -1) all.push(row);
    else {
      var created = all[index].created_at;
      all[index] = row;
      all[index].created_at = created;
    }
    writeRows(all);
  }

  function saveHeld(prompt) {
    upsertRow({
      id: prompt.id,
      prompt_text: prompt.text,
      text_sent: "",
      secret_count: prompt.spans.length,
      flagged: flaggedLabels(prompt.spans),
      choice: "held",
      model: prompt.model,
      reply: "",
      created_at: nowUtc(),
    });
  }

  function saveConfirmation(prompt, textSent, choice, reply) {
    var existing = rows().find(function (item) {
      return item.id === prompt.id;
    });
    upsertRow({
      id: prompt.id,
      prompt_text: prompt.text,
      text_sent: textSent,
      secret_count: prompt.spans.length,
      flagged: (existing && existing.flagged) || flaggedLabels(prompt.spans),
      choice: choice,
      model: prompt.model,
      reply: reply || "",
      created_at: existing ? existing.created_at : nowUtc(),
    });
  }

  function heldPrompts() {
    return loadJson(persistent, HELD_KEY, {});
  }

  function savePrompt(prompt) {
    var all = heldPrompts();
    all[prompt.id] = prompt;
    saveJson(persistent, HELD_KEY, all);
  }

  function mockReply(label, text) {
    if (findSpans(text).length) {
      return (
        label +
        " received identifiable patient data. That text should have been redacted before send."
      );
    }
    return (
      label +
      ": I can discuss tooth-care habits in general. The prompt I received used placeholders instead of patient identifiers."
    );
  }

  function companyModels(pairs, company) {
    return pairs.map(function (pair) {
      return { id: pair[0], label: pair[1], company: company };
    });
  }

  function availableModels() {
    var keys = loadKeys();
    var models = [
      { id: "mock-openai", label: "Mock OpenAI", company: "Mock" },
      { id: "mock-anthropic", label: "Mock Anthropic", company: "Mock" },
    ];
    if (keys.openai) models = models.concat(companyModels(OPENAI_MODELS, "OpenAI"));
    if (keys.anthropic) models = models.concat(companyModels(ANTHROPIC_MODELS, "Anthropic"));
    if (keys.gemini) models = models.concat(companyModels(GEMINI_MODELS, "Gemini"));
    return models;
  }

  function ids(pairs) {
    var set = {};
    pairs.forEach(function (pair) {
      set[pair[0]] = pair[1];
    });
    return set;
  }

  var OPENAI_IDS = ids(OPENAI_MODELS);
  var ANTHROPIC_IDS = ids(ANTHROPIC_MODELS);
  var GEMINI_IDS = ids(GEMINI_MODELS);

  function providerFor(model) {
    if (Object.prototype.hasOwnProperty.call(MOCKS, model)) {
      return { label: MOCKS[model], live: false };
    }
    var keys = loadKeys();
    if (OPENAI_IDS[model]) return liveOrTest(keys.openai, "OpenAI");
    if (ANTHROPIC_IDS[model]) return liveOrTest(keys.anthropic, "Anthropic");
    if (GEMINI_IDS[model]) return liveOrTest(keys.gemini, "Gemini");
    return null;
  }

  function liveOrTest(key, label) {
    if (!key) return null;
    if (key === FAKE_KEY) return { label: label + " (test key)", live: false, company: label };
    return { label: label, live: true, company: label, key: key };
  }

  function unreachable(company) {
    return company + " could not be reached. The redacted prompt was not retried.";
  }

  function beginPrompt(body) {
    var text = String(body.text || "").trim();
    if (!text) return { status: 200, body: { ok: false, message: "Enter a prompt before submitting." } };
    var allowed = body.officeActive !== undefined ? Boolean(body.officeActive) : true;
    if (!allowed) {
      return {
        status: 200,
        body: {
          ok: false,
          message: "Cedar Dental is not allowed to send prompts. Nothing was sent to the AI company.",
        },
      };
    }
    var spans = findSpans(text).map(function (span) {
      return {
        start: span.start,
        end: span.end,
        text: span.text,
        placeholder: span.placeholder,
        flagged: true,
        mapping: null,
      };
    });
    var prompt = {
      id: newId(),
      text: text,
      spans: spans,
      model: body.model || "mock-openai",
      office: "Cedar Dental",
      confirmed: false,
      choice: null,
      outgoing: null,
      warning: null,
    };
    savePrompt(prompt);
    saveHeld(prompt);
    return {
      status: 200,
      body: {
        ok: true,
        promptId: prompt.id,
        secretCount: spans.length,
        subscriptionLength: 365,
        office: "Cedar Dental",
        flagged: spans.map(function (span) {
          return {
            start: span.start,
            end: span.end,
            text: span.text,
            placeholder: span.placeholder,
          };
        }),
      },
    };
  }

  function applyRedaction(prompt) {
    prompt.choice = "apply";
    var text = prompt.text;
    prompt.spans
      .slice()
      .sort(function (a, b) {
        return b.start - a.start;
      })
      .forEach(function (span) {
        text = text.slice(0, span.start) + span.placeholder + text.slice(span.end);
        span.flagged = false;
        span.mapping = span.placeholder;
      });
    prompt.outgoing = text;
    prompt.warning = null;
    return text;
  }

  function complete(provider, model, text) {
    if (!provider.live) return Promise.resolve(mockReply(provider.label, text));
    return callCompany(provider, model, text);
  }

  function callCompany(provider, model, text) {
    var signal =
      root.AbortSignal && root.AbortSignal.timeout ? root.AbortSignal.timeout(8000) : undefined;
    var request;
    if (provider.company === "OpenAI") {
      request = fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + provider.key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model: model, messages: [{ role: "user", content: text }] }),
        signal: signal,
      }).then(function (response) {
        if (!response.ok) {
          return "OpenAI refused the request (" + response.status + "). The redacted prompt was not retried.";
        }
        return response.json().then(function (payload) {
          return payload.choices[0].message.content;
        });
      });
    } else if (provider.company === "Anthropic") {
      request = fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": provider.key,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: model,
          max_tokens: 400,
          messages: [{ role: "user", content: text }],
        }),
        signal: signal,
      }).then(function (response) {
        if (!response.ok) {
          return "Anthropic refused the request (" + response.status + "). The redacted prompt was not retried.";
        }
        return response.json().then(function (payload) {
          var parts = payload.content || [];
          var textParts = parts
            .filter(function (part) {
              return part.type === "text";
            })
            .map(function (part) {
              return part.text || "";
            });
          return textParts.join("\n") || "Anthropic returned an empty reply.";
        });
      });
    } else {
      request = fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        {
          method: "POST",
          headers: {
            "x-goog-api-key": provider.key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ contents: [{ parts: [{ text: text }] }] }),
          signal: signal,
        }
      ).then(function (response) {
        if (!response.ok) {
          return "Gemini refused the request (" + response.status + "). The redacted prompt was not retried.";
        }
        return response.json().then(function (payload) {
          var parts = payload.candidates[0].content.parts;
          var reply = parts
            .map(function (part) {
              return part.text || "";
            })
            .join("")
            .trim();
          return reply || "Gemini returned an empty reply.";
        });
      });
    }
    return request.catch(function () {
      return unreachable(provider.company);
    });
  }

  function confirmPrompt(body) {
    var all = heldPrompts();
    var prompt = all[body.promptId || ""];
    if (!prompt) {
      return Promise.resolve({
        status: 200,
        body: { ok: false, message: "That prompt expired. Submit it again." },
      });
    }
    if (body.model) prompt.model = body.model;
    prompt.confirmed = true;
    if (body.choice === "keep") {
      prompt.confirmed = false;
      savePrompt(prompt);
      saveConfirmation(prompt, "", "blocked", "");
      return Promise.resolve({
        status: 200,
        body: {
          ok: false,
          message:
            "Employees cannot send the original prompt. It was logged for an admin. Apply redaction to continue.",
        },
      });
    }
    if (body.choice !== "apply") {
      prompt.confirmed = false;
      savePrompt(prompt);
      return Promise.resolve({
        status: 200,
        body: { ok: false, message: "Apply redaction before the prompt can be sent." },
      });
    }
    var outgoing = applyRedaction(prompt);
    var provider = providerFor(prompt.model);
    if (!provider) {
      savePrompt(prompt);
      return Promise.resolve({
        status: 200,
        body: {
          ok: false,
          message:
            "'" +
            prompt.model +
            "' is not available. An admin has to save that company's key first. Nothing was sent.",
        },
      });
    }
    return complete(provider, prompt.model, outgoing).then(function (reply) {
      var fakeWords = prompt.spans
        .filter(function (span) {
          return span.mapping;
        })
        .map(function (span) {
          return span.mapping;
        });
      savePrompt(prompt);
      saveConfirmation(prompt, outgoing, prompt.choice, reply);
      return {
        status: 200,
        body: {
          ok: true,
          choice: prompt.choice,
          warning: prompt.warning,
          textSent: outgoing,
          reply: reply,
          secretCount: prompt.spans.length,
          model: prompt.model,
          fakeWords: fakeWords.join(", "),
          sentAt: new Date().toISOString().slice(0, 19),
        },
      };
    });
  }

  function isAdmin() {
    return tabSession.getItem(ADMIN_KEY) === "ok" || persistent.getItem(ADMIN_KEY) === "ok";
  }

  function keyState(value) {
    if (!value) return "none";
    if (value === FAKE_KEY) return "test";
    return "saved";
  }

  function keyStatus() {
    var keys = loadKeys();
    var status = { fakeKey: FAKE_KEY };
    COMPANIES.forEach(function (name) {
      status[name] = keyState(keys[name]);
    });
    return status;
  }

  function requireAdmin() {
    if (isAdmin()) return null;
    return { status: 401, body: { ok: false, message: "Admin login required." } };
  }

  function flaggedReport(path) {
    var query = new URL(path, "http://shadow.local").searchParams;
    var model = query.get("model") || "";
    var blockedOnly = query.get("blocked") === "true";
    var filtered = rows().filter(function (row) {
      if (model && row.model !== model) return false;
      if (blockedOnly && row.choice !== "blocked") return false;
      return true;
    });
    filtered.sort(function (a, b) {
      return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
    });
    return {
      status: 200,
      body: {
        status: "ok",
        rows: filtered.map(function (row) {
          return {
            id: row.id,
            prompt_text: row.prompt_text,
            text_sent: row.text_sent,
            secret_count: row.secret_count,
            flagged: row.flagged,
            choice: row.choice,
            model: row.model,
            reply: row.reply,
            created_at: row.created_at,
          };
        }),
      },
    };
  }

  function saveKeys(body) {
    var current = loadKeys();
    COMPANIES.forEach(function (name) {
      if (body[name]) current[name] = body[name];
    });
    saveJson(persistent, KEYS_KEY, current);
    return { status: 200, body: Object.assign({ ok: true }, keyStatus()) };
  }

  function handle(method, path, body) {
    var bare = path.split("?")[0];
    if (method === "GET" && bare === "/api/v1/models") {
      return Promise.resolve({ status: 200, body: { models: availableModels() } });
    }
    if (method === "POST" && bare === "/api/v1/chat/scan") {
      return Promise.resolve(beginPrompt(body || {}));
    }
    if (method === "POST" && bare === "/api/v1/chat/confirm") {
      return confirmPrompt(body || {});
    }
    if (method === "POST" && bare === "/api/v1/admin/login") {
      if ((body.password || "") !== DEMO_PASSWORD) {
        return Promise.resolve({
          status: 401,
          body: { ok: false, message: "That password is not the admin password." },
        });
      }
      tabSession.setItem(ADMIN_KEY, "ok");
      persistent.setItem(ADMIN_KEY, "ok");
      return Promise.resolve({ status: 200, body: { ok: true } });
    }
    if (method === "POST" && bare === "/api/v1/admin/logout") {
      tabSession.removeItem(ADMIN_KEY);
      persistent.removeItem(ADMIN_KEY);
      return Promise.resolve({ status: 200, body: { ok: true } });
    }
    if (method === "GET" && bare === "/api/v1/admin/session") {
      return Promise.resolve({ status: 200, body: { ok: isAdmin() } });
    }
    if (method === "GET" && bare === "/api/v1/admin/log") {
      var denied = requireAdmin();
      if (denied) return Promise.resolve(denied);
      return Promise.resolve(flaggedReport(path));
    }
    if (method === "GET" && bare === "/api/v1/admin/keys") {
      var deniedKeys = requireAdmin();
      if (deniedKeys) return Promise.resolve(deniedKeys);
      return Promise.resolve({ status: 200, body: Object.assign({ ok: true }, keyStatus()) });
    }
    if (method === "POST" && bare === "/api/v1/admin/keys") {
      var deniedSave = requireAdmin();
      if (deniedSave) return Promise.resolve(deniedSave);
      return Promise.resolve(saveKeys(body || {}));
    }
    if (method === "POST" && bare === "/api/v1/admin/keys/clear") {
      var deniedClear = requireAdmin();
      if (deniedClear) return Promise.resolve(deniedClear);
      var company = (body && body.company) || "";
      if (COMPANIES.indexOf(company) === -1) {
        return Promise.resolve({
          status: 400,
          body: { ok: false, message: "Choose OpenAI, Anthropic, or Gemini." },
        });
      }
      var keys = loadKeys();
      keys[company] = "";
      saveJson(persistent, KEYS_KEY, keys);
      return Promise.resolve({ status: 200, body: Object.assign({ ok: true }, keyStatus()) });
    }
    return Promise.resolve({ status: 404, body: { ok: false, message: "Not found." } });
  }

  function reset() {
    [LOG_KEY, KEYS_KEY, HELD_KEY, ADMIN_KEY].forEach(function (key) {
      persistent.removeItem(key);
      tabSession.removeItem(key);
    });
  }

  var mode = "unknown";
  if (
    root.location &&
    (root.location.protocol === "file:" || /(^|\.)github\.io$/i.test(root.location.hostname || ""))
  ) {
    mode = "static";
  }

  function staticResponse(path, options) {
    var method = ((options && options.method) || "GET").toUpperCase();
    var payload = {};
    if (options && options.body) {
      try {
        payload = JSON.parse(options.body);
      } catch (err) {
        payload = {};
      }
    }
    return handle(method, path, payload).then(function (result) {
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { "Content-Type": "application/json" },
      });
    });
  }

  function shadowFetch(path, options) {
    if (mode === "static") return staticResponse(path, options);
    if (mode === "server") return root.fetch(path, options);
    return root
      .fetch(path, options)
      .then(function (response) {
        var type = response.headers.get("content-type") || "";
        if (type.toLowerCase().indexOf("json") !== -1) {
          mode = "server";
          return response;
        }
        mode = "static";
        return staticResponse(path, options);
      })
      .catch(function () {
        mode = "static";
        return staticResponse(path, options);
      });
  }

  root.shadowFetch = shadowFetch;
  root.ShadowPages = {
    findSpans: findSpans,
    handle: handle,
    reset: reset,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
