(function (global) {
  'use strict';

  const STORAGE_KEY = 'bass_lab_prefs_v1';
  const IDLE_PAUSE_MS = 60 * 1000;
  const { BassAudioEngine, TIME_SIGNATURES, TIMBRE_LABELS } = global.BassAudio;
  const { generateQuestion, renderFretboardSVG, getFretBounds } = global.FretboardEngine;
  const Checkin = global.CheckinEngine;

  const DEFAULT_PREFS = {
    bpm: 80,
    timeSignature: '4/4',
    timbre: 'clave',
    accentFirst: true,
    volume: 85,
    trainerEnabled: true,
    quizMode: 'note-to-fret',   // 'note-to-fret' | 'fret-to-note'
    triggerMode: 'manual',      // 'manual' | 'metronome'
    changeEvery: '1bar',        // '1beat' | '2beats' | '1bar' | '2bars' | '4bars'
    fullFret: false,            // switch 1: 0 - maxFrets
    highFret: false,            // switch 2: 12 - maxFrets
    maxFrets: 20,               // 20 | 21 | 22 | 24
    notePool: 'chromatic',      // 'chromatic' | 'natural'
    accidentalMode: 'mixed',    // 'mixed' | 'sharp' | 'flat' | 'both'
    stringFilter: 'any',        // 'any' | 'random' | 'E' | 'A' | 'D' | 'G'
    showOctave: true,
    autoPlayTone: false,
    autoRevealLastBeat: false,
    _v2Migrated: true
  };

  function loadPrefs() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      const merged = { ...DEFAULT_PREFS, ...parsed };
      // One-time v2 upgrade: switch on E1/E2/E3 octave display & crisp high-projection clave timbre
      if (!parsed._v2Migrated) {
        merged.showOctave = true;
        merged.timbre = 'clave';
        merged.volume = Math.max(Number(merged.volume) || 80, 85);
        merged._v2Migrated = true;
        savePrefs(merged);
      }
      return merged;
    } catch (_) {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(prefs) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  const prefs = loadPrefs();
  const audio = new BassAudioEngine();

  // Runtime state
  let currentQuestion = null;
  let manualFretVisible = false;
  let fretNoteAnswerRevealed = false;
  let tempAutoRevealVisible = false;
  let practiceCount = 0;
  let tapTimestamps = [];
  let wakeLockSentinel = null;
  let wakeLockDesired = false;

  // Practice Timer state (wall-clock accurate, clean start/pause/reset)
  let sessionElapsedMs = 0;
  let timerRunning = false;
  let timerStartedAt = 0;
  let timerIntervalId = null;
  let lastManualActivityAt = 0;
  let manualPaused = false;

  // Check-in & Streak state
  let checkinStore = Checkin.loadStore();
  let checkedInSessionSeconds = 0;
  let checkedInSessionNotes = 0;
  const initialToday = new Date();
  let calendarYear = initialToday.getFullYear();
  let calendarMonth = initialToday.getMonth();
  let selectedDateKey = Checkin.getLocalDateKey(initialToday);
  let checkinFeedbackTimer = null;

  // DOM References
  const dom = {
    headerStreakBtn: document.getElementById('headerStreakBtn'),
    headerStreakIcon: document.getElementById('headerStreakIcon'),
    headerStreakText: document.getElementById('headerStreakText'),
    wakeLockBtn: document.getElementById('wakeLockBtn'),
    tunerModalBtn: document.getElementById('tunerModalBtn'),
    tunerModal: document.getElementById('tunerModal'),
    closeTunerBtn: document.getElementById('closeTunerBtn'),
    tunerButtons: document.getElementById('tunerButtons'),
    tunerSustainSwitch: document.getElementById('tunerSustainSwitch'),

    // Metronome
    metroToggle: document.getElementById('metroToggle'),
    metroStatusBadge: document.getElementById('metroStatusBadge'),
    beatLeds: document.getElementById('beatLeds'),
    bpmValue: document.getElementById('bpmValue'),
    bpmSlider: document.getElementById('bpmSlider'),
    tapTempoBtn: document.getElementById('tapTempoBtn'),
    metroSummaryPreview: document.getElementById('metroSummaryPreview'),
    timeSigGroup: document.getElementById('timeSigGroup'),
    timbreGroup: document.getElementById('timbreGroup'),
    accentFirstBeat: document.getElementById('accentFirstBeat'),
    metroVolume: document.getElementById('metroVolume'),

    // Trainer
    trainerToggle: document.getElementById('trainerToggle'),
    trainerBody: document.getElementById('trainerBody'),
    quizModeGroup: document.getElementById('quizModeGroup'),
    noteStage: document.getElementById('noteStage'),
    activeRangeTag: document.getElementById('activeRangeTag'),
    targetStringTag: document.getElementById('targetStringTag'),
    practiceCountTag: document.getElementById('practiceCountTag'),
    noteMain: document.getElementById('noteMain'),
    noteAlt: document.getElementById('noteAlt'),
    answerRevealBox: document.getElementById('answerRevealBox'),
    answerRevealMain: document.getElementById('answerRevealMain'),
    answerRevealAlt: document.getElementById('answerRevealAlt'),
    stageHint: document.getElementById('stageHint'),
    syncProgressWrap: document.getElementById('syncProgressWrap'),
    syncProgressFill: document.getElementById('syncProgressFill'),
    syncCountdownText: document.getElementById('syncCountdownText'),

    playRefToneBtn: document.getElementById('playRefToneBtn'),
    revealFretBtn: document.getElementById('revealFretBtn'),
    nextNoteBtn: document.getElementById('nextNoteBtn'),

    fretboardPanel: document.getElementById('fretboardPanel'),
    fretboardCaption: document.getElementById('fretboardCaption'),
    fretboardMatches: document.getElementById('fretboardMatches'),
    fretboardSvgContainer: document.getElementById('fretboardSvgContainer'),

    triggerModeGroup: document.getElementById('triggerModeGroup'),
    syncIntervalGroup: document.getElementById('syncIntervalGroup'),
    changeEveryGroup: document.getElementById('changeEveryGroup'),

    rangeSummaryText: document.getElementById('rangeSummaryText'),
    fullFretSwitch: document.getElementById('fullFretSwitch'),
    highFretSwitch: document.getElementById('highFretSwitch'),
    maxFretGroup: document.getElementById('maxFretGroup'),

    advancedSummaryPreview: document.getElementById('advancedSummaryPreview'),
    notePoolGroup: document.getElementById('notePoolGroup'),
    accidentalGroup: document.getElementById('accidentalGroup'),
    stringFilterGroup: document.getElementById('stringFilterGroup'),
    showOctaveSwitch: document.getElementById('showOctaveSwitch'),
    autoPlayToneSwitch: document.getElementById('autoPlayToneSwitch'),
    autoRevealLastBeatSwitch: document.getElementById('autoRevealLastBeatSwitch'),

    // Stats & Timer
    sessionTimer: document.getElementById('sessionTimer'),
    timerStatusDot: document.getElementById('timerStatusDot'),
    timerStateText: document.getElementById('timerStateText'),
    timerToggleBtn: document.getElementById('timerToggleBtn'),
    totalNotesStat: document.getElementById('totalNotesStat'),
    resetStatsBtn: document.getElementById('resetStatsBtn'),

    // Check-in & Streak
    checkinSection: document.getElementById('checkinSection'),
    streakStatusBadge: document.getElementById('streakStatusBadge'),
    todayDateLabel: document.getElementById('todayDateLabel'),
    mascotBanner: document.getElementById('mascotBanner'),
    mascotAvatar: document.getElementById('mascotAvatar'),
    mascotTitle: document.getElementById('mascotTitle'),
    mascotSubtitle: document.getElementById('mascotSubtitle'),
    currentStreakVal: document.getElementById('currentStreakVal'),
    longestStreakVal: document.getElementById('longestStreakVal'),
    totalDaysVal: document.getElementById('totalDaysVal'),
    checkinMemoInput: document.getElementById('checkinMemoInput'),
    checkinSubmitBtn: document.getElementById('checkinSubmitBtn'),
    checkinBtnText: document.getElementById('checkinBtnText'),
    checkinFeedback: document.getElementById('checkinFeedback'),
    checkinHistorySummary: document.getElementById('checkinHistorySummary'),
    calPrevMonthBtn: document.getElementById('calPrevMonthBtn'),
    calNextMonthBtn: document.getElementById('calNextMonthBtn'),
    calMonthTitle: document.getElementById('calMonthTitle'),
    calendarGrid: document.getElementById('calendarGrid'),
    dayDetailDate: document.getElementById('dayDetailDate'),
    dayDetailStats: document.getElementById('dayDetailStats'),
    dayDetailBody: document.getElementById('dayDetailBody'),
    dayDetailActions: document.getElementById('dayDetailActions'),
    exportLogBtn: document.getElementById('exportLogBtn'),
    importLogBtn: document.getElementById('importLogBtn'),
    importLogFile: document.getElementById('importLogFile')
  };

  /* -------------------- Session Timer (Bug-fixed Wall-Clock Engine) -------------------- */
  function getSessionSeconds() {
    const runningMs = timerRunning ? Math.max(0, Date.now() - timerStartedAt) : 0;
    return Math.floor((sessionElapsedMs + runningMs) / 1000);
  }

  function startTimer() {
    if (timerRunning) return;
    timerRunning = true;
    manualPaused = false;
    timerStartedAt = Date.now();
    if (!timerIntervalId) {
      timerIntervalId = global.setInterval(tickSessionTimer, 250);
    }
    updateTimerStatusUI();
    renderSessionTimer();
  }

  function pauseTimer(isManual = false) {
    if (timerRunning) {
      sessionElapsedMs += Math.max(0, Date.now() - timerStartedAt);
      timerRunning = false;
      timerStartedAt = 0;
    }
    if (timerIntervalId !== null) {
      global.clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
    if (isManual) {
      manualPaused = true;
    }
    updateTimerStatusUI();
    renderSessionTimer();
  }

  function tickSessionTimer() {
    if (!timerRunning) return;

    // Auto-pause in manual mode after 60s of inactivity when metronome is OFF
    if (!audio.isRunning && lastManualActivityAt > 0 && (Date.now() - lastManualActivityAt >= IDLE_PAUSE_MS)) {
      pauseTimer(false);
      return;
    }

    renderSessionTimer();
    updateCheckinButtonPrompt();
  }

  function notifyManualPracticeActivity() {
    lastManualActivityAt = Date.now();
    if (!manualPaused) {
      startTimer();
    }
  }

  function updateTimerStatusUI() {
    dom.timerStatusDot.classList.toggle('running', timerRunning);
    dom.timerStateText.classList.toggle('running', timerRunning);
    dom.timerStateText.textContent = timerRunning ? '计时中' : '已暂停';
    dom.timerToggleBtn.classList.toggle('running', timerRunning);
    dom.timerToggleBtn.textContent = timerRunning ? '暂停' : (sessionElapsedMs > 0 ? '继续' : '开始');
  }

  function renderSessionTimer() {
    const totalSec = getSessionSeconds();
    const hrs = Math.floor(totalSec / 3600);
    const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    dom.sessionTimer.textContent = hrs > 0 ? `${hrs}:${mins}:${secs}` : `${mins}:${secs}`;
  }

  function resetSessionStats() {
    pauseTimer(false);
    sessionElapsedMs = 0;
    lastManualActivityAt = 0;
    manualPaused = false;
    checkedInSessionSeconds = 0;
    checkedInSessionNotes = 0;
    practiceCount = 0;
    renderSessionTimer();
    updateTimerStatusUI();
    dom.practiceCountTag.textContent = '第 0 题';
    dom.totalNotesStat.textContent = '0';
    updateCheckinButtonPrompt();
  }

  /* -------------------- Check-in & Streak UI -------------------- */
  function showCheckinFeedback(msg) {
    if (checkinFeedbackTimer) {
      global.clearTimeout(checkinFeedbackTimer);
    }
    dom.checkinFeedback.textContent = msg;
    dom.checkinFeedback.classList.remove('hidden');
    checkinFeedbackTimer = global.setTimeout(() => {
      dom.checkinFeedback.classList.add('hidden');
    }, 3600);
  }

  function updateCheckinButtonPrompt() {
    const stats = Checkin.computeStreakStats(checkinStore);
    const unloggedSec = Math.max(0, getSessionSeconds() - checkedInSessionSeconds);
    const unloggedNotes = Math.max(0, practiceCount - checkedInSessionNotes);

    if (stats.checkedToday) {
      dom.checkinSubmitBtn.classList.add('append-mode');
      dom.checkinSubmitBtn.classList.remove('ready-pulse');
      dom.checkinBtnText.textContent =
        unloggedSec >= 10 || unloggedNotes > 0
          ? `追加本次记录（+${Checkin.formatDurationShort(unloggedSec)}）`
          : '再次追加今日笔记';
    } else {
      dom.checkinSubmitBtn.classList.remove('append-mode');
      const ready = getSessionSeconds() >= 60 || practiceCount >= 5;
      dom.checkinSubmitBtn.classList.toggle('ready-pulse', ready);
      dom.checkinBtnText.textContent = stats.atRisk
        ? `立即打卡 · 保住 ${stats.currentStreak} 天连胜`
        : '今日打卡 · 点亮火焰';
    }
  }

  function renderCheckinUI(triggerCelebration = false) {
    const todayKey = Checkin.getLocalDateKey();
    const stats = Checkin.computeStreakStats(checkinStore, todayKey);
    const copy = Checkin.getMascotCopy(stats);

    dom.todayDateLabel.textContent = todayKey;

    // Header streak pill
    dom.headerStreakBtn.classList.toggle('checked', stats.checkedToday);
    dom.headerStreakBtn.classList.toggle('at-risk', stats.atRisk);
    dom.headerStreakIcon.textContent = stats.mood === 'legend' ? '👑' : stats.atRisk ? '⚠️' : '🔥';
    dom.headerStreakText.textContent = `${stats.currentStreak} 天`;

    // Status badge
    dom.streakStatusBadge.classList.remove('checked', 'at-risk');
    if (stats.checkedToday) {
      dom.streakStatusBadge.classList.add('checked');
      dom.streakStatusBadge.textContent = '今日已打卡';
    } else if (stats.atRisk) {
      dom.streakStatusBadge.classList.add('at-risk');
      dom.streakStatusBadge.textContent = '连胜待续！';
    } else {
      dom.streakStatusBadge.textContent = '今日未打卡';
    }

    // Mascot banner
    dom.mascotBanner.dataset.mood = stats.mood;
    dom.mascotAvatar.innerHTML = Checkin.getMascotSVG(stats.mood);
    dom.mascotTitle.textContent = copy.title;
    dom.mascotSubtitle.textContent = copy.subtitle;

    if (triggerCelebration) {
      dom.mascotAvatar.classList.remove('celebrate');
      void dom.mascotAvatar.offsetWidth;
      dom.mascotAvatar.classList.add('celebrate');
    }

    // Metrics
    dom.currentStreakVal.textContent = String(stats.currentStreak);
    dom.longestStreakVal.textContent = String(stats.longestStreak);
    dom.totalDaysVal.textContent = String(stats.totalDays);

    // Drawer summary
    const totalTimeLabel = stats.totalSeconds > 0 ? ` · 累计 ${Checkin.formatDurationShort(stats.totalSeconds)}` : '';
    dom.checkinHistorySummary.textContent = `共 ${stats.totalDays} 天${totalTimeLabel}`;

    updateCheckinButtonPrompt();
    renderCalendarGrid();
    renderSelectedDayDetail();
  }

  function renderCalendarGrid() {
    const todayKey = Checkin.getLocalDateKey();
    const cal = Checkin.buildMonthCalendar(calendarYear, calendarMonth, checkinStore, todayKey);
    dom.calMonthTitle.textContent = cal.label;
    dom.calendarGrid.innerHTML = '';

    for (const cell of cal.cells) {
      if (cell.empty) {
        const spacer = document.createElement('div');
        spacer.className = 'cal-cell-empty';
        dom.calendarGrid.appendChild(spacer);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day-btn';
      btn.dataset.dateKey = cell.dateKey;
      btn.setAttribute('aria-label', `${cell.dateKey}${cell.checked ? ' 已打卡' : ''}`);
      if (cell.isToday) btn.classList.add('is-today');
      if (cell.isFuture) btn.classList.add('is-future');
      if (cell.checked) btn.classList.add(`checked-${cell.intensity}`);
      if (cell.dateKey === selectedDateKey) btn.classList.add('selected');

      const numSpan = document.createElement('span');
      numSpan.textContent = String(cell.day);
      btn.appendChild(numSpan);

      if (cell.checked) {
        const dot = document.createElement('span');
        dot.className = 'cal-day-dot';
        btn.appendChild(dot);
      }

      dom.calendarGrid.appendChild(btn);
    }
  }

  function renderSelectedDayDetail() {
    const todayKey = Checkin.getLocalDateKey();
    const record = checkinStore.days[selectedDateKey] || null;
    const isToday = selectedDateKey === todayKey;
    const isFuture = selectedDateKey > todayKey;

    dom.dayDetailDate.textContent = isToday ? `${selectedDateKey}（今天）` : selectedDateKey;
    dom.dayDetailBody.innerHTML = '';
    dom.dayDetailActions.innerHTML = '';

    if (!record) {
      dom.dayDetailStats.textContent = isFuture ? '未来日期' : '未打卡';
      const emptyMsg = document.createElement('div');
      emptyMsg.textContent = isFuture
        ? '这一天还没到，继续保持节奏！'
        : '这一天还没有练琴记录。如果那天线下练了琴，可以点击下方补卡。';
      dom.dayDetailBody.appendChild(emptyMsg);

      if (!isFuture) {
        const backfillBtn = document.createElement('button');
        backfillBtn.type = 'button';
        backfillBtn.className = 'detail-action-btn primary';
        backfillBtn.textContent = isToday ? '直接打卡今天' : '补录这一天打卡';
        backfillBtn.addEventListener('click', () => {
          const minsInput = global.prompt(`为 ${selectedDateKey} 记录练习分钟数（可留空填 0）：`, '15');
          if (minsInput === null) return;
          const mins = Math.max(0, Math.min(600, Number(minsInput) || 0));
          const memoInput = global.prompt('顺便写一句练习内容（可选）：', '') || '';
          Checkin.recordCheckin(checkinStore, selectedDateKey, {
            seconds: Math.round(mins * 60),
            notes: 0,
            bpm: prefs.bpm,
            range: getFretBounds(prefs).label,
            memo: memoInput,
            time: isToday ? undefined : '补卡'
          });
          Checkin.saveStore(checkinStore);
          renderCheckinUI(isToday);
          showCheckinFeedback(`已记录 ${selectedDateKey} 的练琴日志！`);
        });
        dom.dayDetailActions.appendChild(backfillBtn);
      }
      return;
    }

    const parts = [];
    if (record.seconds > 0) parts.push(`时长 ${Checkin.formatDurationShort(record.seconds)}`);
    if (record.notes > 0) parts.push(`${record.notes} 题`);
    dom.dayDetailStats.textContent = parts.length > 0 ? parts.join(' · ') : '已打卡 ✓';

    if (record.memo) {
      const memoBox = document.createElement('div');
      memoBox.className = 'day-memo-text';
      memoBox.textContent = `📝 ${record.memo}`;
      dom.dayDetailBody.appendChild(memoBox);
    }

    if (record.sessions && record.sessions.length > 0) {
      const list = document.createElement('div');
      list.className = 'day-sessions-list';
      record.sessions.slice(-5).forEach((s) => {
        const row = document.createElement('div');
        row.className = 'day-session-item';
        const left = document.createElement('span');
        left.textContent = `${s.time || '--:--'} · ${s.range || '练习'}${s.bpm ? ` @${s.bpm}BPM` : ''}`;
        const right = document.createElement('span');
        const detailParts = [];
        if (s.seconds > 0) detailParts.push(Checkin.formatDurationShort(s.seconds));
        if (s.notes > 0) detailParts.push(`${s.notes}题`);
        right.textContent = detailParts.join(' / ') || '打卡';
        row.appendChild(left);
        row.appendChild(right);
        list.appendChild(row);
      });
      dom.dayDetailBody.appendChild(list);
    }

    const editMemoBtn = document.createElement('button');
    editMemoBtn.type = 'button';
    editMemoBtn.className = 'detail-action-btn';
    editMemoBtn.textContent = record.memo ? '编辑笔记' : '添加笔记';
    editMemoBtn.addEventListener('click', () => {
      const nextMemo = global.prompt(`编辑 ${selectedDateKey} 的练琴笔记：`, record.memo || '');
      if (nextMemo === null) return;
      Checkin.updateDayMemo(checkinStore, selectedDateKey, nextMemo);
      Checkin.saveStore(checkinStore);
      renderSelectedDayDetail();
    });
    dom.dayDetailActions.appendChild(editMemoBtn);

    const addMinBtn = document.createElement('button');
    addMinBtn.type = 'button';
    addMinBtn.className = 'detail-action-btn primary';
    addMinBtn.textContent = '+ 追加时长';
    addMinBtn.addEventListener('click', () => {
      const addMins = global.prompt(`为 ${selectedDateKey} 追加练习分钟数：`, '10');
      if (addMins === null) return;
      const mins = Math.max(0, Math.min(600, Number(addMins) || 0));
      if (mins <= 0) return;
      Checkin.recordCheckin(checkinStore, selectedDateKey, {
        seconds: Math.round(mins * 60),
        notes: 0,
        bpm: prefs.bpm,
        range: getFretBounds(prefs).label,
        memo: ''
      });
      Checkin.saveStore(checkinStore);
      renderCheckinUI(false);
    });
    dom.dayDetailActions.appendChild(addMinBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'detail-action-btn danger';
    delBtn.textContent = '删除当天';
    delBtn.addEventListener('click', () => {
      if (!global.confirm(`确定删除 ${selectedDateKey} 的打卡记录吗？`)) return;
      Checkin.deleteDayLog(checkinStore, selectedDateKey);
      Checkin.saveStore(checkinStore);
      renderCheckinUI(false);
    });
    dom.dayDetailActions.appendChild(delBtn);
  }

  function handleCheckinSubmit() {
    audio.unlock();
    const todayKey = Checkin.getLocalDateKey();
    const wasCheckedToday = Boolean(checkinStore.days[todayKey]);

    const currentSec = getSessionSeconds();
    const deltaSec = Math.max(0, currentSec - checkedInSessionSeconds);
    const deltaNotes = Math.max(0, practiceCount - checkedInSessionNotes);
    const memo = dom.checkinMemoInput.value.trim();

    Checkin.recordCheckin(checkinStore, todayKey, {
      seconds: deltaSec,
      notes: deltaNotes,
      bpm: prefs.bpm,
      range: getFretBounds(prefs).label,
      memo
    });
    Checkin.saveStore(checkinStore);

    checkedInSessionSeconds = currentSec;
    checkedInSessionNotes = practiceCount;
    dom.checkinMemoInput.value = '';

    // Jump calendar view to today
    const now = new Date();
    calendarYear = now.getFullYear();
    calendarMonth = now.getMonth();
    selectedDateKey = todayKey;

    renderCheckinUI(true);

    const stats = Checkin.computeStreakStats(checkinStore, todayKey);
    if (!wasCheckedToday) {
      audio.playCheckinFanfare();
      showCheckinFeedback(`🎉 打卡成功！当前连胜 ${stats.currentStreak} 天 🔥`);
    } else {
      const addedStr = deltaSec > 0 ? `已追加 ${Checkin.formatDurationShort(deltaSec)}` : '已更新今日日志';
      showCheckinFeedback(`✅ ${addedStr}（连胜 ${stats.currentStreak} 天）`);
    }
  }

  /* -------------------- Screen Wake Lock -------------------- */
  async function toggleWakeLock() {
    if (!('wakeLock' in navigator)) {
      dom.wakeLockBtn.title = '当前浏览器不支持屏幕常亮接口';
      return;
    }
    if (wakeLockDesired) {
      wakeLockDesired = false;
      if (wakeLockSentinel) {
        try { await wakeLockSentinel.release(); } catch (_) {}
        wakeLockSentinel = null;
      }
      updateWakeLockUI(false);
    } else {
      wakeLockDesired = true;
      await acquireWakeLock();
    }
  }

  async function acquireWakeLock() {
    if (!('wakeLock' in navigator) || !wakeLockDesired) return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        if (!wakeLockDesired) updateWakeLockUI(false);
      });
      updateWakeLockUI(true);
    } catch (_) {
      wakeLockDesired = false;
      updateWakeLockUI(false);
    }
  }

  function updateWakeLockUI(active) {
    dom.wakeLockBtn.classList.toggle('active', active);
    dom.wakeLockBtn.setAttribute('aria-pressed', String(active));
  }

  /* -------------------- Metronome Helpers -------------------- */
  function buildBeatLeds() {
    const tsInfo = TIME_SIGNATURES[prefs.timeSignature] || TIME_SIGNATURES['4/4'];
    dom.beatLeds.innerHTML = '';
    for (let i = 0; i < tsInfo.beatsPerBar; i++) {
      const dot = document.createElement('span');
      dot.className = 'beat-led';
      if (i === 0) dot.classList.add('accent-dot');
      dot.dataset.beat = String(i);
      dom.beatLeds.appendChild(dot);
    }
  }

  function lightBeatLed(beatIndex) {
    const dots = dom.beatLeds.querySelectorAll('.beat-led');
    dots.forEach((dot, idx) => {
      dot.classList.toggle('lit', idx === beatIndex);
    });
  }

  function clearBeatLeds() {
    dom.beatLeds.querySelectorAll('.beat-led').forEach(dot => dot.classList.remove('lit'));
  }

  function updateMetroSummary() {
    const timbreName = TIMBRE_LABELS[prefs.timbre] || prefs.timbre;
    dom.metroSummaryPreview.textContent = `${prefs.timeSignature} · ${timbreName}`;
  }

  function setBpmValue(newBpm) {
    const clamped = audio.setBpm(newBpm);
    prefs.bpm = clamped;
    dom.bpmValue.textContent = String(clamped);
    dom.bpmSlider.value = String(clamped);
    savePrefs(prefs);
  }

  function setMetronomeRunning(shouldRun) {
    audio.unlock();
    if (shouldRun) {
      manualPaused = false;
      startTimer();
      audio.startMetronome();
      dom.metroToggle.checked = true;
      dom.metroStatusBadge.textContent = '运行中';
      dom.metroStatusBadge.classList.add('running');
      updateSyncIdleStatus();
    } else {
      audio.stopMetronome();
      pauseTimer(false);
      dom.metroToggle.checked = false;
      dom.metroStatusBadge.textContent = '已停止';
      dom.metroStatusBadge.classList.remove('running');
      clearBeatLeds();
      tempAutoRevealVisible = false;
      updateFretboardPanelVisibility();
      updateSyncIdleStatus();
    }
  }

  function getSyncIntervalBeats(beatsPerBar) {
    switch (prefs.changeEvery) {
      case '1beat': return 1;
      case '2beats': return 2;
      case '1bar': return beatsPerBar;
      case '2bars': return beatsPerBar * 2;
      case '4bars': return beatsPerBar * 4;
      default: return beatsPerBar;
    }
  }

  function handleMetronomeBeat(evt) {
    lightBeatLed(evt.beatInBar);

    if (!prefs.trainerEnabled || prefs.triggerMode !== 'metronome') {
      return;
    }

    const intervalBeats = getSyncIntervalBeats(evt.beatsPerBar);
    const posInCycle = evt.totalBeatCount % intervalBeats;

    // Advance note cleanly on the downbeat of every new cycle (after initial cycle)
    if (evt.totalBeatCount > 0 && posInCycle === 0) {
      tempAutoRevealVisible = false;
      nextQuestion('metronome');
    }

    // Optional last-beat answer flash before switching
    if (prefs.autoRevealLastBeat && intervalBeats >= 2) {
      if (posInCycle === intervalBeats - 1) {
        tempAutoRevealVisible = true;
        updateFretboardPanelVisibility();
      } else if (posInCycle === 0) {
        tempAutoRevealVisible = false;
        updateFretboardPanelVisibility();
      }
    }

    // Update countdown progress bar
    const beatsRemaining = intervalBeats - posInCycle;
    const progressPct = ((posInCycle + 1) / intervalBeats) * 100;
    dom.syncProgressFill.style.width = `${progressPct}%`;
    dom.syncCountdownText.textContent =
      intervalBeats === 1
        ? '每拍自动切换'
        : beatsRemaining === 1
          ? '下一拍换音！'
          : `${beatsRemaining} 拍后换音`;
  }

  /* -------------------- Fretboard Trainer Helpers -------------------- */
  function updateRangeUI() {
    const bounds = getFretBounds(prefs);
    dom.fullFretSwitch.checked = Boolean(prefs.fullFret);
    dom.highFretSwitch.checked = Boolean(prefs.highFret);
    dom.rangeSummaryText.textContent = `当前：${bounds.label}`;
    dom.activeRangeTag.textContent = bounds.label;
  }

  function updateAdvancedSummary() {
    const poolStr = prefs.notePool === 'natural' ? '仅自然音' : '全12音';
    const strMap = {
      any: '不限弦',
      random: '随机弦',
      E: 'E弦',
      A: 'A弦',
      D: 'D弦',
      G: 'G弦'
    };
    const octStr = prefs.showOctave ? ' · 含八度' : '';
    dom.advancedSummaryPreview.textContent = `${poolStr} · ${strMap[prefs.stringFilter] || '不限弦'}${octStr}`;
  }

  function updateTriggerModeUI() {
    const isMetroMode = prefs.triggerMode === 'metronome';
    dom.syncIntervalGroup.classList.toggle('hidden', !isMetroMode);
    dom.syncProgressWrap.classList.toggle('hidden', !isMetroMode);
    dom.stageHint.classList.toggle('hidden', isMetroMode);
    updateSyncIdleStatus();
  }

  function updateSyncIdleStatus() {
    if (prefs.triggerMode !== 'metronome') return;
    if (!audio.isRunning) {
      dom.syncProgressFill.style.width = '0%';
      dom.syncCountdownText.textContent = '开启上方「节拍器」即可随拍自动出音（点击面板也可手动换音）';
    }
  }

  function updateStageQuestionUI() {
    if (!currentQuestion) return;
    const isFretToNote = currentQuestion.quizMode === 'fret-to-note';
    const isMetroMode = prefs.triggerMode === 'metronome';

    dom.noteMain.textContent = currentQuestion.displayMain;
    dom.noteAlt.textContent = currentQuestion.displayAlt;

    if (isFretToNote) {
      dom.noteMain.classList.add('fret-prompt-text');
      dom.noteMain.style.fontSize = '';
    } else {
      dom.noteMain.classList.remove('fret-prompt-text');
      dom.noteMain.style.fontSize = currentQuestion.displayMain.length >= 3 ? '72px' : '84px';
    }

    dom.activeRangeTag.textContent = currentQuestion.bounds.label;
    if (isFretToNote && currentQuestion.targetString) {
      dom.targetStringTag.textContent = `给弦品答音名 · ${currentQuestion.targetString.short}`;
      dom.targetStringTag.classList.add('highlight');
    } else if (currentQuestion.targetString) {
      dom.targetStringTag.textContent = `指定 ${currentQuestion.targetString.short}`;
      dom.targetStringTag.classList.add('highlight');
    } else {
      dom.targetStringTag.textContent = '任意弦';
      dom.targetStringTag.classList.remove('highlight');
    }

    // Answer Flashcard Badge & Stage Hint
    if (isFretToNote) {
      const showAns = fretNoteAnswerRevealed || tempAutoRevealVisible;
      dom.answerRevealBox.classList.remove('hidden');
      dom.answerRevealBox.classList.toggle('revealed', showAns);
      if (showAns) {
        dom.answerRevealMain.textContent = `答案：${currentQuestion.answerMain}`;
        dom.answerRevealAlt.textContent = currentQuestion.answerAlt || '';
      } else {
        dom.answerRevealMain.textContent = '? 点卡片或下方「看答案」揭晓音名';
        dom.answerRevealAlt.textContent = '';
      }
      dom.stageHint.textContent = showAns ? '再点一次卡片进入下一题 →' : '先在心里想出音名（含 E1/E2/E3 八度）';
      dom.nextNoteBtn.textContent = '下一题 →';
    } else {
      dom.answerRevealBox.classList.add('hidden');
      dom.stageHint.textContent = '点此处或下方按钮出下一个音';
      dom.nextNoteBtn.textContent = '下一个音 →';
    }

    dom.stageHint.classList.toggle('hidden', isMetroMode);
  }

  function updateFretboardPanelVisibility() {
    const isFretToNote = prefs.quizMode === 'fret-to-note';
    const manualShown = isFretToNote ? fretNoteAnswerRevealed : manualFretVisible;
    const shouldShow = manualShown || tempAutoRevealVisible;

    dom.fretboardPanel.classList.toggle('collapsed', !shouldShow);
    dom.revealFretBtn.classList.toggle('active', manualShown);
    dom.revealFretBtn.setAttribute('aria-pressed', String(manualShown));

    if (isFretToNote) {
      dom.revealFretBtn.innerHTML = manualShown
        ? '<span class="btn-icon">◎</span> 隐藏答案'
        : '<span class="btn-icon">◎</span> 看答案';
    } else {
      dom.revealFretBtn.innerHTML = manualShown
        ? '<span class="btn-icon">◎</span> 隐藏位置'
        : '<span class="btn-icon">◎</span> 显示位置';
    }

    if (isFretToNote) {
      updateStageQuestionUI();
    }

    if (shouldShow && currentQuestion) {
      renderCurrentFretboard();
    }
  }

  function renderCurrentFretboard() {
    if (!currentQuestion) return;
    const matchSummary = currentQuestion.matches
      .map(m => `${m.stringNum}弦${m.fret}品(${m.noteLabel})`)
      .join(' · ');
    dom.fretboardMatches.textContent = matchSummary;
    renderFretboardSVG(
      dom.fretboardSvgContainer,
      currentQuestion,
      prefs.maxFrets,
      (match) => {
        audio.unlock();
        audio.playBassNote(match.midi, 2.8);
      }
    );
  }

  function nextQuestion(source = 'manual') {
    const isFromMetronome = source === 'metronome';
    const isConfigRefresh = source === 'config';

    if (source === 'manual') {
      notifyManualPracticeActivity();
    }
    const prevKey = currentQuestion ? currentQuestion.key : null;
    currentQuestion = generateQuestion(prefs, prevKey);
    fretNoteAnswerRevealed = false;

    if (!isConfigRefresh) {
      practiceCount += 1;
    }

    dom.practiceCountTag.textContent = `第 ${practiceCount} 题`;
    dom.totalNotesStat.textContent = String(practiceCount);

    updateStageQuestionUI();
    updateFretboardPanelVisibility();

    // Pop animation
    dom.noteMain.classList.remove('pop');
    dom.noteStage.classList.remove('pulse');
    void dom.noteMain.offsetWidth;
    dom.noteMain.classList.add('pop');
    dom.noteStage.classList.add('pulse');
    global.setTimeout(() => {
      dom.noteMain.classList.remove('pop');
      dom.noteStage.classList.remove('pulse');
    }, 180);

    // Optional reference tone (longer natural bass sustain!)
    if (prefs.autoPlayTone && !isConfigRefresh && (isFromMetronome || practiceCount > 1)) {
      audio.playBassNote(currentQuestion.referenceMidi, 2.4);
    }

    updateCheckinButtonPrompt();
  }

  /* -------------------- Segmented / Chip Helpers -------------------- */
  function setActiveInGroup(container, attrName, value) {
    if (!container) return;
    container.querySelectorAll('button').forEach(btn => {
      btn.classList.toggle('active', btn.dataset[attrName] === String(value));
    });
  }

  /* -------------------- Event Binding -------------------- */
  function bindEvents() {
    // Unlock audio context on first touch/click anywhere
    const unlockOnce = () => {
      audio.unlock();
      document.removeEventListener('touchstart', unlockOnce);
      document.removeEventListener('mousedown', unlockOnce);
    };
    document.addEventListener('touchstart', unlockOnce, { passive: true });
    document.addEventListener('mousedown', unlockOnce);

    // Header Streak Pill -> smooth scroll to check-in card
    dom.headerStreakBtn.addEventListener('click', () => {
      dom.checkinSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // Wake Lock & Page Visibility (pause idle manual timer when hidden, keep wall-clock timer if metronome runs)
    dom.wakeLockBtn.addEventListener('click', toggleWakeLock);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (!audio.isRunning && timerRunning) {
          pauseTimer(false);
        }
      } else if (document.visibilityState === 'visible') {
        if (wakeLockDesired) {
          acquireWakeLock();
        }
        renderSessionTimer();
        renderCheckinUI(false);
      }
    });

    // Tuner Modal
    dom.tunerModalBtn.addEventListener('click', () => {
      audio.unlock();
      dom.tunerModal.classList.remove('hidden');
    });
    const closeTuner = () => {
      audio.stopTunerTone();
      updateTunerButtonsUI(null);
      dom.tunerModal.classList.add('hidden');
    };
    dom.closeTunerBtn.addEventListener('click', closeTuner);
    dom.tunerModal.addEventListener('click', (e) => {
      if (e.target === dom.tunerModal) closeTuner();
    });
    dom.tunerButtons.addEventListener('click', (e) => {
      const btn = e.target.closest('.tuner-string-btn');
      if (!btn) return;
      audio.unlock();
      const midi = Number(btn.dataset.midi);
      const sustain = dom.tunerSustainSwitch.checked;
      const activeMidi = audio.toggleTunerTone(midi, sustain);
      updateTunerButtonsUI(activeMidi);
    });
    dom.tunerSustainSwitch.addEventListener('change', () => {
      if (!dom.tunerSustainSwitch.checked) {
        audio.stopTunerTone();
        updateTunerButtonsUI(null);
      }
    });

    // Metronome Toggle
    dom.metroToggle.addEventListener('change', () => {
      setMetronomeRunning(dom.metroToggle.checked);
    });

    // BPM step buttons
    document.querySelectorAll('[data-bpm-delta]').forEach(btn => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.bpmDelta);
        setBpmValue(prefs.bpm + delta);
      });
    });

    // BPM slider
    dom.bpmSlider.addEventListener('input', () => {
      setBpmValue(Number(dom.bpmSlider.value));
    });

    // Tap Tempo
    dom.tapTempoBtn.addEventListener('click', () => {
      audio.unlock();
      const now = performance.now();
      if (tapTimestamps.length > 0 && now - tapTimestamps[tapTimestamps.length - 1] > 2200) {
        tapTimestamps = [];
      }
      tapTimestamps.push(now);
      if (tapTimestamps.length > 6) tapTimestamps.shift();

      if (!audio.isRunning) {
        audio.previewClick();
      }

      if (tapTimestamps.length >= 2) {
        let sum = 0;
        for (let i = 1; i < tapTimestamps.length; i++) {
          sum += tapTimestamps[i] - tapTimestamps[i - 1];
        }
        const avgMs = sum / (tapTimestamps.length - 1);
        const bpm = Math.round(60000 / avgMs);
        setBpmValue(bpm);
      }
    });

    // Time Signature
    dom.timeSigGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ts]');
      if (!btn) return;
      prefs.timeSignature = btn.dataset.ts;
      audio.setTimeSignature(prefs.timeSignature);
      setActiveInGroup(dom.timeSigGroup, 'ts', prefs.timeSignature);
      buildBeatLeds();
      updateMetroSummary();
      savePrefs(prefs);
    });

    // Timbre
    dom.timbreGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-timbre]');
      if (!btn) return;
      audio.unlock();
      prefs.timbre = btn.dataset.timbre;
      audio.setTimbre(prefs.timbre);
      setActiveInGroup(dom.timbreGroup, 'timbre', prefs.timbre);
      updateMetroSummary();
      savePrefs(prefs);
      if (!audio.isRunning) {
        audio.previewClick();
      }
    });

    // Accent & Volume
    dom.accentFirstBeat.addEventListener('change', () => {
      prefs.accentFirst = dom.accentFirstBeat.checked;
      audio.setAccentFirst(prefs.accentFirst);
      savePrefs(prefs);
    });
    dom.metroVolume.addEventListener('input', () => {
      prefs.volume = Number(dom.metroVolume.value);
      audio.setVolume(prefs.volume / 100);
      savePrefs(prefs);
    });

    // Trainer Master Toggle
    dom.trainerToggle.addEventListener('change', () => {
      prefs.trainerEnabled = dom.trainerToggle.checked;
      dom.trainerBody.classList.toggle('hidden', !prefs.trainerEnabled);
      savePrefs(prefs);
    });

    // Quiz Mode Switcher (Note -> Fret vs String+Fret -> Note)
    dom.quizModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-qmode]');
      if (!btn) return;
      prefs.quizMode = btn.dataset.qmode;
      setActiveInGroup(dom.quizModeGroup, 'qmode', prefs.quizMode);
      tempAutoRevealVisible = false;
      fretNoteAnswerRevealed = false;
      savePrefs(prefs);
      nextQuestion('config');
    });

    // Note stage tap & Next Note button
    const triggerDirectNext = () => {
      audio.unlock();
      tempAutoRevealVisible = false;
      nextQuestion('manual');
    };
    const triggerStageTap = () => {
      audio.unlock();
      // In "String+Fret -> Note" manual mode, 1st tap flips flashcard to reveal answer, 2nd tap goes to next question!
      if (prefs.quizMode === 'fret-to-note' && prefs.triggerMode === 'manual' && !fretNoteAnswerRevealed) {
        notifyManualPracticeActivity();
        fretNoteAnswerRevealed = true;
        updateFretboardPanelVisibility();
        return;
      }
      triggerDirectNext();
    };
    dom.noteStage.addEventListener('click', triggerStageTap);
    dom.noteStage.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerStageTap();
      }
    });
    dom.nextNoteBtn.addEventListener('click', triggerDirectNext);

    // Reference Bass Tone button (extended natural sustain: 3.0s)
    dom.playRefToneBtn.addEventListener('click', () => {
      if (!currentQuestion) return;
      audio.unlock();
      audio.playBassNote(currentQuestion.referenceMidi, 3.0);
    });

    // Reveal Fretboard / Answer button
    dom.revealFretBtn.addEventListener('click', () => {
      if (prefs.quizMode === 'fret-to-note') {
        fretNoteAnswerRevealed = !fretNoteAnswerRevealed;
        if (!fretNoteAnswerRevealed) tempAutoRevealVisible = false;
      } else {
        manualFretVisible = !manualFretVisible;
        if (!manualFretVisible) tempAutoRevealVisible = false;
      }
      updateFretboardPanelVisibility();
    });

    // Trigger Mode (Manual vs Metronome)
    dom.triggerModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      prefs.triggerMode = btn.dataset.mode;
      setActiveInGroup(dom.triggerModeGroup, 'mode', prefs.triggerMode);
      tempAutoRevealVisible = false;
      updateTriggerModeUI();
      updateFretboardPanelVisibility();
      savePrefs(prefs);
    });

    // Change Every Interval
    dom.changeEveryGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-interval]');
      if (!btn) return;
      prefs.changeEvery = btn.dataset.interval;
      setActiveInGroup(dom.changeEveryGroup, 'interval', prefs.changeEvery);
      savePrefs(prefs);
    });

    // Fret Range Switches (Mutually exclusive; both OFF => default 0-12)
    dom.fullFretSwitch.addEventListener('change', () => {
      prefs.fullFret = dom.fullFretSwitch.checked;
      if (prefs.fullFret) {
        prefs.highFret = false;
      }
      updateRangeUI();
      savePrefs(prefs);
      nextQuestion('config');
    });

    dom.highFretSwitch.addEventListener('change', () => {
      prefs.highFret = dom.highFretSwitch.checked;
      if (prefs.highFret) {
        prefs.fullFret = false;
      }
      updateRangeUI();
      savePrefs(prefs);
      nextQuestion('config');
    });

    // Max Frets (20 / 21 / 22 / 24)
    dom.maxFretGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-maxfret]');
      if (!btn) return;
      prefs.maxFrets = Number(btn.dataset.maxfret);
      setActiveInGroup(dom.maxFretGroup, 'maxfret', prefs.maxFrets);
      updateRangeUI();
      savePrefs(prefs);
      nextQuestion('config');
    });

    // Note Pool
    dom.notePoolGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pool]');
      if (!btn) return;
      prefs.notePool = btn.dataset.pool;
      setActiveInGroup(dom.notePoolGroup, 'pool', prefs.notePool);
      updateAdvancedSummary();
      savePrefs(prefs);
      nextQuestion('config');
    });

    // Accidental Notation
    dom.accidentalGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-acc]');
      if (!btn) return;
      prefs.accidentalMode = btn.dataset.acc;
      setActiveInGroup(dom.accidentalGroup, 'acc', prefs.accidentalMode);
      savePrefs(prefs);
      nextQuestion('config');
    });

    // String Filter
    dom.stringFilterGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-str]');
      if (!btn) return;
      prefs.stringFilter = btn.dataset.str;
      setActiveInGroup(dom.stringFilterGroup, 'str', prefs.stringFilter);
      updateAdvancedSummary();
      savePrefs(prefs);
      nextQuestion('config');
    });

    // Advanced Switches
    dom.showOctaveSwitch.addEventListener('change', () => {
      prefs.showOctave = dom.showOctaveSwitch.checked;
      updateAdvancedSummary();
      savePrefs(prefs);
      nextQuestion('config');
    });

    dom.autoPlayToneSwitch.addEventListener('change', () => {
      prefs.autoPlayTone = dom.autoPlayToneSwitch.checked;
      savePrefs(prefs);
    });

    dom.autoRevealLastBeatSwitch.addEventListener('change', () => {
      prefs.autoRevealLastBeat = dom.autoRevealLastBeatSwitch.checked;
      if (!prefs.autoRevealLastBeat) {
        tempAutoRevealVisible = false;
        updateFretboardPanelVisibility();
      }
      savePrefs(prefs);
    });

    // Timer Manual Start / Pause & Reset Stats
    dom.timerToggleBtn.addEventListener('click', () => {
      if (timerRunning) {
        pauseTimer(true);
      } else {
        lastManualActivityAt = Date.now();
        startTimer();
      }
    });

    dom.resetStatsBtn.addEventListener('click', resetSessionStats);

    // Check-in Submit
    dom.checkinSubmitBtn.addEventListener('click', handleCheckinSubmit);
    dom.checkinMemoInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCheckinSubmit();
      }
    });

    // Calendar navigation & day selection
    dom.calPrevMonthBtn.addEventListener('click', () => {
      calendarMonth -= 1;
      if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear -= 1;
      }
      renderCalendarGrid();
    });

    dom.calNextMonthBtn.addEventListener('click', () => {
      calendarMonth += 1;
      if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear += 1;
      }
      renderCalendarGrid();
    });

    dom.calendarGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('.cal-day-btn');
      if (!btn || !btn.dataset.dateKey) return;
      selectedDateKey = btn.dataset.dateKey;
      renderCalendarGrid();
      renderSelectedDayDetail();
    });

    // Backup Export / Import
    dom.exportLogBtn.addEventListener('click', () => {
      const payload = JSON.stringify(checkinStore, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bass-lab-checkin-${Checkin.getLocalDateKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      global.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showCheckinFeedback('已导出打卡备份文件！');
    });

    dom.importLogBtn.addEventListener('click', () => {
      dom.importLogFile.click();
    });

    dom.importLogFile.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          const sanitized = Checkin.sanitizeStore(parsed);
          // Merge imported days into current store (keeping larger totals or newer data)
          for (const [dateKey, rec] of Object.entries(sanitized.days)) {
            if (!checkinStore.days[dateKey]) {
              checkinStore.days[dateKey] = rec;
            } else {
              const cur = checkinStore.days[dateKey];
              cur.seconds = Math.max(cur.seconds, rec.seconds);
              cur.notes = Math.max(cur.notes, rec.notes);
              if (rec.memo && !cur.memo) cur.memo = rec.memo;
            }
          }
          Checkin.saveStore(checkinStore);
          renderCheckinUI(false);
          showCheckinFeedback('导入恢复成功！');
        } catch (_) {
          showCheckinFeedback('导入失败：请选择有效的备份 JSON 文件');
        }
        dom.importLogFile.value = '';
      };
      reader.readAsText(file);
    });

    // Desktop keyboard convenience
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setMetronomeRunning(!audio.isRunning);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        triggerStageTap();
      }
    });
  }

  function updateTunerButtonsUI(activeMidi) {
    dom.tunerButtons.querySelectorAll('.tuner-string-btn').forEach(btn => {
      const m = Number(btn.dataset.midi);
      btn.classList.toggle('playing', activeMidi === m);
    });
  }

  /* -------------------- Initial Hydration -------------------- */
  function init() {
    // Sync audio engine from persisted prefs
    audio.setBpm(prefs.bpm);
    audio.setTimeSignature(prefs.timeSignature);
    audio.setTimbre(prefs.timbre);
    audio.setAccentFirst(prefs.accentFirst);
    audio.setVolume(prefs.volume / 100);
    audio.onBeatCallback = handleMetronomeBeat;

    // Hydrate UI controls
    dom.bpmValue.textContent = String(prefs.bpm);
    dom.bpmSlider.value = String(prefs.bpm);
    dom.accentFirstBeat.checked = Boolean(prefs.accentFirst);
    dom.metroVolume.value = String(prefs.volume);
    setActiveInGroup(dom.timeSigGroup, 'ts', prefs.timeSignature);
    setActiveInGroup(dom.timbreGroup, 'timbre', prefs.timbre);
    buildBeatLeds();
    updateMetroSummary();

    dom.trainerToggle.checked = Boolean(prefs.trainerEnabled);
    dom.trainerBody.classList.toggle('hidden', !prefs.trainerEnabled);
    setActiveInGroup(dom.quizModeGroup, 'qmode', prefs.quizMode || 'note-to-fret');
    setActiveInGroup(dom.triggerModeGroup, 'mode', prefs.triggerMode);
    setActiveInGroup(dom.changeEveryGroup, 'interval', prefs.changeEvery);
    setActiveInGroup(dom.maxFretGroup, 'maxfret', prefs.maxFrets);
    setActiveInGroup(dom.notePoolGroup, 'pool', prefs.notePool);
    setActiveInGroup(dom.accidentalGroup, 'acc', prefs.accidentalMode);
    setActiveInGroup(dom.stringFilterGroup, 'str', prefs.stringFilter);
    dom.showOctaveSwitch.checked = Boolean(prefs.showOctave);
    dom.autoPlayToneSwitch.checked = Boolean(prefs.autoPlayTone);
    dom.autoRevealLastBeatSwitch.checked = Boolean(prefs.autoRevealLastBeat);

    updateRangeUI();
    updateAdvancedSummary();
    updateTriggerModeUI();

    if (!('wakeLock' in navigator)) {
      dom.wakeLockBtn.classList.add('hidden');
    }

    bindEvents();

    // Generate initial note without starting session timer yet
    currentQuestion = generateQuestion(prefs, null);
    practiceCount = 1;
    fretNoteAnswerRevealed = false;
    dom.practiceCountTag.textContent = '第 1 题';
    dom.totalNotesStat.textContent = '1';
    updateStageQuestionUI();
    updateFretboardPanelVisibility();
    renderSessionTimer();
    updateTimerStatusUI();
    renderCheckinUI(false);

    // Register Service Worker when served over http/https (for offline PWA install)
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  init();
})(window);
