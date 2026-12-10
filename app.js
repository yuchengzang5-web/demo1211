// ==========================================================================
// 3 种女性能量原型测试 — 核心交互、计分图谱、第 28-30 题交叉验证与海报导出引擎
// ==========================================================================

(function () {
  const DATA = window.QUIZ_DATA;
  const STORAGE_KEY = "female_energy_archetype_quiz_v1";

  const state = {
    view: "cover", // cover | quiz | calculating | result
    currentIndex: 0,
    answers: {}, // { 1: 'A', 2: 'B', ... }
    autoAdvance: true,
    isDemoResult: false
  };

  let autoAdvanceTimer = null;
  let toastTimer = null;

  // DOM 缓存
  const els = {
    navTitle: document.getElementById("nav-title"),
    btnNavBack: document.getElementById("btn-nav-back"),
    btnNavMore: document.getElementById("btn-nav-more"),

    views: {
      cover: document.getElementById("view-cover"),
      quiz: document.getElementById("view-quiz"),
      calculating: document.getElementById("view-calculating"),
      result: document.getElementById("view-result")
    },

    coverInstructions: document.getElementById("cover-instructions"),
    coverPrenotices: document.getElementById("cover-prenotices"),
    btnStartQuiz: document.getElementById("btn-start-quiz"),
    btnResumeQuiz: document.getElementById("btn-resume-quiz"),
    btnEncyCover: document.getElementById("btn-open-encyclopedia-cover"),
    btnQuickDemoCover: document.getElementById("btn-quick-demo-cover"),

    btnOpenSheet: document.getElementById("btn-open-sheet"),
    quizProgressText: document.getElementById("quiz-progress-text"),
    quizProgressBar: document.getElementById("quiz-progress-bar"),
    btnToggleAuto: document.getElementById("btn-toggle-auto"),
    quizStage: document.getElementById("quiz-question-card"),
    quizEyebrow: document.getElementById("quiz-eyebrow"),
    quizQuestionText: document.getElementById("quiz-question-text"),
    quizOptionsList: document.getElementById("quiz-options-list"),
    btnPrevQ: document.getElementById("btn-prev-q"),
    btnNextQ: document.getElementById("btn-next-q"),

    resultContainer: document.getElementById("result-scroll-container"),

    modalMore: document.getElementById("modal-more"),
    menuAnsweredBadge: document.getElementById("menu-answered-badge"),
    modalSheet: document.getElementById("modal-sheet"),
    answerGrid: document.getElementById("answer-grid"),
    answerReviewList: document.getElementById("answer-review-list"),
    modalEncyclopedia: document.getElementById("modal-encyclopedia"),
    encyclopediaBody: document.getElementById("encyclopedia-body"),
    modalPoster: document.getElementById("modal-poster"),
    posterCanvas: document.getElementById("poster-canvas"),
    btnDownloadPoster: document.getElementById("btn-download-poster"),

    toast: document.getElementById("toast")
  };

  // ==================== 初始化 ====================
  function init() {
    loadSavedState();
    renderCoverStaticContent();
    renderEncyclopediaModal();
    updateCoverButtons();
    bindEvents();
    switchView("cover");
  }

  function loadSavedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.answers === "object") {
        state.answers = parsed.answers || {};
      }
      if (typeof parsed.currentIndex === "number") {
        state.currentIndex = Math.max(0, Math.min(DATA.questions.length - 1, parsed.currentIndex));
      }
      if (typeof parsed.autoAdvance === "boolean") {
        state.autoAdvance = parsed.autoAdvance;
      }
    } catch (e) {
      // 忽略异常缓存
    }
    syncAutoAdvanceUI();
  }

  function saveState() {
    if (state.isDemoResult) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          answers: state.answers,
          currentIndex: state.currentIndex,
          autoAdvance: state.autoAdvance
        })
      );
    } catch (e) {
      // 忽略存储配额错误
    }
  }

  function getAnsweredCount() {
    return DATA.questions.filter((q) => ["A", "B", "C"].includes(state.answers[q.id])).length;
  }

  // ==================== 封面渲染 ====================
  function renderCoverStaticContent() {
    els.coverInstructions.innerHTML = DATA.meta.instructions
      .map((line) => `<li>${escapeHTML(line)}</li>`)
      .join("");

    els.coverPrenotices.innerHTML = DATA.meta.preNotices
      .map(
        (item) => `
        <article class="numbered-item">
          <div class="numbered-head">
            <span class="num-index">${item.num}</span>
            <h4 class="numbered-title">${escapeHTML(item.title)}</h4>
          </div>
          <p class="numbered-body">${escapeHTML(item.text)}</p>
        </article>
      `
      )
      .join("");
  }

  function updateCoverButtons() {
    const count = getAnsweredCount();
    const total = DATA.questions.length;
    if (count === 0) {
      els.btnResumeQuiz.classList.add("hidden");
      els.btnStartQuiz.textContent = "开始直觉探索";
    } else if (count < total) {
      els.btnResumeQuiz.classList.remove("hidden");
      els.btnResumeQuiz.textContent = `继续上次进度（已答 ${count}/${total}）`;
      els.btnStartQuiz.textContent = "重新开始测试";
    } else {
      els.btnResumeQuiz.classList.remove("hidden");
      els.btnResumeQuiz.textContent = "查看我的上次能量报告";
      els.btnStartQuiz.textContent = "重新开始测试";
    }
  }

  // ==================== 视图路由 ====================
  function switchView(target) {
    clearTimeout(autoAdvanceTimer);
    state.view = target;

    Object.entries(els.views).forEach(([key, node]) => {
      node.classList.toggle("active", key === target);
    });

    if (target === "cover") {
      els.btnNavBack.style.visibility = "hidden";
      updateCoverButtons();
    } else {
      els.btnNavBack.style.visibility = "visible";
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ==================== 答题流程 ====================
  function startNewQuiz() {
    state.isDemoResult = false;
    state.answers = {};
    state.currentIndex = 0;
    saveState();
    renderQuestion(false);
    switchView("quiz");
  }

  function resumeQuizOrResult() {
    state.isDemoResult = false;
    const count = getAnsweredCount();
    if (count === DATA.questions.length) {
      renderResultReport();
      switchView("result");
    } else {
      // 定位到第一道未答题
      const firstUnanswered = DATA.questions.findIndex((q) => !state.answers[q.id]);
      state.currentIndex = firstUnanswered >= 0 ? firstUnanswered : state.currentIndex;
      renderQuestion(false);
      switchView("quiz");
    }
  }

  function pad2(n) {
    return n < 10 ? `0${n}` : `${n}`;
  }

  function renderQuestion(animate = true) {
    const total = DATA.questions.length;
    const q = DATA.questions[state.currentIndex];
    const currentPick = state.answers[q.id] || null;

    const updateDOM = () => {
      // 进度数字与进度条
      els.quizProgressText.textContent = `${pad2(q.id)} / ${pad2(total)}`;
      const pct = ((state.currentIndex + 1) / total) * 100;
      els.quizProgressBar.style.width = `${pct.toFixed(2)}%`;
      els.quizProgressBar.parentElement.setAttribute("aria-valuenow", String(q.id));

      // 眉标与题目正文
      els.quizEyebrow.textContent = q.category || "SELF-REPORT ITEM";
      els.quizQuestionText.textContent = `${q.id}. ${q.text}`;

      // 渲染 A / B / C 三个选项
      els.quizOptionsList.innerHTML = ["A", "B", "C"]
        .map((optKey) => {
          const isSelected = currentPick === optKey;
          return `
            <button
              type="button"
              class="option-card ${isSelected ? "selected" : ""}"
              data-opt="${optKey}"
              role="radio"
              aria-checked="${isSelected ? "true" : "false"}"
            >
              <span class="option-radio" aria-hidden="true"></span>
              <span class="option-content">
                <span class="option-letter">${optKey}.</span>${escapeHTML(q.options[optKey])}
              </span>
            </button>
          `;
        })
        .join("");

      // 底部按钮状态（还原 Subjectivity 最后一题变为「查看结果」）
      els.btnPrevQ.disabled = state.currentIndex === 0;
      if (state.currentIndex === total - 1) {
        els.btnNextQ.textContent = "查看结果";
      } else {
        els.btnNextQ.textContent = "下一题";
      }
      els.btnNextQ.classList.toggle("muted-state", !currentPick);
    };

    if (animate) {
      els.quizStage.classList.add("switching");
      setTimeout(() => {
        updateDOM();
        els.quizStage.classList.remove("switching");
      }, 130);
    } else {
      updateDOM();
    }
  }

  function selectOption(optKey) {
    clearTimeout(autoAdvanceTimer);
    state.isDemoResult = false;
    const q = DATA.questions[state.currentIndex];
    state.answers[q.id] = optKey;
    saveState();

    // 立即更新当前卡片选中态，给予清晰视觉反馈
    const cards = els.quizOptionsList.querySelectorAll(".option-card");
    cards.forEach((card) => {
      const matched = card.getAttribute("data-opt") === optKey;
      card.classList.toggle("selected", matched);
      card.setAttribute("aria-checked", matched ? "true" : "false");
    });
    els.btnNextQ.classList.remove("muted-state");

    // 自动下一题（第 1–29 题平滑推进；第 30 题停留在「查看结果」方便确认或直接点击）
    if (state.autoAdvance && state.currentIndex < DATA.questions.length - 1) {
      autoAdvanceTimer = setTimeout(() => {
        goNextQuestion();
      }, 280);
    }
  }

  function goPrevQuestion() {
    clearTimeout(autoAdvanceTimer);
    if (state.currentIndex > 0) {
      state.currentIndex -= 1;
      saveState();
      renderQuestion(true);
    }
  }

  function goNextQuestion() {
    clearTimeout(autoAdvanceTimer);
    const total = DATA.questions.length;
    const currentQ = DATA.questions[state.currentIndex];

    if (!state.answers[currentQ.id]) {
      showToast("请先凭第一直觉选择一个最符合的选项");
      return;
    }

    if (state.currentIndex < total - 1) {
      state.currentIndex += 1;
      saveState();
      renderQuestion(true);
      return;
    }

    // 第 30 题点击「查看结果」：检查是否全部答完
    const missingIdx = DATA.questions.findIndex((q) => !state.answers[q.id]);
    if (missingIdx !== -1) {
      state.currentIndex = missingIdx;
      renderQuestion(true);
      showToast(`还有第 ${missingIdx + 1} 题未作答，已为你定位`);
      return;
    }

    triggerResultGeneration();
  }

  function triggerResultGeneration() {
    switchView("calculating");
    setTimeout(() => {
      renderResultReport();
      switchView("result");
    }, 850);
  }

  function syncAutoAdvanceUI() {
    els.btnToggleAuto.classList.toggle("active", state.autoAdvance);
    els.btnToggleAuto.setAttribute("aria-pressed", state.autoAdvance ? "true" : "false");
  }

  // ==================== 计分、排序与第 28-30 题交叉诊断算法 ====================
  function computeReport() {
    const counts = { A: 0, B: 0, C: 0 };
    const total = DATA.questions.length; // 30

    DATA.questions.forEach((q) => {
      const pick = state.answers[q.id];
      if (counts[pick] !== undefined) {
        counts[pick] += 1;
      }
    });

    // PDF 原文公式：占比 (%) = (次数 / 30) * 100%
    const pcts = {
      A: Number(((counts.A / total) * 100).toFixed(1)),
      B: Number(((counts.B / total) * 100).toFixed(1)),
      C: Number(((counts.C / total) * 100).toFixed(1))
    };

    const ans28 = state.answers[28] || "A";
    const ans29 = state.answers[29] || "A";
    const ans30 = state.answers[30] || "A";

    // 按得分从高到低排序；若并列第一，优先结合 PDF 核心确认题 Q30 与天然题 Q28 定主次
    const keys = ["A", "B", "C"].sort((k1, k2) => {
      if (counts[k2] !== counts[k1]) return counts[k2] - counts[k1];
      if (k1 === ans30) return -1;
      if (k2 === ans30) return 1;
      if (k1 === ans28) return -1;
      if (k2 === ans28) return 1;
      return 0;
    });

    const dominantKey = keys[0];
    const secondaryKey = keys[1];
    const weakestKey = keys[2];

    const isTripleTie = counts.A === counts.B && counts.B === counts.C;
    const isDualTie = !isTripleTie && counts[dominantKey] === counts[secondaryKey];

    // 能量分布结构观察文案（对应 PDF 第 5 页「观察各占比」）
    let spreadObservation = "";
    if (isTripleTie) {
      spreadObservation = "你的三种能量恰好呈 1:1:1 均衡分布（各 33.3%）——三位神女在你内在平分秋色，代表你具备极高情境弹性；结合第 28、30 题核心直觉，为你呈现当前最贴近本真的主视角。";
    } else if (isDualTie) {
      spreadObservation = `你的「${DATA.archetypes[dominantKey].name}」与「${DATA.archetypes[secondaryKey].name}」并列突出（各占 ${pcts[dominantKey]}%），属于难得的双生主导结构——两种核心燃料在你身上交替掌舵、互为支撑。`;
    } else if (pcts[dominantKey] >= 50) {
      spreadObservation = `你的「${DATA.archetypes[dominantKey].name}」非常鲜明突出（超过 50%），是你最稳定、最无需费力即可调用的天赋燃料；其余两种能量则作为你的弹性补充。`;
    } else if (pcts[dominantKey] >= 40) {
      spreadObservation = `正如经典图谱分布，你的「${DATA.archetypes[dominantKey].name}」相对突出（${pcts[dominantKey]}%），「${DATA.archetypes[secondaryKey].name}」（${pcts[secondaryKey]}%）作为有力副翼，形成层次清晰的内在驱动结构。`;
    } else {
      spreadObservation = `你的主导能量为「${DATA.archetypes[dominantKey].name}」（${pcts[dominantKey]}%），同时另外两种能量也保持着相当活跃的占比，说明你在不同生活情境下具备良好的流动与切换能力。`;
    }

    // 六维度分数核算（60~100 区间平滑映射，既有区分度又契合参考照片视觉语言）
    const dimensionScores = DATA.dimensions.map((dim) => {
      let sum = 0;
      dim.questions.forEach((qid) => {
        const pick = state.answers[qid] || dominantKey;
        sum += dim.weights[pick] || 75;
      });
      let score = Math.round(sum / dim.questions.length);
      // 自我觉察与流动度结合第 28/30 题同频度微调
      if (dim.id === "abundance") {
        const bonus = ans28 === ans30 ? 8 : 2;
        score = Math.min(100, score + bonus);
      }
      return {
        ...dim,
        score
      };
    });

    // PDF 第 5 页：第 28 题 & 第 30 题深度核验
    const coreVerify = buildCoreVerification(dominantKey, ans28, ans30);

    // PDF 第 5 页：第 29 题反向验证 + 薄弱能量练习建议
    const reverseVerify = DATA.reverseCheckMap[ans29];
    const weakestPracticeMap = {
      A: "你的「母亲能量」目前占比相对最低。在高速前行或随心探索之余，可以练习温和地照料自己的饮食起居、耐心倾听身边人的脆弱，为生命建立温润安稳的日常容器。",
      B: "你的「女神能量」目前占比相对最低。正如测试建议所提示：可以在安全的环境中练习温和而坚定地说“不”，尝试设立清晰的小目标与个人边界，把自己的需求放到优先席位。",
      C: "你的「情人能量」目前占比相对最低。正如测试建议所提示：不妨允许自己暂时放下责任与计划表，去享受一次纯粹无目的的感官愉悦、艺术审美或浪漫联结，唤醒身体里的轻盈生命力。"
    };

    return {
      counts,
      pcts,
      keys,
      dominantKey,
      secondaryKey,
      weakestKey,
      isTripleTie,
      isDualTie,
      spreadObservation,
      dimensionScores,
      ans28,
      ans29,
      ans30,
      coreVerify,
      reverseVerify,
      weakestPractice: weakestPracticeMap[weakestKey]
    };
  }

  function buildCoreVerification(dominantKey, ans28, ans30) {
    const domName = DATA.archetypes[dominantKey].shortLabel;
    const q28Name = DATA.archetypes[ans28].shortLabel;
    const q30Name = DATA.archetypes[ans30].shortLabel;

    if (ans28 === ans30 && ans30 === dominantKey) {
      return {
        badge: "三重一致 · 内外高度合一",
        text: `你的第 28 题（生命历程最天然的流露）与第 30 题（第三视角最放松真实的“这就是你”）均指向<strong>${q30Name}</strong>，且与 30 题整体统计完全吻合。你的内在灵魂底色与日常行为高度同频，结果非常明确。`
      };
    }

    if (ans28 === ans30 && ans30 !== dominantKey) {
      return {
        badge: "核心觉察 · 天然与日常偏移",
        text: `第 28 题与第 30 题同时指向<strong>${q30Name}</strong>，而 30 道日常情境统计最高却是<strong>${domName}</strong>。正如测试原文特别提示：这值得深入觉察——你的天然核心本真是${DATA.archetypes[ans30].name}，但当下的工作职责、关系处境或外在期待让你高频调用了${DATA.archetypes[dominantKey].name}。不妨温柔自问：是不自觉压抑了天然能量，还是现阶段的主动适应？`
      };
    }

    if (ans28 !== ans30 && ans30 === dominantKey) {
      return {
        badge: "流动成长 · 迈向当下真我",
        text: `过往生命历程中你最天然流露的是<strong>${q28Name}</strong>（第 28 题），而当下最放松真实的第三视角确认（第 30 题）已与整体统计主导<strong>${domName}</strong>一致。这印证了“能量随人生阶段流动”——你正舒展地活在当下最契合自己的状态里。`
      };
    }

    if (ans28 !== ans30 && ans28 === dominantKey) {
      return {
        badge: "惯性稳固 · 灵魂渴望新出口",
        text: `你的整体统计与过往天然流露（第 28 题）一致，稳固在<strong>${domName}</strong>；但第 30 题中，你想象最放松自在的“这就是你”却散发着<strong>${q30Name}</strong>。这意味着${DATA.archetypes[ans30].name}是你内心深处渴望舒展的呼吸口，值得在生活中多给它留出安全的绽放空间。`
      };
    }

    return {
      badge: "三元交织 · 能量重构期",
      text: `你的过往天然倾向（第 28 题：<strong>${q28Name}</strong>）、日常统计主导（<strong>${domName}</strong>）与理想放松状态（第 30 题：<strong>${q30Name}</strong>）分别呈现三种不同面向。你正处于生命角色丰富或内在能量转型的阶段，三种神圣能量都在你体内流动，观察何时最自在便是觉知的钥匙。`
    };
  }

  // ==================== 结果深度长卷渲染 ====================
  function renderResultReport() {
    const report = computeReport();
    const dom = DATA.archetypes[report.dominantKey];
    const sec = DATA.archetypes[report.secondaryKey];
    const weak = DATA.archetypes[report.weakestKey];
    const synergyKey = `${report.dominantKey}${report.secondaryKey}`;
    const synergy = DATA.synergies[synergyKey];

    const dualBadgeHTML = report.isTripleTie
      ? `<div class="pill-row" style="margin-bottom:10px;"><span class="tag-pill">三元均衡图谱 · 各 33.3%</span></div>`
      : report.isDualTie
      ? `<div class="pill-row" style="margin-bottom:10px;"><span class="tag-pill">双主导并蒂：${dom.name} × ${sec.name}</span></div>`
      : "";

    els.resultContainer.innerHTML = `
      <!-- 模块 1：主导原型圣殿主卡（融合拱门、花魂摘要框与恋爱底色） -->
      <section class="result-hero-card" style="background: linear-gradient(180deg, ${dom.gradientTop} 0%, #FAF8F3 38%);">
        <p class="eyebrow">YOUR DOMINANT ARCHETYPE</p>

        <div class="result-arch-wrap">
          <div class="sacred-arch" style="background: ${dom.archColor};">
            ${getArchetypeArchSVG(report.dominantKey)}
          </div>
        </div>

        <p class="result-role-caption">你的主导女性能量原型${state.isDemoResult ? "（示例预览）" : ""}</p>
        <h2 class="result-archetype-title" style="color: ${dom.accentColor};">${escapeHTML(dom.fullTitle)}</h2>
        <p class="result-en-meta">${escapeHTML(dom.englishName)} · ${escapeHTML(dom.goddessEn)} / ${report.pcts[report.dominantKey]}%</p>
        ${dualBadgeHTML}
        <p class="result-dot-keywords">${escapeHTML(dom.dotKeywords)}</p>
        <p class="result-tagline">${escapeHTML(dom.tagline)}</p>

        <div class="pill-row">
          ${dom.pillTags.map((t) => `<span class="tag-pill">${escapeHTML(t)}</span>`).join("")}
        </div>

        <div class="inner-summary-box">
          <p class="eyebrow-left">ARCHETYPE SOUL SUMMARY</p>
          <p class="summary-prose">${escapeHTML(dom.summary)}</p>
          <p class="pdf-keywords-note">
            <strong>原型特质光谱（测试原文）：</strong>${escapeHTML(dom.pdfKeywords)}<br/>
            <strong>女神形象：</strong>${escapeHTML(dom.goddess)}（${escapeHTML(dom.goddessEn)}）
          </p>
        </div>

        <div class="sub-divider-header">
          <span class="sub-divider-title" style="color: ${dom.accentColor};">你的能量底色</span>
          <span class="sub-divider-line"></span>
        </div>
        <p class="narrative-prose">${escapeHTML(dom.baseNarrative)}</p>
        <p class="supplementary-prose">${escapeHTML(dom.supplementaryNote)}</p>
      </section>

      <!-- 模块 2：三维能量占比圆盘与计算明细（严格还原 PDF 百分比公式） -->
      <section class="editorial-panel">
        <p class="eyebrow">ENERGY PROPORTION</p>
        <h3 class="section-heading-center">三维女性能量占比图谱</h3>

        <div class="spectrum-wheel-wrap">
          ${renderThreeSectorPieSVG(report.counts)}
        </div>

        <div class="energy-breakdown-list">
          ${["A", "B", "C"]
            .map((k) => {
              const arch = DATA.archetypes[k];
              const isDom = k === report.dominantKey;
              const barColor = k === "A" ? "#7C5A46" : k === "B" ? "#464354" : "#844854";
              return `
                <div class="energy-row ${isDom ? "is-dominant" : ""}">
                  <div class="energy-row-top">
                    <span class="energy-row-name">
                      <span class="energy-swatch" style="background:${barColor};"></span>
                      ${escapeHTML(arch.name)} · ${escapeHTML(arch.goddess.split(" ")[0])}
                      ${isDom ? `<span class="dominant-mini-badge">主导能量</span>` : ""}
                    </span>
                    <span class="energy-row-stat">
                      <span class="energy-row-count">${k} × ${report.counts[k]} 次</span>${report.pcts[k]}%
                    </span>
                  </div>
                  <div class="slim-bar-track">
                    <div class="slim-bar-fill" style="width:${report.pcts[k]}%; background:${barColor};"></div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>

        <p class="distribution-caption">${escapeHTML(report.spreadObservation)}</p>
      </section>

      <!-- 模块 3：六维度内在能量画像（还原 Floral Soul 六维度条形图） -->
      <section class="editorial-panel">
        <h3 class="section-heading-left">六维度内在能量画像</h3>
        <div class="dimension-list">
          ${report.dimensionScores
            .map(
              (d) => `
              <div class="dim-item">
                <div class="dim-item-top">
                  <span class="dim-name">${escapeHTML(d.name)}</span>
                  <span class="dim-score">${d.score}</span>
                </div>
                <div class="slim-bar-track">
                  <div class="slim-bar-fill" style="width:${d.score}%; background:#5D5953;"></div>
                </div>
                <p class="dim-desc">${escapeHTML(d.desc)}</p>
              </div>
            `
            )
            .join("")}
        </div>
        <div class="section-rule"></div>
        <div class="quote-callout-box">
          ${escapeHTML(dom.quote)}
        </div>
      </section>

      <!-- 模块 4：第 28 / 29 / 30 题核心直觉与反向验证（PDF 第 5 页专属核心诊断） -->
      <section class="editorial-panel">
        <h3 class="section-heading-left">核心直觉与反向验证</h3>
        <div class="module-stack">
          <article class="module-card">
            <div class="module-card-head">
              <h4 class="module-card-title">天然核心核验（第 28 & 30 题）</h4>
              <span class="verify-badge">${escapeHTML(report.coreVerify.badge)}</span>
            </div>
            <div class="verify-pills">
              <span class="verify-chip">第 28 题天然流露：${escapeHTML(DATA.archetypes[report.ans28].name)}</span>
              <span class="verify-chip">第 30 题放松真我：${escapeHTML(DATA.archetypes[report.ans30].name)}</span>
              <span class="verify-chip">30 题统计最高：${escapeHTML(dom.name)}</span>
            </div>
            <p class="module-card-body">${report.coreVerify.text}</p>
          </article>

          <article class="module-card">
            <div class="module-card-head">
              <h4 class="module-card-title">反向验证与整合方向（第 29 题）</h4>
              <span class="verify-badge">选项 ${report.ans29}</span>
            </div>
            <div class="verify-pills">
              <span class="verify-chip">相对陌生或需整合：${escapeHTML(report.reverseVerify.unfamiliarEnergy)}</span>
            </div>
            <p class="module-card-body" style="margin-bottom:10px;">${escapeHTML(report.reverseVerify.insight)}</p>
            <p class="module-card-body"><strong>${escapeHTML(report.reverseVerify.practice)}</strong></p>
          </article>

          <article class="module-card">
            <div class="module-card-head">
              <h4 class="module-card-title">薄弱能量滋养提示</h4>
              <span class="verify-badge">${escapeHTML(weak.name)} · ${report.pcts[report.weakestKey]}%</span>
            </div>
            <p class="module-card-body">${escapeHTML(report.weakestPractice)}</p>
          </article>
        </div>
      </section>

      <!-- 模块 5：分模块深度解读（还原参考图「分模块解读」卡片组） -->
      <section class="editorial-panel">
        <h3 class="section-heading-left">分模块解读</h3>
        <div class="module-stack">
          ${dom.modules
            .map(
              (m) => `
              <article class="module-card">
                <div class="module-card-head">
                  <h4 class="module-card-title">${escapeHTML(m.title)}</h4>
                </div>
                <p class="module-card-body">${escapeHTML(m.content)}</p>
              </article>
            `
            )
            .join("")}
        </div>
      </section>

      <!-- 模块 6：专属能量配色 + 给你的一点提醒 + 充电方式 + 气场穿搭（还原「你像什么颜色」杂志排版） -->
      <section class="magazine-section">
        <p class="eyebrow">YOUR SIGNATURE PALETTE</p>
        <p class="mag-small-cn">专属能量配色</p>
        <h3 class="mag-big-title">${escapeHTML(dom.palette.name)}</h3>
        <p class="mag-en-sub">${escapeHTML(dom.palette.enName)}</p>

        <div class="palette-quad-grid">
          <div class="palette-corners-row">
            <div class="palette-swatch-label">
              <div class="swatch-cn">${escapeHTML(dom.palette.colors[0].name)}</div>
              <div class="swatch-hex">${escapeHTML(dom.palette.colors[0].hex)}</div>
            </div>
            <div class="palette-swatch-label right">
              <div class="swatch-cn">${escapeHTML(dom.palette.colors[1].name)}</div>
              <div class="swatch-hex">${escapeHTML(dom.palette.colors[1].hex)}</div>
            </div>
          </div>

          <div class="quad-circle-wrap">
            ${renderFourQuadrantPaletteSVG(dom.palette.colors)}
          </div>

          <div class="palette-corners-row">
            <div class="palette-swatch-label">
              <div class="swatch-cn">${escapeHTML(dom.palette.colors[2].name)}</div>
              <div class="swatch-hex">${escapeHTML(dom.palette.colors[2].hex)}</div>
            </div>
            <div class="palette-swatch-label right">
              <div class="swatch-cn">${escapeHTML(dom.palette.colors[3].name)}</div>
              <div class="swatch-hex">${escapeHTML(dom.palette.colors[3].hex)}</div>
            </div>
          </div>
        </div>

        <p class="mag-caption">${escapeHTML(dom.palette.desc)}</p>

        <div class="mag-divider"></div>

        <p class="eyebrow">A LITTLE REMINDER</p>
        <h3 class="mag-section-title">给你的一点提醒</h3>
        <p class="mag-prose">${escapeHTML(dom.reminder)}</p>

        <div class="mag-divider"></div>

        <p class="eyebrow">TIME TO RECHARGE</p>
        <h3 class="mag-section-title">让自己充电的方式</h3>
        <p class="mag-prose">${escapeHTML(dom.recharge)}</p>

        <div class="mag-divider"></div>

        <p class="eyebrow">YOUR STYLE IN ENERGY</p>
        <h3 class="mag-section-title">能量气场与穿搭建议</h3>
        <p class="mag-sub-highlight">${escapeHTML(dom.styleAdvice.subtitle)}</p>
        <p class="mag-prose">${escapeHTML(dom.styleAdvice.text)}</p>
      </section>

      <!-- 模块 7：协同组合 & 理解能量图谱 & 给神女们的建议（还原 01–05 虚线专栏 + PDF 第 6 页全文） -->
      <section class="editorial-panel">
        <p class="eyebrow">INTEGRATION & WISDOM</p>
        <h3 class="section-heading-center">能量协同与神女建议</h3>

        <div class="synergy-card">
          <h4 class="synergy-title">${escapeHTML(synergy.title)}</h4>
          <p class="synergy-body">${escapeHTML(synergy.body)}</p>
        </div>

        <div class="synergy-card">
          <h4 class="synergy-title">三位神女的内在协作分工</h4>
          <p class="synergy-body">最理想的状态是有意识地灵活调用三种能量：让<strong>雅典娜（女神能量）</strong>帮你设定边界保护自己，让<strong>德墨忒尔（母亲能量）</strong>让你温柔关爱他人与自己，让<strong>维纳斯（情人能量）</strong>带你享受生命、滋养亲密关系。</p>
        </div>

        <div class="sub-divider-header" style="margin-top:26px;">
          <span class="sub-divider-title">理解你的能量图谱</span>
          <span class="sub-divider-line"></span>
        </div>
        <div class="numbered-list">
          ${DATA.spectrumPrinciples
            .map(
              (item) => `
              <article class="numbered-item">
                <div class="numbered-head">
                  <span class="num-index">${item.num}</span>
                  <h4 class="numbered-title">${escapeHTML(item.title)}</h4>
                </div>
                <p class="numbered-body">${escapeHTML(item.text)}</p>
              </article>
            `
            )
            .join("")}
        </div>

        <div class="sub-divider-header" style="margin-top:26px;">
          <span class="sub-divider-title">给神女们的 5 条建议</span>
          <span class="sub-divider-line"></span>
        </div>
        <div class="numbered-list">
          ${DATA.goddessAdvices
            .map(
              (item) => `
              <article class="numbered-item">
                <div class="numbered-head">
                  <span class="num-index">${item.num}</span>
                  <h4 class="numbered-title">${escapeHTML(item.title)}</h4>
                </div>
                <p class="numbered-body">${escapeHTML(item.text)}</p>
              </article>
            `
            )
            .join("")}
        </div>
      </section>

      <!-- 结语祝福框（还原 c0c79760 底部圆角寄语） -->
      <div class="closing-blessing-pill">
        ${escapeHTML(DATA.closingBlessing)}
      </div>

      <!-- 底部操作与说明（还原 72579d24 底部排版） -->
      <footer class="result-footer-actions">
        <div class="result-cta-row">
          <button id="btn-save-poster" class="btn-primary" type="button">生成纪念卡片</button>
          <button id="btn-retest" class="btn-secondary" type="button">重新探索</button>
        </div>

        <div class="result-text-links">
          <button id="btn-result-encyclopedia" class="text-link-btn" type="button">查看全部原型</button>
          <button id="btn-result-review" class="text-link-btn" type="button">回顾 30 题作答</button>
        </div>

        <p class="footer-disclaimer">
          能量类型并非角色扮演，只是理解内在驱动力的一面镜子，并不定义完整的你。<br/>
          结果来自本次 30 题直觉作答快照；三种神圣能量始终共同栖居于你之内。
        </p>
      </footer>
    `;

    // 绑定结果页内动态按钮
    document.getElementById("btn-save-poster").addEventListener("click", () => {
      openPosterModal(report);
    });
    document.getElementById("btn-retest").addEventListener("click", () => {
      startNewQuiz();
    });
    document.getElementById("btn-result-encyclopedia").addEventListener("click", () => {
      openModal("modal-encyclopedia");
    });
    document.getElementById("btn-result-review").addEventListener("click", () => {
      renderAnswerSheetModal();
      openModal("modal-sheet");
    });
  }

  // ==================== 定制矢量艺术组件 ====================
  function getArchetypeArchSVG(key) {
    if (key === "A") {
      // 德墨忒尔：大地麦穗、新月摇篮与暖阳
      return `
        <svg width="96" height="122" viewBox="0 0 96 122" fill="none" aria-hidden="true">
          <circle cx="48" cy="34" r="13" stroke="#F3EDE2" stroke-width="1.3"/>
          <circle cx="48" cy="34" r="4" fill="#F3EDE2" opacity="0.75"/>
          <path d="M31 46C35 55 41 59 48 59C55 59 61 55 65 46" stroke="#E5D5C3" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M48 59V106" stroke="#F3EDE2" stroke-width="1.3" stroke-linecap="round"/>
          <path d="M48 72C39 68 34 73 37 79C41 80 46 76 48 72Z" stroke="#F3EDE2" stroke-width="1.2" fill="rgba(243,237,226,0.16)"/>
          <path d="M48 72C57 68 62 73 59 79C55 80 50 76 48 72Z" stroke="#F3EDE2" stroke-width="1.2" fill="rgba(243,237,226,0.16)"/>
          <path d="M48 86C39 82 34 87 37 93C41 94 46 90 48 86Z" stroke="#F3EDE2" stroke-width="1.2" fill="rgba(243,237,226,0.16)"/>
          <path d="M48 86C57 82 62 87 59 93C55 94 50 90 48 86Z" stroke="#F3EDE2" stroke-width="1.2" fill="rgba(243,237,226,0.16)"/>
        </svg>
      `;
    }
    if (key === "B") {
      // 雅典娜：智慧星芒、圣殿几何中轴与橄榄冠
      return `
        <svg width="96" height="122" viewBox="0 0 96 122" fill="none" aria-hidden="true">
          <path d="M48 18L51.2 29.8L63 33L51.2 36.2L48 48L44.8 36.2L33 33L44.8 29.8L48 18Z" stroke="#F0EEE9" stroke-width="1.25" fill="rgba(240,238,233,0.14)"/>
          <line x1="48" y1="52" x2="48" y2="104" stroke="#F0EEE9" stroke-width="1.3"/>
          <line x1="34" y1="104" x2="62" y2="104" stroke="#F0EEE9" stroke-width="1.3"/>
          <path d="M33 88C27 76 29 61 38 52" stroke="#D5D2DC" stroke-width="1.2" stroke-linecap="round"/>
          <path d="M63 88C69 76 67 61 58 52" stroke="#D5D2DC" stroke-width="1.2" stroke-linecap="round"/>
          <circle cx="48" cy="74" r="9" stroke="#F0EEE9" stroke-width="1.2"/>
        </svg>
      `;
    }
    // 维纳斯：绽放花瓣、潮汐曲线与晨星
    return `
      <svg width="96" height="122" viewBox="0 0 96 122" fill="none" aria-hidden="true">
        <path d="M48 20L49.8 25.2L55 27L49.8 28.8L48 34L46.2 28.8L41 27L46.2 25.2L48 20Z" fill="#F4EFEA" opacity="0.85"/>
        <path d="M48 42C55 34 65 39 62 49C59 56 51 59 48 62C45 59 37 56 34 49C31 39 41 34 48 42Z" stroke="#F4EFEA" stroke-width="1.3" fill="rgba(244,239,234,0.16)"/>
        <path d="M26 82C34 76 42 76 48 82C54 88 62 88 70 82" stroke="#F4EFEA" stroke-width="1.25" stroke-linecap="round"/>
        <path d="M30 94C37 89 43 89 48 94C53 99 59 99 66 94" stroke="#EAD4D7" stroke-width="1.15" stroke-linecap="round"/>
      </svg>
    `;
  }

  // 三扇区分割比例圆盘（致敬 1044f4b8 白色十字间隙分割美学）
  function renderThreeSectorPieSVG(counts) {
    const total = Math.max(1, counts.A + counts.B + counts.C);
    const items = [
      { key: "A", count: counts.A, color: "#7C5A46" },
      { key: "B", count: counts.B, color: "#363842" },
      { key: "C", count: counts.C, color: "#8B4E5A" }
    ].filter((it) => it.count > 0);

    const cx = 92;
    const cy = 92;
    const r = 82;

    if (items.length === 1) {
      return `
        <svg width="184" height="184" viewBox="0 0 184 184" aria-label="三维能量占比圆盘">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="${items[0].color}" />
        </svg>
      `;
    }

    let startAngle = -Math.PI / 2;
    const paths = items.map((item) => {
      const sliceAngle = (item.count / total) * Math.PI * 2;
      const endAngle = startAngle + sliceAngle;
      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = sliceAngle > Math.PI ? 1 : 0;
      const d = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
      startAngle = endAngle;
      return `<path d="${d}" fill="${item.color}" stroke="#FAF8F3" stroke-width="3.2" stroke-linejoin="round" />`;
    });

    return `
      <svg width="184" height="184" viewBox="0 0 184 184" aria-label="三维能量占比圆盘">
        ${paths.join("")}
      </svg>
    `;
  }

  // 四象限专属配色圆盘（1:1 致敬 1044f4b8 YOUR SIGNATURE PALETTE）
  function renderFourQuadrantPaletteSVG(colors) {
    return `
      <svg width="176" height="176" viewBox="0 0 176 176" aria-label="专属配色圆盘">
        <!-- 左上 -->
        <path d="M 86 86 L 8 86 A 78 78 0 0 1 86 8 Z" fill="${colors[0].hex}" />
        <!-- 右上 -->
        <path d="M 90 86 L 90 8 A 78 78 0 0 1 168 86 Z" fill="${colors[1].hex}" />
        <!-- 左下 -->
        <path d="M 86 90 L 86 168 A 78 78 0 0 1 8 90 Z" fill="${colors[2].hex}" />
        <!-- 右下 -->
        <path d="M 90 90 L 168 90 A 78 78 0 0 1 90 168 Z" fill="${colors[3].hex}" />
      </svg>
    `;
  }

  // ==================== 抽屉与弹窗逻辑 ====================
  function openModal(id) {
    if (id === "modal-more") {
      els.menuAnsweredBadge.textContent = `${getAnsweredCount()}/${DATA.questions.length}`;
    }
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  function renderEncyclopediaModal() {
    els.encyclopediaBody.innerHTML = ["A", "B", "C"]
      .map((k) => {
        const a = DATA.archetypes[k];
        return `
          <article class="ency-card">
            <h4 class="ency-title" style="color:${a.accentColor};">${escapeHTML(a.fullTitle)}</h4>
            <p class="ency-sub">对应选项 ${k} · ${escapeHTML(a.englishName)} / 女神形象：${escapeHTML(a.goddess)}</p>
            <div class="ency-kw"><strong>核心特质（PDF 原文）：</strong>${escapeHTML(a.pdfKeywords)}</div>
            <p class="ency-desc">${escapeHTML(a.summary)}</p>
          </article>
        `;
      })
      .join("");
  }

  function renderAnswerSheetModal() {
    els.answerGrid.innerHTML = DATA.questions
      .map((q, idx) => {
        const pick = state.answers[q.id];
        const isCurrent = state.view === "quiz" && state.currentIndex === idx;
        const isSpecial = q.id >= 28;
        return `
          <button
            type="button"
            class="grid-dot ${pick ? "answered" : ""} ${isCurrent ? "current" : ""} ${isSpecial ? "special" : ""}"
            data-jump-idx="${idx}"
          >
            <span>${pad2(q.id)}</span>
            <span class="grid-dot-pick">${pick || "—"}</span>
          </button>
        `;
      })
      .join("");

    els.answerReviewList.innerHTML = DATA.questions
      .map((q, idx) => {
        const pick = state.answers[q.id];
        const pickLabel = pick
          ? `已选 ${pick}（${DATA.archetypes[pick].name}）：${q.options[pick]}`
          : "尚未作答（点击题号可前往作答）";
        return `
          <button type="button" class="review-row" data-jump-idx="${idx}">
            <div class="review-q">${q.id}. ${escapeHTML(q.text)}</div>
            <div class="review-a">${escapeHTML(pickLabel)}</div>
          </button>
        `;
      })
      .join("");

    const jumpTriggers = els.modalSheet.querySelectorAll("[data-jump-idx]");
    jumpTriggers.forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-jump-idx"));
        state.currentIndex = idx;
        closeModal("modal-sheet");
        renderQuestion(false);
        switchView("quiz");
      });
    });
  }

  // 一键示例报告生成（供快速检视三种原型视觉效果，不覆盖本地正式缓存）
  function loadDemoArchetype(primaryKey) {
    state.isDemoResult = true;
    const secondaryKey = primaryKey === "A" ? "B" : primaryKey === "B" ? "C" : "A";
    const thirdKey = primaryKey === "A" ? "C" : primaryKey === "B" ? "A" : "B";
    const demoAnswers = {};

    DATA.questions.forEach((q, i) => {
      if (q.id === 28 || q.id === 30) {
        demoAnswers[q.id] = primaryKey;
      } else if (q.id === 29) {
        demoAnswers[q.id] = primaryKey;
      } else if (i % 6 < 3) {
        demoAnswers[q.id] = primaryKey; // ~16 题
      } else if (i % 6 < 5) {
        demoAnswers[q.id] = secondaryKey; // ~9 题
      } else {
        demoAnswers[q.id] = thirdKey; // ~5 题
      }
    });

    state.answers = demoAnswers;
    renderResultReport();
    switchView("result");
    showToast(`已加载「${DATA.archetypes[primaryKey].fullTitle}」示例报告`);
  }

  // ==================== 高清 Canvas 海报生成 ====================
  function openPosterModal(report) {
    drawPosterCanvas(report);
    openModal("modal-poster");
  }

  function drawPosterCanvas(report) {
    const canvas = els.posterCanvas;
    const ctx = canvas.getContext("2d");
    const W = canvas.width; // 750
    const H = canvas.height; // 1160
    const dom = DATA.archetypes[report.dominantKey];

    // 暖米画册纸张背景
    ctx.fillStyle = "#F6F4EE";
    ctx.fillRect(0, 0, W, H);

    // 外层圆角画框卡片
    drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 34, "#FAF8F3", "#DFD9CE");

    // 顶部柔和渐变晕染
    const grad = ctx.createLinearGradient(0, 36, 0, 380);
    grad.addColorStop(0, dom.gradientTop);
    grad.addColorStop(1, "rgba(250,248,243,0)");
    ctx.save();
    roundRectPath(ctx, 37, 37, W - 74, 350, 33);
    ctx.clip();
    ctx.fillStyle = grad;
    ctx.fillRect(37, 37, W - 74, 350);
    ctx.restore();

    // 眉标
    ctx.fillStyle = "#7D776F";
    ctx.font = "18px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("Y O U R   D O M I N A N T   A R C H E T Y P E", W / 2, 102);

    // 圣殿拱门图形
    const archW = 136;
    const archH = 166;
    const archX = (W - archW) / 2;
    const archY = 132;
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, archY + archW / 2, archW / 2, Math.PI, 0, false);
    ctx.lineTo(archX + archW, archY + archH - 8);
    ctx.quadraticCurveTo(archX + archW, archY + archH, archX + archW - 8, archY + archH);
    ctx.lineTo(archX + 8, archY + archH);
    ctx.quadraticCurveTo(archX, archY + archH, archX, archY + archH - 8);
    ctx.closePath();
    ctx.fillStyle = dom.archColor;
    ctx.fill();

    // 拱门内金色星芒点缀
    ctx.strokeStyle = "#F3EFE6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W / 2, archY + 76, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2, archY + 106);
    ctx.lineTo(W / 2, archY + 144);
    ctx.stroke();
    ctx.restore();

    // 主标题与副标题
    ctx.fillStyle = "#78726A";
    ctx.font = '21px "PingFang SC", sans-serif';
    ctx.fillText("你的主导女性能量原型", W / 2, 342);

    ctx.fillStyle = dom.accentColor;
    ctx.font = 'bold 46px "PingFang SC", sans-serif';
    ctx.fillText(dom.fullTitle, W / 2, 400);

    ctx.fillStyle = "#78726A";
    ctx.font = "21px Georgia, serif";
    ctx.fillText(`${dom.englishName} · ${dom.goddessEn}  /  ${report.pcts[report.dominantKey]}%`, W / 2, 438);

    ctx.fillStyle = "#2A2724";
    ctx.font = '23px "PingFang SC", sans-serif';
    ctx.fillText(dom.dotKeywords, W / 2, 482);

    // 三维能量占比条框
    drawRoundedRect(ctx, 78, 520, W - 156, 210, 24, "#EFECE4", "#DFD9CE");
    const rows = [
      { k: "A", label: "母亲能量 · 德墨忒尔", color: "#7C5A46" },
      { k: "B", label: "女神能量 · 雅典娜", color: "#363842" },
      { k: "C", label: "情人能量 · 维纳斯", color: "#844854" }
    ];

    rows.forEach((r, idx) => {
      const y = 566 + idx * 56;
      ctx.textAlign = "left";
      ctx.fillStyle = "#2B2825";
      ctx.font = '600 21px "PingFang SC", sans-serif';
      ctx.fillText(r.label, 108, y);

      ctx.textAlign = "right";
      ctx.font = "21px Georgia, serif";
      ctx.fillText(`${report.counts[r.k]}/30 · ${report.pcts[r.k]}%`, W - 108, y);

      // 进度槽
      drawRoundedRect(ctx, 108, y + 12, W - 216, 10, 5, "#DFDBD1", null);
      const fillW = Math.max(10, ((W - 216) * report.pcts[r.k]) / 100);
      drawRoundedRect(ctx, 108, y + 12, fillW, 10, 5, r.color, null);
    });

    // 核心解读摘要多行折行
    ctx.textAlign = "left";
    ctx.fillStyle = "#3A3632";
    ctx.font = '23px "PingFang SC", sans-serif';
    wrapCanvasText(ctx, dom.summary, 84, 784, W - 168, 38, 4);

    // 专属四色圆点色卡
    const swatchY = 968;
    ctx.textAlign = "left";
    ctx.fillStyle = "#7D776F";
    ctx.font = "16px Georgia, serif";
    ctx.fillText(`SIGNATURE PALETTE · ${dom.palette.name}`, 84, swatchY);

    dom.palette.colors.forEach((c, i) => {
      const sx = 84 + i * 148;
      ctx.beginPath();
      ctx.arc(sx + 14, swatchY + 34, 14, 0, Math.PI * 2);
      ctx.fillStyle = c.hex;
      ctx.fill();
      ctx.strokeStyle = "#D5CEC2";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#3A3632";
      ctx.font = '20px "PingFang SC", sans-serif';
      ctx.fillText(c.name, sx + 36, swatchY + 41);
    });

    // 底部分隔线与结语
    ctx.strokeStyle = "#E3DDD2";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(84, 1042);
    ctx.lineTo(W - 84, 1042);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#8C857C";
    ctx.font = '19px "PingFang SC", sans-serif';
    ctx.fillText("3 种女性能量原型测试 · 拥抱充满力量、复杂而美丽的自己", W / 2, 1086);
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke) {
    roundRectPath(ctx, x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    let line = "";
    let lineCount = 0;
    for (let i = 0; i < text.length; i++) {
      const testLine = line + text[i];
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && i > 0) {
        lineCount += 1;
        if (maxLines && lineCount >= maxLines) {
          ctx.fillText(line.slice(0, -1) + "…", x, y);
          return;
        }
        ctx.fillText(line, x, y);
        line = text[i];
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, x, y);
    }
  }

  // ==================== 事件绑定 ====================
  function bindEvents() {
    // 顶部返回与更多菜单
    els.btnNavBack.addEventListener("click", () => {
      if (state.view === "quiz") {
        switchView("cover");
      } else if (state.view === "result") {
        switchView("cover");
      }
    });

    els.btnNavMore.addEventListener("click", () => {
      openModal("modal-more");
    });

    // 封面按钮
    els.btnStartQuiz.addEventListener("click", startNewQuiz);
    els.btnResumeQuiz.addEventListener("click", resumeQuizOrResult);
    els.btnEncyCover.addEventListener("click", () => openModal("modal-encyclopedia"));
    els.btnQuickDemoCover.addEventListener("click", () => loadDemoArchetype("B"));

    // 答题页交互
    els.quizOptionsList.addEventListener("click", (e) => {
      const btn = e.target.closest(".option-card");
      if (!btn) return;
      selectOption(btn.getAttribute("data-opt"));
    });

    els.btnPrevQ.addEventListener("click", goPrevQuestion);
    els.btnNextQ.addEventListener("click", goNextQuestion);

    els.btnToggleAuto.addEventListener("click", () => {
      state.autoAdvance = !state.autoAdvance;
      syncAutoAdvanceUI();
      saveState();
      showToast(state.autoAdvance ? "已开启选完自动下一题" : "已切换为手动点击下一题");
    });

    els.btnOpenSheet.addEventListener("click", () => {
      renderAnswerSheetModal();
      openModal("modal-sheet");
    });

    // 键盘快捷键支持
    document.addEventListener("keydown", (e) => {
      if (state.view !== "quiz") return;
      if (!els.modalMore.classList.contains("hidden") || !els.modalSheet.classList.contains("hidden")) return;
      const key = e.key.toUpperCase();
      if (key === "A" || key === "1") selectOption("A");
      else if (key === "B" || key === "2") selectOption("B");
      else if (key === "C" || key === "3") selectOption("C");
      else if (e.key === "ArrowLeft") goPrevQuestion();
      else if (e.key === "ArrowRight") goNextQuestion();
    });

    // 更多菜单动作
    els.modalMore.addEventListener("click", (e) => {
      const actionBtn = e.target.closest("[data-action]");
      if (actionBtn) {
        const act = actionBtn.getAttribute("data-action");
        closeModal("modal-more");
        if (act === "open-sheet") {
          renderAnswerSheetModal();
          openModal("modal-sheet");
        } else if (act === "open-encyclopedia") {
          openModal("modal-encyclopedia");
        } else if (act === "restart-quiz") {
          localStorage.removeItem(STORAGE_KEY);
          startNewQuiz();
          showToast("已重置测试进度");
        }
        return;
      }

      const demoBtn = e.target.closest("[data-demo]");
      if (demoBtn) {
        const key = demoBtn.getAttribute("data-demo");
        closeModal("modal-more");
        loadDemoArchetype(key);
      }
    });

    // 通用关闭弹窗（点击遮罩或关闭按钮）
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeModal(btn.getAttribute("data-close-modal"));
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) {
          backdrop.classList.add("hidden");
        }
      });
    });

    // 海报下载
    els.btnDownloadPoster.addEventListener("click", () => {
      try {
        const link = document.createElement("a");
        link.download = "3种女性能量原型测试-专属图谱卡.png";
        link.href = els.posterCanvas.toDataURL("image/png");
        link.click();
        showToast("纪念卡片已开始下载");
      } catch (err) {
        showToast("长按或右键图片即可保存");
      }
    });
  }

  // ==================== 工具函数 ====================
  function showToast(msg) {
    clearTimeout(toastTimer);
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    toastTimer = setTimeout(() => {
      els.toast.classList.add("hidden");
    }, 2200);
  }

  function escapeHTML(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  init();
})();
