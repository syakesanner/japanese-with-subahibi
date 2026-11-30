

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
  };
  const SETTINGS_KEY = "learnHappilySettings";
  let settings = loadSettings();

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(raw));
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

  function teachFor(item) {
    if (item.teach) return item.teach;
    if (item.type === "charToRomaji") {
      return `<span class="jp">${item.char}</span> is read <b>${item.reading}</b>.`;
    }
    return `<span class="jp">${item.char}</span> is read <b>${item.reading}</b> and means <b>${item.meaning}</b>.`;
  }

  function buildPool() {
    const pool = [];

    if (settings.qHiragana) {
      HIRAGANA.forEach((k) => pool.push({
        kind: "hiragana",
        type: "charToRomaji",
        key: "h:" + k.char,
        char: k.char,
        reading: k.romaji,
        teach: k.teach,
      }));
    }
    if (settings.qKatakana) {
      KATAKANA.forEach((k) => pool.push({
        kind: "katakana",
        type: "charToRomaji",
        key: "k:" + k.char,
        char: k.char,
        reading: k.romaji,
        teach: k.teach,
      }));
    }
    if (settings.qWords) {
      const levels = enabledWordLevels();
      if (levels.length) {
        WORDS.forEach((w) => {
          if (levels.indexOf(w.level) === -1) return;
          pool.push({
            kind: "word",
            type: "meaning",
            key: "w:" + w.word,
            char: w.word,
            reading: w.reading,
            meaning: w.meaning,
            level: w.level,
          });
        });
      }
    }
    if (settings.qKanji) {
      KANJI.forEach((k) => pool.push({
        kind: "kanji",
        type: "meaning",
        key: "j:" + k.char,
        char: k.char,
        reading: k.reading,
        meaning: k.meaning,
      }));
    }
    return pool;
  }

  function buildOptions(correct, type) {
    let candidates;
    if (type === "charToRomaji") {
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

  function toQuestion(item) {
    if (item.type === "charToRomaji") {
      const { options, answer } = buildOptions(item.reading, "charToRomaji");
      return {
        type: "charToRomaji",
        key: item.key,
        char: item.char,
        teach: teachFor(item),
        prompt: "What is the reading?",
        options,
        answer,
        reading: item.reading,
        meaning: null,
      };
    }
    const { options, answer } = buildOptions(item.meaning, "meaning");
    return {
      type: "meaning",
      key: item.key,
      char: item.char,
      teach: teachFor(item),
      prompt: "What does it mean?",
      options,
      answer,
      reading: item.reading,
      meaning: item.meaning,
    };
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

    state.pool = buildPool();
    state.busy = false;

    if (state.pool.length === 0) {
      await say("No question types are enabled. Open Settings and turn at least one on.", { wait: 3000 });
      pauseMenu("empty");
      return;
    }

    askNext();
  }

  async function askNext() {
    if (state.paused) return;
    const item = pickNextQuestion(state.pool);
    if (!item) { pauseMenu("empty"); return; }

    const q = toQuestion(item);
    state.current = q;
    state.busy = true;
    state.answeredCurrent = false;

    const askEmotion = state.teacherId === "ayana" ? "smug" : "concerned";
    setSprite(askEmotion, false);

    const askLine = q.type === "meaning"
      ? `What does <span class="jp">${q.char}</span> mean?`
      : `What is <span class="jp">${q.char}</span>?`;
    await say(askLine, { wait: 1000 });

    if (state.paused) { state.busy = false; return; }
    showChoices(q);
    state.busy = false;
  }

  function showChoices(q) {
    choicesEl.innerHTML = "";
    const big = document.createElement("div");
    big.className = "prompt-char";
    big.textContent = q.char;
    if (q.type === "meaning") big.style.fontSize = "clamp(3rem, 9vh, 5rem)";
    choicesEl.appendChild(big);

    const tag = document.createElement("div");
    tag.className = "prompt-tag";
    tag.textContent = q.prompt;
    choicesEl.appendChild(tag);

    q.options.forEach((opt, i) => {
      const b = document.createElement("button");
      b.className = "vn-button choice-button";
      b.textContent = opt;
      b.dataset.index = i;
      b.addEventListener("click", () => onAnswer(i, b));
      choicesEl.appendChild(b);
    });

    choicesEl.classList.add("visible");
    state.answeredCurrent = false;
  }

  async function onAnswer(index, btn) {
    if (state.paused || state.busy || state.answeredCurrent) return;
    state.answeredCurrent = true;
    state.busy = true;
    const q = state.current;
    const isCorrect = index === q.answer;

    const btns = Array.from(choicesEl.querySelectorAll(".choice-button"));
    btns.forEach((b) => { b.disabled = true; });

    state.total++;

    if (isCorrect) {
      state.correct++;
      state.streak++;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      btn.classList.add("correct");
    } else {
      state.streak = 0;
      btn.classList.add("wrong");
      btns[q.answer].classList.add("correct");
    }

    const stats = state.stats[q.key] || (state.stats[q.key] = { correct: 0, wrong: 0 });
    if (isCorrect) stats.correct++; else stats.wrong++;
    state.history.push(q.key);

    updateHud();

    bgTint.classList.remove("flash-good", "flash-bad");
    void bgTint.offsetWidth;
    bgTint.classList.add(isCorrect ? "flash-good" : "flash-bad");
    setTimeout(() => bgTint.classList.remove("flash-good", "flash-bad"), 520);

    const correctRatio = state.correct / Math.max(1, state.total);
    const wrongRatio = 1 - correctRatio;
    if (isCorrect) setSprite(ladderEmotion(goodEmotions(), correctRatio));
    else setSprite(ladderEmotion(badEmotions(), wrongRatio));

    await wait(750);
    choicesEl.classList.remove("visible");
    await wait(240);

    await say(isCorrect ? "Correct." : "Incorrect.", { wait: 1100 });

    if (settings.teaching && q.teach) {
      setSprite(state.teacherId === "ayana" ? "neutral" : "regular", false);
      await say(q.teach, { wait: 4200 });
    }

    await wait(120);
    askNext();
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

        if (!state.current || state.answeredCurrent) askNext();
        else { showChoices(state.current); state.busy = false; }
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
    updateWordLevelsState();
    validateQuestionSettings();
  }

  function updateWordLevelsState() {
    if (!wordLevelsEl) return;
    wordLevelsEl.classList.toggle("disabled", !settings.qWords);
  }

  function validateQuestionSettings() {
    if (!settings.qHiragana && !settings.qKatakana && !settings.qKanji && !settings.qWords) {
      settingsNote.textContent = "At least one question type should stay on.";
    } else {
      settingsNote.textContent = "";
    }
  }

  function openSettings() {
    syncSettingsInputs();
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
    });
  });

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

  function advance() {
    if (state.paused) return;
    if (skipTyping()) return;
    flushAdvance();
  }

  stage.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    if (e.target.closest(".settings-overlay")) return;
    if (state.paused) return;
    if (choicesEl.classList.contains("visible")) return;
    advance();
  });
  window.addEventListener("keydown", (e) => {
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
})();
