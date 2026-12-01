

(() => {
  "use strict";

  const state = {
    teacher: null,
    teacherId: null,
    correct: 0,
    total: 0,
    streak: 0,
    bestStreak: 0,
    pool: [],
    current: null,
    busy: false,
    answeredCurrent: false,
    paused: false,
    lastBackground: 0,

    history: [],
    stats: {},
    cycle: null,
  };

  const ALL_LEVELS = ["N5", "N4", "N3", "N2", "N1"];

  function enabledWordLevels() {
    const map = { N5: "lvlN5", N4: "lvlN4", N3: "lvlN3", N2: "lvlN2", N1: "lvlN1" };
    return ALL_LEVELS.filter((lvl) => settings[map[lvl]]);
  }

  const REPEAT_COOLDOWN = 5;

  const DEFAULT_SETTINGS = {
    qHiragana: true,
    qKatakana: true,
    qKanji: true,
    qWords: true,
    lvlN5: true,
    lvlN4: true,
    lvlN3: true,
    lvlN2: true,
    lvlN1: true,
    teaching: true,
    blurText: true,
    content: "choice",     // "choice" | "typing" | "translate"
    session: "infinite",   // "infinite" | "cycle"
    cycleLength: 10,
    typeHiragana: true,
    typeKatakana: true,
    typeKanji: true,
    translateEnJa: true,
    translateJaEn: true,
  };
  const SETTINGS_KEY = "learnHappilySettings";
  let settings = loadSettings();

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const merged = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(raw));
        if (merged.mode) {
          if (merged.mode === "typing") merged.content = "typing";
          else if (merged.mode === "cycle") { merged.session = "cycle"; merged.content = "choice"; }
          else merged.content = "choice";
          delete merged.mode;
        }
        return merged;
      }
    } catch (e) {  }
    return Object.assign({}, DEFAULT_SETTINGS);
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {  }
  }

  const $ = (id) => document.getElementById(id);
  const stage        = $("stage");
  const screenMenu   = $("screen-menu");
  const screenGame   = $("screen-game");
  const bgLayer      = $("bgLayer");
  const bgTint       = $("bgTint");
  const sprite       = $("sprite");
  const spriteWrap   = $("spriteWrap");
  const textbox      = $("textbox");
  const tbText       = $("tbText");
  const tbNext       = $("tbNext");
  const nameplate    = $("nameplate");
  const choicesEl    = $("choices");
  const hud          = $("hud");
  const hudCorrect   = $("hudCorrect");
  const hudTotal     = $("hudTotal");
  const hudStreak    = $("hudStreak");
  const hudBarFill   = $("hudBarFill");
  const menuBack     = $("menuBack");
  const menuButtons  = document.querySelector(".menu-buttons");
  const settingsOverlay = $("settings-overlay");
  const settingsNote = $("settingsNote");
  const wordLevelsEl = $("wordLevels");
  const cycleControlsEl = $("cycleControls");
  const typingControlsEl = $("typingControls");
  const translateControlsEl = $("translateControls");
  const contentChoiceOpts = $("contentChoiceOpts");
  const cycleLengthValue = $("cycleLengthValue");
  const cycleDec = $("cycleDec");
  const cycleInc = $("cycleInc");

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
  }

  function spriteUrl(emotion) {
    const map = state.teacher.sprites;
    const file = map[emotion] || map.regular;
    return encodeURI(`${state.teacher.dir}/sprites/${file}`);
  }

  function setSprite(emotion, animate = true, instant = false) {
    const url = spriteUrl(emotion);
    if (sprite.getAttribute("data-emotion") === emotion) {
      if (animate) playReaction(emotion);
      return;
    }
    sprite.setAttribute("data-emotion", emotion);
    if (instant) {
      sprite.src = url;
      sprite.classList.remove("fading");
      if (animate) playReaction(emotion);
      return;
    }
    sprite.classList.add("fading");
    setTimeout(() => {
      sprite.onload = () => sprite.classList.remove("fading");
      sprite.onerror = () => sprite.classList.remove("fading");
      sprite.src = url;
      if (sprite.complete) sprite.classList.remove("fading");
    }, 150);
    if (animate) playReaction(emotion);
  }

  function playReaction(emotion) {
    const good = /cheerful|smile|happy|blush/.test(emotion);
    const bad = /concerned|disappointed|disabled/.test(emotion);
    const shock = /shock|crazy|surpris|asking/.test(emotion);
    const cls = good ? "react-happy" : bad ? "react-bad" : shock ? "react-shock" : "";
    if (!cls) return;
    spriteWrap.classList.remove("react-happy", "react-bad", "react-shock");
    void spriteWrap.offsetWidth;
    spriteWrap.classList.add(cls);
    setTimeout(() => spriteWrap.classList.remove(cls), 760);
  }

  function setBackgroundByIndex(idx) {
    const bgs = state.teacher.backgrounds;
    if (!bgs || !bgs.length) return;
    state.lastBackground = Math.max(0, Math.min(idx, bgs.length - 1));
    bgLayer.style.backgroundImage = `url("${encodeURI(bgs[state.lastBackground].file)}")`;
  }

  function applyBlurSetting() {
    if (!stage) return;
    stage.classList.toggle("no-blur", !settings.blurText);
  }

  let typeTimer = null;
  let typing = false;

  function clearTyping() {
    if (typeTimer) { clearTimeout(typeTimer); typeTimer = null; }
    typing = false;
  }

  function typeText(html, speed = 18) {
    return new Promise((resolve) => {
      clearTyping();
      tbNext.classList.remove("show");
      tbText.innerHTML = "";
      const tmp = document.createElement("div");
      tmp.innerHTML = html;

      const nodes = [];
      const walk = (parent) => {
        Array.from(parent.childNodes).forEach((node) => {
          if (node.nodeType === Node.TEXT_NODE) {
            for (const ch of node.textContent) {
              nodes.push(document.createTextNode(ch));
            }
          } else if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node.cloneNode(false);
            const chars = Array.from(node.textContent);
            if (chars.length === 0) {
              nodes.push({ el });
            } else {
              chars.forEach((ch, i) => nodes.push({ el, ch, first: i === 0 }));
            }
          }
        });
      };
      walk(tmp);

      let i = 0;
      typing = true;

      const finish = () => {
        clearTyping();
        tbText.innerHTML = html;
        tbNext.classList.add("show");
        resolve();
      };

      const PUNCT = new Set(["。", ".", "!", "?", ",", "、", ":", ";"]);

      const step = () => {
        if (i >= nodes.length) { finish(); return; }
        if (state.paused) { typeTimer = setTimeout(step, 120); return; }
        const n = nodes[i++];
        if (n instanceof Node) {
          tbText.appendChild(n);
        } else {
          let last = tbText.lastElementChild;
          if (!last || last.tagName !== n.el.tagName || n.first) {
            last = n.el.cloneNode(false);
            tbText.appendChild(last);
          }
          last.textContent += n.ch;
        }
        const ch = n instanceof Node ? n.textContent : n.ch;
        const delay = PUNCT.has(ch) ? speed * 5 : speed;
        typeTimer = setTimeout(step, delay);
      };

      typeText._skip = () => finish();
      typeTimer = setTimeout(step, speed);
    });
  }

  function skipTyping() {
    if (typing && typeText._skip) {
      typeText._skip();
      return true;
    }
    return false;
  }

  async function say(html, opts = {}) {
    textbox.classList.add("visible");
    hud.classList.add("visible");
    choicesEl.classList.remove("visible");
    choicesEl.innerHTML = "";
    state.answeredCurrent = false;
    await typeText(html, opts.speed || 18);
    if (opts.wait) {
      await waitForClickOr(opts.wait);
    }
  }

  let advanceResolvers = [];
  function flushAdvance() {
    const rs = advanceResolvers;
    advanceResolvers = [];
    rs.forEach((r) => r());
  }
  function waitForClickOr(ms) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      advanceResolvers.push(finish);
      if (ms) {

        let remaining = ms;
        const tick = () => {
          if (done) return;
          if (state.paused) { setTimeout(tick, 120); return; }
          remaining -= 120;
          if (remaining <= 0) { finish(); return; }
          setTimeout(tick, 120);
        };
        setTimeout(tick, 120);
      }
    });
  }

  const HANDAKUTEN_CHARS = "ぱぴぷぺぽパピプペポ";
  const DAKUTEN_CHARS =
    "がぎぐげござじずぜぞだぢづでどばびぶべぼゔ" +
    "ガギグゲゴザジズゼゾダヂヅデドバビブベボヴ";

  function dakutenNote(ch) {
    if ([...ch].some((c) => HANDAKUTEN_CHARS.includes(c))) {
      return " The small circle (handakuten, ゜) changes the H sound to a P sound.";
    }
    if ([...ch].some((c) => DAKUTEN_CHARS.includes(c))) {
      return " The two dashes (dakuten, ゛) voice the consonant: K becomes G, S becomes Z, T becomes D, and H becomes B.";
    }
    return "";
  }

  function teachFor(item) {
    if (item.type === "charToRomaji") {
      const note = item.script === "kana" ? dakutenNote(item.char) : "";
      return `<span class="jp">${item.char}</span> is read <b>${item.reading}</b>.${note}`;
    }
    const romaji = item.romaji || kanaToRomaji(item.reading || "");
    return `<span class="jp">${item.char}</span> is read <b>${item.reading || ""}</b> <b>(${romaji})</b> and means <b>${item.meaning}</b>.`;
  }

  function buildPool() {
    const pool = [];

    if (settings.qHiragana) {
      HIRAGANA.forEach((k) => pool.push({
        mode: "choice", kind: "hiragana", script: "kana",
        type: "charToRomaji",
        key: "h:" + k.char,
        char: k.char,
        reading: k.romaji,
        romaji: k.romaji,
      }));
    }
    if (settings.qKatakana) {
      KATAKANA.forEach((k) => pool.push({
        mode: "choice", kind: "katakana", script: "kana",
        type: "charToRomaji",
        key: "k:" + k.char,
        char: k.char,
        reading: k.romaji,
        romaji: k.romaji,
      }));
    }
    if (settings.qWords) {
      const levels = enabledWordLevels();
      if (levels.length) {
        WORDS.forEach((w) => {
          if (levels.indexOf(w.level) === -1) return;
          pool.push({
            mode: "choice", kind: "word",
            type: "meaning",
            key: "w:" + w.word,
            char: w.word,
            reading: w.reading,
            romaji: w.romaji,
            meaning: w.meaning,
            level: w.level,
          });
        });
      }
    }
    if (settings.qKanji) {
      KANJI.forEach((k) => pool.push({
        mode: "choice", kind: "kanji",
        type: "meaning",
        key: "j:" + k.char,
        char: k.char,
        reading: k.reading,
        romaji: kanaToRomaji(k.reading),
        meaning: k.meaning,
      }));
    }
    pool.forEach((it) => { it.teach = teachFor(it); });
    return pool;
  }

  function pickNextQuestion(pool) {
    if (pool.length === 0) return null;

    const recent = state.history.slice(-REPEAT_COOLDOWN);
    const recentSet = new Set(recent);

    let eligible = pool.filter((it) => !recentSet.has(it.key));
    if (eligible.length === 0) eligible = pool;

    const weights = eligible.map((it) => {
      const s = state.stats[it.key];
      if (!s) return 1;
      let w = 1 + (s.wrong * 1.5) - (s.correct * 0.35);
      return Math.max(0.1, w);
    });

    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    let pick = eligible[eligible.length - 1];
    for (let i = 0; i < eligible.length; i++) {
      r -= weights[i];
      if (r <= 0) { pick = eligible[i]; break; }
    }
    return pick;
  }

  function goodEmotions() {
    return state.teacherId === "ayana" ? AYANA_GOOD_EMOTIONS : MIU_GOOD_EMOTIONS;
  }
  function badEmotions() {
    return state.teacherId === "ayana" ? AYANA_BAD_EMOTIONS : MIU_BAD_EMOTIONS;
  }
  function ladderEmotion(list, intensity) {
    const i = Math.min(list.length - 1, Math.floor(intensity * list.length));
    return list[Math.max(0, i)];
  }

  function updateHud() {
    hudCorrect.textContent = state.correct;
    hudTotal.textContent = state.total;
    hudStreak.textContent = state.streak;
    const pct = state.total ? (state.correct / state.total) * 100 : 0;
    hudBarFill.style.width = `${pct}%`;
  }

  async function startGame(teacherId, backgroundIndex) {
    state.busy = true;
    state.paused = false;
    state.teacherId = teacherId;
    state.teacher = TEACHERS[teacherId];
    state.correct = 0;
    state.total = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.current = null;
    state.history = [];
    state.stats = {};
    state.cycle = null;
    state.cycleSeen = null;
    state.lastBackground = backgroundIndex || 0;

    stage.classList.add("fade-out");
    await wait(520);

    nameplate.textContent = state.teacher.name;
    setBackgroundByIndex(state.lastBackground);
    bgLayer.style.opacity = "1";
    choicesEl.classList.remove("visible");
    choicesEl.innerHTML = "";
    textbox.classList.remove("visible");
    hud.classList.remove("visible");

    sprite.src = spriteUrl("regular");
    sprite.setAttribute("data-emotion", "regular");
    sprite.classList.remove("fading");

    screenMenu.classList.remove("active");
    screenGame.classList.add("active");

    await wait(200);
    stage.classList.remove("fade-out");
    textbox.classList.add("visible");
    hud.classList.add("visible");
    updateHud();

    await wait(400);

    state.pool = buildPoolForContent();
    state.busy = false;

    if (state.pool.length === 0) {
      await say("No question types are enabled. Open Settings and turn at least one on.", { wait: 3000 });
      pauseMenu("empty");
      return;
    }

    applyBlurSetting();
    beginSession();
  }

  function buildPoolForContent() {
    if (settings.content === "typing") return typingPool();
    if (settings.content === "translate") return translatePool();
    return buildPool();
  }

  function beginSession() {
    if (settings.session === "cycle") {
      startCycle();
    } else {
      nextInfinite();
    }
  }

  // ---- Unified presentation layer -------------------------------------
  // Each content mode (choice / typing / translate) builds items with a
  // `.mode` field. presentItem() asks the question and shows the right
  // answer UI; when answered it calls completeItem(isCorrect), which
  // records the result and advances the current session (infinite/cycle).

  async function presentItem(item) {
    if (state.paused) return false;
    if (!item) { pauseMenu("empty"); return false; }

    state.current = item;
    state.busy = true;
    state.answeredCurrent = false;

    const askEmotion = state.teacherId === "ayana" ? "smug" : "concerned";
    setSprite(askEmotion, false);

    let askLine;
    if (item.mode === "choice") {
      askLine = item.type === "meaning"
        ? `What does <span class="jp">${item.char}</span> mean?`
        : `What is <span class="jp">${item.char}</span>?`;
    } else if (item.mode === "typing") {
      askLine = item.script === "kanji"
        ? `Type the kanji for <b>${item.meaning}</b> <b>(${item.romaji}</b>).`
        : `Type the ${item.script} for <b>${item.romaji}</b>.`;
    } else {
      askLine = item.direction === "en-ja"
        ? `Translate into Japanese: <b>${item.english}</b>`
        : `Translate into English: <span class="jp">${item.japanese}</span>`;
    }
    await say(askLine, { wait: 1000 });

    if (state.paused) { state.busy = false; return false; }

    if (item.mode === "choice") showChoiceOptions(item);
    else showTextInput(item);

    state.busy = false;
    return true;
  }

  async function completeItem(isCorrect) {
    const item = state.current;
    state.total++;
    if (isCorrect) {
      state.correct++;
      state.streak++;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
    } else {
      state.streak = 0;
    }
    const stats = state.stats[item.key] || (state.stats[item.key] = { correct: 0, wrong: 0 });
    if (isCorrect) stats.correct++; else stats.wrong++;
    state.history.push(item.key);
    updateHud();

    bgTint.classList.remove("flash-good", "flash-bad");
    void bgTint.offsetWidth;
    bgTint.classList.add(isCorrect ? "flash-good" : "flash-bad");
    setTimeout(() => bgTint.classList.remove("flash-good", "flash-bad"), 520);

    const correctRatio = state.correct / Math.max(1, state.total);
    const wrongRatio = 1 - correctRatio;
    if (isCorrect) setSprite(ladderEmotion(goodEmotions(), correctRatio));
    else setSprite(ladderEmotion(badEmotions(), wrongRatio));

    await wait(700);
    choicesEl.classList.remove("visible");
    await wait(220);

    await say(isCorrect ? "Correct." : "Incorrect.", { wait: 1000 });

    const teach = item.teach;
    if (settings.teaching && teach) {
      setSprite(state.teacherId === "ayana" ? "neutral" : "regular", false);
      await say(teach, { wait: 3800 });
    }

    await wait(120);

    if (settings.session === "cycle") {
      advanceCycle(isCorrect);
    } else {
      nextInfinite();
    }
  }

  function nextInfinite() {
    if (state.paused) return;
    const item = pickNextQuestion(state.pool);
    presentItem(item);
  }

  // ---- Cycle session ---------------------------------------------------

  function startCycle() {
    const size = Math.min(settings.cycleLength, state.pool.length);
    if (!state.cycleSeen) state.cycleSeen = new Set();
    let fresh = state.pool.filter((it) => !state.cycleSeen.has(it.key));
    if (fresh.length < size) {
      state.cycleSeen = new Set();
      fresh = state.pool.slice();
    }
    const picked = shuffle(fresh).slice(0, size);
    picked.forEach((it) => state.cycleSeen.add(it.key));
    state.cycle = {
      questions: picked.map((it) => it),
      index: 0,
      wrong: [],
      roundSize: picked.length,
      phase: "main",
    };
    state.history = [];
    presentCycleQuestion();
  }

  function presentCycleQuestion() {
    const c = state.cycle;
    if (!c) return;
    if (c.index >= c.questions.length) {
      finishCycleRound();
      return;
    }
    presentItem(c.questions[c.index]);
  }

  function advanceCycle(isCorrect) {
    const c = state.cycle;
    if (!c) { nextInfinite(); return; }
    if (!isCorrect) {
      const item = c.questions[c.index];
      if (item && !c.wrong.some((w) => w.key === item.key)) c.wrong.push(item);
    }
    c.index++;
    presentCycleQuestion();
  }

  async function finishCycleRound() {
    const c = state.cycle;
    if (!c) return;

    if (c.wrong.length > 0) {
      state.busy = true;
      await say("Let's review the ones you missed.", { wait: 1400 });
      c.questions = shuffle(c.wrong.slice());
      c.wrong = [];
      c.index = 0;
      c.phase = "review";
      state.busy = false;
      presentCycleQuestion();
      return;
    }

    state.busy = true;
    await say("Cycle complete! Every answer was correct.", { wait: 1200 });
    state.busy = false;
    showCycleChoices();
  }

  function showCycleChoices() {
    state.paused = true;
    clearTyping();
    choicesEl.innerHTML = "";

    const tag = document.createElement("div");
    tag.className = "prompt-tag";
    tag.textContent = "Cycle complete";
    choicesEl.appendChild(tag);

    const again = document.createElement("button");
    again.className = "vn-button choice-button";
    again.textContent = "Replay these " + state.cycle.roundSize + " questions";
    again.addEventListener("click", () => {
      choicesEl.classList.remove("visible");
      choicesEl.innerHTML = "";
      state.paused = false;
      startCycle();
    });
    choicesEl.appendChild(again);

    const next = document.createElement("button");
    next.className = "vn-button choice-button";
    next.textContent = "Next " + Math.min(settings.cycleLength, state.pool.length) + " questions";
    next.addEventListener("click", () => {
      choicesEl.classList.remove("visible");
      choicesEl.innerHTML = "";
      state.paused = false;
      startCycle();
    });
    choicesEl.appendChild(next);

    const end = document.createElement("button");
    end.className = "vn-button choice-button";
    end.textContent = "End session";
    end.addEventListener("click", () => {
      choicesEl.classList.remove("visible");
      choicesEl.innerHTML = "";
      state.paused = false;
      goToMenu();
    });
    choicesEl.appendChild(end);

    textbox.classList.add("visible");
    tbText.innerHTML = `<span class="flash-good">Nice work! You finished this cycle.</span>`;
    tbNext.classList.remove("show");
    choicesEl.classList.add("visible");
  }

  function typingPool() {
    const pool = [];
    if (settings.typeHiragana) HIRAGANA.forEach((k) => pool.push({
      mode: "typing", kind: "typing", script: "hiragana", key: "th:" + k.char,
      char: k.char, romaji: k.romaji, answer: k.char, prompt: "Type the hiragana for",
      accept: [k.char, k.romaji],
      teach: `<span class="jp">${k.char}</span> is read <b>${k.romaji}</b>.`,
    }));
    if (settings.typeKatakana) KATAKANA.forEach((k) => pool.push({
      mode: "typing", kind: "typing", script: "katakana", key: "tk:" + k.char,
      char: k.char, romaji: k.romaji, answer: k.char, prompt: "Type the katakana for",
      accept: [k.char, k.romaji],
      teach: `<span class="jp">${k.char}</span> is read <b>${k.romaji}</b>.`,
    }));
    if (settings.typeKanji) KANJI.forEach((k) => pool.push({
      mode: "typing", kind: "typing", script: "kanji", key: "tj:" + k.char,
      char: k.char, reading: k.reading, romaji: kanaToRomaji(k.reading),
      meaning: k.meaning, answer: k.char, prompt: "Type the kanji for",
      accept: [k.char, kanaToRomaji(k.reading)],
      teach: `<span class="jp">${k.char}</span> is read <b>${k.reading}</b> <b>(${kanaToRomaji(k.reading)})</b> and means <b>${k.meaning}</b>.`,
    }));
    return pool;
  }

  function translatePool() {
    const pool = [];
    const levels = enabledWordLevels();
    SENTENCES.forEach((s, i) => {
      if (levels.length && levels.indexOf(s.level) === -1) return;
      if (settings.translateEnJa) {
        pool.push({
          mode: "translate", direction: "en-ja", level: s.level,
          key: "sen:" + i + ":en-ja",
          english: s.english, japanese: s.japanese, reading: s.reading, romaji: s.romaji,
          prompt: "Type it in Japanese",
          accept: [s.japanese, s.reading, s.romaji],
          teach: `<span class="jp">${s.japanese}</span> <b>(${s.romaji})</b> means <b>${s.english}</b>.`,
        });
      }
      if (settings.translateJaEn) {
        pool.push({
          mode: "translate", direction: "ja-en", level: s.level,
          key: "sen:" + i + ":ja-en",
          english: s.english, japanese: s.japanese, reading: s.reading, romaji: s.romaji,
          prompt: "Type it in English",
          accept: englishAcceptList(s.english),
          teach: `<span class="jp">${s.japanese}</span> <b>(${s.romaji})</b> means <b>${s.english}</b>.`,
        });
      }
    });
    return pool;
  }

  function englishAcceptList(english) {
    const list = [english];
    // accept without trailing punctuation and article variations
    list.push(english.replace(/[.?!]+$/, ""));
    list.push(english.replace(/[.?!]+$/, "").replace(/^to\s+/i, ""));
    return list;
  }

  function normalizeTyping(s) {
    return String(s || "")
      .trim()
      .toLowerCase()
      .replace(/[\s\u3000]+/g, "")
      .replace(/[.,!?。、！？'"'"]/g, "")
      .replace(/[’']/g, "'");
  }

  function answerMatches(item, raw) {
    const val = normalizeTyping(raw);
    if (!val) return false;
    const list = item.accept || (item.answer ? [item.answer] : []);
    return list.some((a) => normalizeTyping(a) === val);
  }

  function showTextInput(item) {
    choicesEl.innerHTML = "";

    const tag = document.createElement("div");
    tag.className = "prompt-tag";
    tag.textContent = item.prompt;
    choicesEl.appendChild(tag);

    const spec = document.createElement("div");
    spec.className = "prompt-char typing-spec";
    if (item.mode === "translate") {
      if (item.direction === "en-ja") {
        spec.textContent = item.english;
        spec.classList.add("spec-en");
        spec.style.fontSize = "clamp(1.4rem, 5vh, 2.4rem)";
      } else {
        spec.textContent = item.japanese;
        spec.style.fontSize = "clamp(1.8rem, 6vh, 2.8rem)";
      }
    } else if (item.script === "kanji") {
      spec.textContent = item.meaning;
      spec.style.fontSize = "clamp(1.6rem, 6vh, 3rem)";
    } else {
      spec.textContent = item.romaji;
    }
    choicesEl.appendChild(spec);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "typing-input";
    input.setAttribute("autocomplete", "off");
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("autocorrect", "off");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("lang", item.mode === "translate" && item.direction === "ja-en" ? "en" : "ja");
    input.placeholder = item.mode === "translate" && item.direction === "ja-en" ? "Type in English" : "Type here";
    choicesEl.appendChild(input);

    const row = document.createElement("div");
    row.className = "typing-buttons";

    const submit = document.createElement("button");
    submit.className = "vn-button choice-button typing-submit";
    submit.textContent = "Check";
    row.appendChild(submit);

    const reveal = document.createElement("button");
    reveal.className = "vn-button choice-button typing-skip";
    reveal.textContent = "Show answer";
    row.appendChild(reveal);

    choicesEl.appendChild(row);
    choicesEl.classList.add("visible");

    const finish = (correct) => {
      if (state.answeredCurrent) return;
      state.answeredCurrent = true;
      input.disabled = true;
      submit.disabled = true;
      reveal.disabled = true;
      completeItem(correct);
    };

    submit.addEventListener("click", () => finish(answerMatches(item, input.value)));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); submit.click(); }
    });
    reveal.addEventListener("click", () => finish(false));

    setTimeout(() => input.focus(), 60);
  }

  // ---- Choice mode -----------------------------------------------------

  function optionsForChoice(item) {
    const correct = item.type === "charToRomaji" ? item.reading : item.meaning;
    let candidates;
    if (item.type === "charToRomaji") {
      candidates = shuffle([...HIRAGANA, ...KATAKANA].map((x) => x.romaji));
    } else {
      candidates = shuffle([...WORDS, ...KANJI].map((x) => x.meaning));
    }
    const seen = new Set([correct]);
    const filler = [];
    for (const c of candidates) {
      if (filler.length >= 3) break;
      if (seen.has(c)) continue;
      seen.add(c);
      filler.push(c);
    }
    const options = shuffle([correct, ...filler]);
    return { options, answer: options.indexOf(correct) };
  }

  function showChoiceOptions(item) {
    const { options, answer } = optionsForChoice(item);
    item.options = options;
    item.answer = answer;

    choicesEl.innerHTML = "";
    const big = document.createElement("div");
    big.className = "prompt-char";
    big.textContent = item.char;
    if (item.type === "meaning") big.style.fontSize = "clamp(3rem, 9vh, 5rem)";
    choicesEl.appendChild(big);

    const tag = document.createElement("div");
    tag.className = "prompt-tag";
    tag.textContent = item.type === "meaning" ? "What does it mean?" : "What is the reading?";
    choicesEl.appendChild(tag);

    options.forEach((opt, i) => {
      const b = document.createElement("button");
      b.className = "vn-button choice-button";
      b.textContent = opt;
      b.dataset.index = i;
      b.addEventListener("click", () => onChoiceAnswer(i));
      choicesEl.appendChild(b);
    });

    choicesEl.classList.add("visible");
    state.answeredCurrent = false;
  }

  function onChoiceAnswer(index) {
    if (state.paused || state.busy || state.answeredCurrent) return;
    state.answeredCurrent = true;
    const item = state.current;
    const isCorrect = index === item.answer;

    const btns = Array.from(choicesEl.querySelectorAll(".choice-button"));
    btns.forEach((b) => { b.disabled = true; });
    if (isCorrect) {
      if (btns[index]) btns[index].classList.add("correct");
    } else {
      if (btns[index]) btns[index].classList.add("wrong");
      if (btns[item.answer]) btns[item.answer].classList.add("correct");
    }

    completeItem(isCorrect);
  }

  async function pauseMenu(reason) {
    state.paused = true;
    state.busy = false;
    clearTyping();
    choicesEl.classList.remove("visible");
    choicesEl.innerHTML = "";

    const ratio = state.total ? state.correct / state.total : 0;
    let emo;
    if (ratio >= 0.85) emo = "cheerful-blush";
    else if (ratio >= 0.6) emo = "smile";
    else if (ratio >= 0.4) emo = "regular";
    else emo = "disappointed";
    setSprite(emo);

    if (reason !== "empty" && state.total > 0) {
      textbox.classList.add("visible");
      tbText.innerHTML = `<span class="flash-good">Paused. Correct: ${state.correct} / ${state.total}</span>   Best streak: ${state.bestStreak}`;
      tbNext.classList.remove("show");
    }

    choicesEl.innerHTML = "";
    const tag = document.createElement("div");
    tag.className = "prompt-tag";
    tag.textContent = reason === "empty" ? "Nothing to ask" : "Paused";
    choicesEl.appendChild(tag);

    if (reason !== "empty") {
      const resume = document.createElement("button");
      resume.className = "vn-button choice-button";
      resume.textContent = "Keep going";
      resume.addEventListener("click", () => {
        choicesEl.classList.remove("visible");
        choicesEl.innerHTML = "";
        state.paused = false;

        if (!state.current || state.answeredCurrent) {
          if (settings.session === "cycle") presentCycleQuestion();
          else nextInfinite();
        } else {
          if (state.current.mode === "choice") showChoiceOptions(state.current);
          else showTextInput(state.current);
          state.busy = false;
        }
      });
      choicesEl.appendChild(resume);
    }

    const endBtn = document.createElement("button");
    endBtn.className = "vn-button choice-button";
    endBtn.textContent = "End session";
    endBtn.addEventListener("click", () => {
      choicesEl.classList.remove("visible");
      choicesEl.innerHTML = "";
      state.paused = false;
      goToMenu();
    });
    choicesEl.appendChild(endBtn);

    await wait(300);
    choicesEl.classList.add("visible");
  }

  let bgPickerEl = null;

  function clearBgPicker() {
    if (bgPickerEl && bgPickerEl.parentNode) bgPickerEl.parentNode.removeChild(bgPickerEl);
    bgPickerEl = null;
  }

  function showTeacherOptions(teacherId) {
    clearBgPicker();
    const teacher = TEACHERS[teacherId];
    const bgs = teacher.backgrounds;

    if (bgs.length <= 1) {
      startGame(teacherId, 0);
      return;
    }

    bgPickerEl = document.createElement("div");
    bgPickerEl.className = "bg-picker";

    const title = document.createElement("div");
    title.className = "bg-picker-title";
    title.textContent = "Choose a background";
    bgPickerEl.appendChild(title);

    const list = document.createElement("div");
    list.className = "bg-picker-list";

    let selected = 0;

    const startBtn = document.createElement("button");
    startBtn.className = "vn-button";
    startBtn.style.marginTop = "4px";
    startBtn.textContent = "Start lesson";

    bgs.forEach((bg, i) => {
      const opt = document.createElement("button");
      opt.className = "bg-option" + (i === selected ? " selected" : "");
      opt.textContent = bg.label;
      opt.addEventListener("click", () => {
        selected = i;
        list.querySelectorAll(".bg-option").forEach((o, j) => {
          o.classList.toggle("selected", j === i);
        });
      });
      list.appendChild(opt);
    });

    bgPickerEl.appendChild(list);
    bgPickerEl.appendChild(startBtn);

    startBtn.addEventListener("click", () => {
      clearBgPicker();
      startGame(teacherId, selected);
    });

    menuButtons.insertAdjacentElement("afterend", bgPickerEl);
  }

  function syncSettingsInputs() {
    document.querySelectorAll("[data-setting]").forEach((input) => {
      const key = input.dataset.setting;
      input.checked = !!settings[key];
    });
    document.querySelectorAll("[data-content]").forEach((input) => {
      input.checked = settings.content === input.dataset.content;
    });
    document.querySelectorAll("[data-session]").forEach((input) => {
      input.checked = settings.session === input.dataset.session;
    });
    updateWordLevelsState();
    updateModeControls();
    validateQuestionSettings();
    if (cycleLengthValue) cycleLengthValue.textContent = settings.cycleLength;
  }

  function updateModeControls() {
    if (cycleControlsEl) cycleControlsEl.classList.toggle("active", settings.session === "cycle");
    if (typingControlsEl) typingControlsEl.classList.toggle("active", settings.content === "typing");
    if (translateControlsEl) translateControlsEl.classList.toggle("active", settings.content === "translate");
    if (contentChoiceOpts) contentChoiceOpts.classList.toggle("inactive", settings.content !== "choice");
  }

  function updateWordLevelsState() {
    if (!wordLevelsEl) return;
    wordLevelsEl.classList.toggle("disabled", !settings.qWords);
  }

  function validateQuestionSettings() {
    let ok;
    if (settings.content === "typing") {
      ok = settings.typeHiragana || settings.typeKatakana || settings.typeKanji;
      settingsNote.textContent = ok ? "" : "Pick at least one typing script.";
    } else if (settings.content === "translate") {
      ok = settings.translateEnJa || settings.translateJaEn;
      settingsNote.textContent = ok ? "" : "Pick at least one translation direction.";
    } else {
      ok = settings.qHiragana || settings.qKatakana || settings.qKanji || settings.qWords;
      settingsNote.textContent = ok ? "" : "At least one question type should stay on.";
    }
  }

  function openSettings() {
    syncSettingsInputs();
    applyBlurSetting();
    state.paused = true;
    settingsOverlay.classList.add("open");
  }
  function closeSettings() {
    settingsOverlay.classList.remove("open");

    if (screenGame.classList.contains("active")) state.paused = false;
  }

  document.querySelectorAll("[data-setting]").forEach((input) => {
    input.addEventListener("change", () => {
      const key = input.dataset.setting;
      settings[key] = input.checked;
      saveSettings();
      updateWordLevelsState();
      validateQuestionSettings();
      applyBlurSetting();
    });
  });

  document.querySelectorAll("[data-content]").forEach((input) => {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      settings.content = input.dataset.content;
      saveSettings();
      updateModeControls();
      validateQuestionSettings();
    });
  });

  document.querySelectorAll("[data-session]").forEach((input) => {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      settings.session = input.dataset.session;
      saveSettings();
      updateModeControls();
      validateQuestionSettings();
    });
  });

  document.querySelectorAll("[data-typing-type]").forEach((input) => {
    input.addEventListener("change", () => {
      settings[input.dataset.typingType] = input.checked;
      saveSettings();
      validateQuestionSettings();
    });
  });

  document.querySelectorAll("[data-translate-type]").forEach((input) => {
    input.addEventListener("change", () => {
      settings[input.dataset.translateType] = input.checked;
      saveSettings();
      validateQuestionSettings();
    });
  });

  if (cycleDec && cycleInc) {
    cycleDec.addEventListener("click", () => {
      settings.cycleLength = Math.max(2, settings.cycleLength - 1);
      cycleLengthValue.textContent = settings.cycleLength;
      saveSettings();
    });
    cycleInc.addEventListener("click", () => {
      settings.cycleLength = Math.min(50, settings.cycleLength + 1);
      cycleLengthValue.textContent = settings.cycleLength;
      saveSettings();
    });
  }

  $("openSettingsFromGame").addEventListener("click", openSettings);
  $("closeSettings").addEventListener("click", closeSettings);
  settingsOverlay.addEventListener("click", (e) => {
    if (e.target === settingsOverlay) closeSettings();
  });

  async function goToMenu() {
    clearTyping();
    clearBgPicker();
    state.paused = false;
    state.busy = false;
    stage.classList.add("fade-out");
    await wait(520);
    screenGame.classList.remove("active");
    screenMenu.classList.add("active");
    textbox.classList.remove("visible");
    hud.classList.remove("visible");
    choicesEl.classList.remove("visible");
    choicesEl.innerHTML = "";
    sprite.src = "";
    sprite.removeAttribute("data-emotion");
    state.busy = false;
    await wait(120);
    stage.classList.remove("fade-out");
  }

  function isTypingTarget(el) {
    return el && el.closest && el.closest(".typing-input, input, textarea");
  }

  function advance() {
    if (state.paused) return;
    if (settings.content !== "choice" && choicesEl.classList.contains("visible")) return;
    if (skipTyping()) return;
    flushAdvance();
  }

  stage.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    if (e.target.closest(".settings-overlay")) return;
    if (isTypingTarget(e.target)) return;
    if (state.paused) return;
    if (choicesEl.classList.contains("visible")) return;
    advance();
  });
  window.addEventListener("keydown", (e) => {
    if (isTypingTarget(document.activeElement)) return;
    if (e.key === " " || e.key === "Enter") { advance(); }
    if (e.key === "Escape") closeSettings();
  });

  document.querySelectorAll(".teacher-button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.busy) return;
      showTeacherOptions(btn.dataset.teacher);
    });
  });

  menuBack.addEventListener("click", () => {

    if (screenGame.classList.contains("active")) pauseMenu("user");
  });

  window.__learnHappily = { state, settings };

  applyBlurSetting();
})();
