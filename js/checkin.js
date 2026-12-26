(function (global) {
  'use strict';

  const CHECKIN_STORAGE_KEY = 'bass_lab_checkin_v1';

  /**
   * Formats a Date object as local YYYY-MM-DD (never UTC toISOString,
   * avoiding off-by-one-day bugs in UTC+8 and other non-UTC timezones).
   */
  function getLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(dateKey) {
    const parts = String(dateKey).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }

  function addDays(dateKey, deltaDays) {
    const dt = parseDateKey(dateKey);
    if (!dt) return dateKey;
    dt.setDate(dt.getDate() + deltaDays);
    return getLocalDateKey(dt);
  }

  function isValidDateKey(dateKey) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey)) && parseDateKey(dateKey) !== null;
  }

  function formatDurationShort(totalSeconds) {
    const sec = Math.max(0, Math.round(totalSeconds || 0));
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const remSec = sec % 60;
    if (hrs > 0) {
      return `${hrs}小时${mins > 0 ? mins + '分' : ''}`;
    }
    if (mins > 0) {
      return `${mins}分${remSec > 0 ? remSec + '秒' : ''}`;
    }
    return `${remSec}秒`;
  }

  function createEmptyStore() {
    return {
      version: 1,
      days: {} // { 'YYYY-MM-DD': { seconds: 0, notes: 0, memo: '', sessions: [...] } }
    };
  }

  function sanitizeStore(raw) {
    const store = createEmptyStore();
    if (!raw || typeof raw !== 'object' || !raw.days || typeof raw.days !== 'object') {
      return store;
    }
    for (const [k, v] of Object.entries(raw.days)) {
      if (!isValidDateKey(k) || !v || typeof v !== 'object') continue;
      store.days[k] = {
        seconds: Math.max(0, Math.round(Number(v.seconds) || 0)),
        notes: Math.max(0, Math.round(Number(v.notes) || 0)),
        memo: typeof v.memo === 'string' ? v.memo.slice(0, 300) : '',
        sessions: Array.isArray(v.sessions)
          ? v.sessions.slice(-30).map((s) => ({
              time: typeof s.time === 'string' ? s.time : '',
              seconds: Math.max(0, Math.round(Number(s.seconds) || 0)),
              notes: Math.max(0, Math.round(Number(s.notes) || 0)),
              bpm: Number(s.bpm) || 0,
              range: typeof s.range === 'string' ? s.range : '',
              memo: typeof s.memo === 'string' ? s.memo.slice(0, 200) : ''
            }))
          : [],
        updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : ''
      };
    }
    return store;
  }

  function loadStore() {
    try {
      const raw = global.localStorage.getItem(CHECKIN_STORAGE_KEY);
      if (!raw) return createEmptyStore();
      return sanitizeStore(JSON.parse(raw));
    } catch (_) {
      return createEmptyStore();
    }
  }

  function saveStore(store) {
    try {
      global.localStorage.setItem(CHECKIN_STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Computes Duolingo-style streak metrics from checked-in dates.
   * - If today is checked in: streak counts backward from today; status = 'checked' (or 'legend' if >= 7)
   * - If today is NOT checked in, but yesterday IS: streak is still alive ('at-risk'), waiting for today's check-in!
   * - Otherwise: currentStreak = 0, status = 'idle'
   */
  function computeStreakStats(store, todayKey = getLocalDateKey()) {
    const days = (store && store.days) || {};
    const checkedKeys = Object.keys(days).filter(isValidDateKey).sort();
    const checkedSet = new Set(checkedKeys);

    const checkedToday = checkedSet.has(todayKey);
    const yesterdayKey = addDays(todayKey, -1);
    const checkedYesterday = checkedSet.has(yesterdayKey);

    let currentStreak = 0;
    let atRisk = false;

    if (checkedToday) {
      let cursor = todayKey;
      while (checkedSet.has(cursor)) {
        currentStreak += 1;
        cursor = addDays(cursor, -1);
      }
    } else if (checkedYesterday) {
      atRisk = true;
      let cursor = yesterdayKey;
      while (checkedSet.has(cursor)) {
        currentStreak += 1;
        cursor = addDays(cursor, -1);
      }
    }

    // Compute longest consecutive streak across all history
    let longestStreak = 0;
    let run = 0;
    let prevKey = null;
    for (const key of checkedKeys) {
      if (prevKey && addDays(prevKey, 1) === key) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevKey = key;
    }

    // All-time totals
    let totalSeconds = 0;
    let totalNotes = 0;
    for (const key of checkedKeys) {
      totalSeconds += days[key].seconds || 0;
      totalNotes += days[key].notes || 0;
    }

    let mood = 'idle';
    if (checkedToday) {
      mood = currentStreak >= 7 ? 'legend' : 'checked';
    } else if (atRisk) {
      mood = 'at-risk';
    }

    return {
      todayKey,
      checkedToday,
      atRisk,
      currentStreak,
      longestStreak,
      totalDays: checkedKeys.length,
      totalSeconds,
      totalNotes,
      mood
    };
  }

  /**
   * Returns a witty Duolingo-green-bird-style message for the current streak mood.
   */
  function getMascotCopy(stats) {
    if (stats.mood === 'legend') {
      return {
        title: `已连续练琴 ${stats.currentStreak} 天 · 节奏大师！`,
        subtitle: '火焰熊熊燃烧！小绿鸟已戴上皇冠为你鼓掌，明天继续守住金焰！'
      };
    }
    if (stats.mood === 'checked') {
      if (stats.currentStreak === 1) {
        return {
          title: '今日打卡成功 · 连胜开启！',
          subtitle: '迈出第一步最难也最酷，明天记得回来点亮第 2 天火焰！'
        };
      }
      return {
        title: `已连续练琴 ${stats.currentStreak} 天！`,
        subtitle: '太自律了！低音Groove正在肌肉记忆里生根发芽，明天继续！'
      };
    }
    if (stats.mood === 'at-risk') {
      return {
        title: `${stats.currentStreak} 天连胜危在旦夕！`,
        subtitle: '小绿鸟正隔着屏幕盯你 👀 今天摸 1 分钟贝斯打卡就能保住连胜！'
      };
    }
    if (stats.totalDays > 0) {
      return {
        title: '连胜熄火了，今天重新点燃！',
        subtitle: `你曾创下最长 ${stats.longestStreak} 天纪录，拿起贝斯再刷一次新高吧！`
      };
    }
    return {
      title: '今天还没摸贝斯哦',
      subtitle: '练几分钟节拍器或背几个品位，点下面「今日打卡」开启你的连胜火焰！'
    };
  }

  /**
   * Records a check-in or appends a practice session to the given dateKey.
   */
  function recordCheckin(store, dateKey, payload = {}) {
    if (!isValidDateKey(dateKey)) return store;
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const addSec = Math.max(0, Math.round(Number(payload.seconds) || 0));
    const addNotes = Math.max(0, Math.round(Number(payload.notes) || 0));
    const memo = typeof payload.memo === 'string' ? payload.memo.trim().slice(0, 200) : '';
    const bpm = Number(payload.bpm) || 0;
    const range = typeof payload.range === 'string' ? payload.range : '';

    if (!store.days[dateKey]) {
      store.days[dateKey] = {
        seconds: 0,
        notes: 0,
        memo: '',
        sessions: [],
        updatedAt: now.toISOString()
      };
    }

    const entry = store.days[dateKey];
    entry.seconds += addSec;
    entry.notes += addNotes;
    if (memo) {
      entry.memo = entry.memo ? `${entry.memo}；${memo}`.slice(0, 300) : memo;
    }
    entry.sessions.push({
      time: payload.time || timeStr,
      seconds: addSec,
      notes: addNotes,
      bpm,
      range,
      memo
    });
    if (entry.sessions.length > 30) {
      entry.sessions = entry.sessions.slice(-30);
    }
    entry.updatedAt = now.toISOString();
    return store;
  }

  function updateDayMemo(store, dateKey, memoText) {
    if (!store.days[dateKey]) return store;
    store.days[dateKey].memo = String(memoText || '').trim().slice(0, 300);
    store.days[dateKey].updatedAt = new Date().toISOString();
    return store;
  }

  function deleteDayLog(store, dateKey) {
    if (store.days[dateKey]) {
      delete store.days[dateKey];
    }
    return store;
  }

  /**
   * Renders the custom inline SVG Bass Green Bird mascot ("贝斯小绿鸟")
   * with expressions tailored to streak mood: 'idle' | 'at-risk' | 'checked' | 'legend'.
   */
  function getMascotSVG(mood) {
    const isLegend = mood === 'legend';
    const isChecked = mood === 'checked' || isLegend;
    const isRisk = mood === 'at-risk';

    const bodyColor = isRisk ? '#65a30d' : '#58cc02';
    const bellyColor = isRisk ? '#bef264' : '#89e219';
    const glowColor = isLegend
      ? 'rgba(245, 166, 35, 0.35)'
      : isChecked
        ? 'rgba(88, 204, 2, 0.28)'
        : isRisk
          ? 'rgba(244, 63, 94, 0.28)'
          : 'rgba(45, 212, 191, 0.14)';

    // Eyes by mood
    let eyesSvg = '';
    if (isChecked) {
      // Happy curved / beaming eyes
      eyesSvg = `
        <path d="M26 37 Q32 30 38 37" fill="none" stroke="#111827" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M46 37 Q52 30 58 37" fill="none" stroke="#111827" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="24" cy="43" r="3" fill="#ff7ab6" opacity="0.7"/>
        <circle cx="60" cy="43" r="3" fill="#ff7ab6" opacity="0.7"/>
      `;
    } else if (isRisk) {
      // Intense staring Duolingo eyes!
      eyesSvg = `
        <circle cx="32" cy="36" r="7.5" fill="#ffffff"/>
        <circle cx="52" cy="36" r="7.5" fill="#ffffff"/>
        <circle cx="33.5" cy="36.5" r="3.8" fill="#111827"/>
        <circle cx="50.5" cy="36.5" r="3.8" fill="#111827"/>
        <circle cx="35" cy="34.5" r="1.3" fill="#ffffff"/>
        <circle cx="52" cy="34.5" r="1.3" fill="#ffffff"/>
        <path d="M24 27 L38 31" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
        <path d="M60 27 L46 31" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
      `;
    } else {
      // Curious cute eyes
      eyesSvg = `
        <circle cx="32" cy="36" r="7" fill="#ffffff"/>
        <circle cx="52" cy="36" r="7" fill="#ffffff"/>
        <circle cx="33" cy="36" r="3.6" fill="#111827"/>
        <circle cx="53" cy="36" r="3.6" fill="#111827"/>
        <circle cx="34.5" cy="34.2" r="1.4" fill="#ffffff"/>
        <circle cx="54.5" cy="34.2" r="1.4" fill="#ffffff"/>
      `;
    }

    const crownSvg = isLegend
      ? `<path d="M30 16 L34 6 L42 13 L50 6 L54 16 Z" fill="#f5a623" stroke="#fef08a" stroke-width="1.4" stroke-linejoin="round"/>`
      : '';

    const flameSvg = isChecked
      ? `<g transform="translate(62, 10)">
           <path d="M9 22 C3 22 1 16 4 11 C5 9 8 7 8 2 C12 5 15 9 15 14 C15 18.5 12.5 22 9 22 Z" fill="${isLegend ? '#f5a623' : '#ff9600'}"/>
           <path d="M9 20 C6.5 20 5.5 17 7 14 C7.5 13 9 11.5 9 9.5 C11 11.5 12 13.5 12 16 C12 18.5 10.8 20 9 20 Z" fill="#fde047"/>
         </g>`
      : isRisk
        ? `<g transform="translate(63, 12)">
             <circle cx="8" cy="8" r="8" fill="#f43f5e"/>
             <text x="8" y="12.5" text-anchor="middle" fill="#fff" font-size="12" font-weight="900">!</text>
           </g>`
        : '';

    return `
      <svg viewBox="0 0 88 88" width="68" height="68" role="img" aria-label="贝斯小绿鸟吉祥物">
        <circle cx="42" cy="46" r="36" fill="${glowColor}"/>
        ${crownSvg}
        <!-- Ears / tufts -->
        <path d="M22 28 L17 15 L31 22 Z" fill="${bodyColor}"/>
        <path d="M62 28 L67 15 L53 22 Z" fill="${bodyColor}"/>
        <!-- Main owl body -->
        <ellipse cx="42" cy="48" rx="25" ry="27" fill="${bodyColor}"/>
        <!-- Belly -->
        <ellipse cx="42" cy="56" rx="16" ry="15" fill="${bellyColor}"/>
        <!-- Eyes -->
        ${eyesSvg}
        <!-- Beak -->
        <path d="M38 43 L46 43 L42 49 Z" fill="#f5a623"/>
        <!-- Tiny Electric Bass across chest! -->
        <g transform="rotate(-22 42 57)">
          <!-- Neck & Headstock -->
          <rect x="44" y="54" width="30" height="4.2" rx="1.5" fill="#d6b48c"/>
          <path d="M72 52 L80 53 L79 59.5 L72 58.5 Z" fill="#2dd4bf"/>
          <!-- Bass Body -->
          <path d="M24 51 C29 47 39 48 45 52 L45 60 C39 64 28 65 23 60 C20 57 21 53 24 51 Z" fill="#0ea5e9" stroke="#e0f2fe" stroke-width="1.2"/>
          <rect x="33" y="53.5" width="7" height="5" rx="1" fill="#0f172a"/>
          <!-- 4 tiny strings -->
          <line x1="27" y1="55" x2="73" y2="55" stroke="#f8fafc" stroke-width="0.6" opacity="0.85"/>
          <line x1="27" y1="57" x2="73" y2="57" stroke="#f8fafc" stroke-width="0.7" opacity="0.85"/>
        </g>
        <!-- Little wing holding bass -->
        <ellipse cx="21" cy="53" rx="6" ry="9" transform="rotate(18 21 53)" fill="#46a302"/>
        <!-- Feet -->
        <ellipse cx="34" cy="74" rx="5.5" ry="3" fill="#f5a623"/>
        <ellipse cx="50" cy="74" rx="5.5" ry="3" fill="#f5a623"/>
        ${flameSvg}
      </svg>
    `;
  }

  /**
   * Builds calendar grid metadata for a given year & month (month is 0-indexed: 0..11).
   * Week starts on Monday (一..日).
   */
  function buildMonthCalendar(year, monthIndex, store, todayKey = getLocalDateKey()) {
    const firstDay = new Date(year, monthIndex, 1);
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysMap = (store && store.days) || {};

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ empty: true });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const record = daysMap[dateKey] || null;
      const checked = Boolean(record);
      const prevChecked = Boolean(daysMap[addDays(dateKey, -1)]);
      const nextChecked = Boolean(daysMap[addDays(dateKey, 1)]);

      // Intensity 0..3 based on practice time (minutes)
      let intensity = 0;
      if (checked) {
        const mins = (record.seconds || 0) / 60;
        if (mins >= 25) intensity = 3;
        else if (mins >= 10) intensity = 2;
        else intensity = 1;
      }

      cells.push({
        empty: false,
        day,
        dateKey,
        checked,
        intensity,
        isToday: dateKey === todayKey,
        isFuture: dateKey > todayKey,
        connectLeft: checked && prevChecked,
        connectRight: checked && nextChecked,
        record
      });
    }

    return {
      year,
      monthIndex,
      label: `${year} 年 ${monthIndex + 1} 月`,
      cells
    };
  }

  global.CheckinEngine = {
    CHECKIN_STORAGE_KEY,
    getLocalDateKey,
    parseDateKey,
    addDays,
    isValidDateKey,
    formatDurationShort,
    createEmptyStore,
    sanitizeStore,
    loadStore,
    saveStore,
    computeStreakStats,
    getMascotCopy,
    recordCheckin,
    updateDayMemo,
    deleteDayLog,
    getMascotSVG,
    buildMonthCalendar
  };
})(window);
