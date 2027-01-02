(function (global) {
  'use strict';

  // Standard 4-string bass in TAB visual order (top = 1st string G2, bottom = 4th string E1)
  const BASS_STRINGS = [
    { id: 'G', openNote: 'G2', num: 1, label: 'G弦 (1弦 · G2)', short: '1弦 G', openMidi: 43, gauge: 1.8 },
    { id: 'D', openNote: 'D2', num: 2, label: 'D弦 (2弦 · D2)', short: '2弦 D', openMidi: 38, gauge: 2.4 },
    { id: 'A', openNote: 'A1', num: 3, label: 'A弦 (3弦 · A1)', short: '3弦 A', openMidi: 33, gauge: 3.1 },
    { id: 'E', openNote: 'E1', num: 4, label: 'E弦 (4弦 · E1)', short: '4弦 E', openMidi: 28, gauge: 3.9 }
  ];

  const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_NAMES  = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const NATURAL_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);
  const INLAY_SINGLE_FRETS = new Set([3, 5, 7, 9, 15, 17, 19, 21]);
  const INLAY_DOUBLE_FRETS = new Set([12, 24]);

  function getOctave(midi) {
    return Math.floor(midi / 12) - 1;
  }

  function getPitchClass(midi) {
    return ((midi % 12) + 12) % 12;
  }

  function getFretBounds(options) {
    const maxFrets = options.maxFrets || 20;
    if (options.fullFret) {
      return { minFret: 0, maxFret: maxFrets, mode: 'full', label: `全品位 0–${maxFrets} 品` };
    }
    if (options.highFret) {
      return { minFret: 12, maxFret: maxFrets, mode: 'high', label: `12–${maxFrets} 品` };
    }
    return { minFret: 0, maxFret: 12, mode: 'default', label: '0–12 品' };
  }

  /**
   * Formats a compact single-note label WITH octave (e.g. "E1", "F#2", "G♭2")
   * for fretboard dots and match lists.
   */
  function formatCompactNoteWithOctave(pitchClass, octave, accidentalMode) {
    const sharp = SHARP_NAMES[pitchClass];
    const flat = FLAT_NAMES[pitchClass];
    if (sharp === flat) {
      return `${sharp}${octave}`;
    }
    if (accidentalMode === 'flat') {
      return `${flat}${octave}`;
    }
    return `${sharp}${octave}`;
  }

  function formatNoteDisplay(pitchClass, octave, accidentalMode, showOctave) {
    const sharp = SHARP_NAMES[pitchClass];
    const flat = FLAT_NAMES[pitchClass];
    const isAccidental = sharp !== flat;
    const octStr = showOctave && octave !== null ? String(octave) : '';

    if (!isAccidental) {
      return {
        main: sharp + octStr,
        alt: ''
      };
    }

    if (accidentalMode === 'sharp') {
      return {
        main: sharp + octStr,
        alt: `等音 ${flat}${octStr}`
      };
    }
    if (accidentalMode === 'flat') {
      return {
        main: flat + octStr,
        alt: `等音 ${sharp}${octStr}`
      };
    }
    if (accidentalMode === 'both') {
      return {
        main: `${sharp}${octStr}`,
        alt: `/ ${flat}${octStr}`
      };
    }
    // mixed: randomly choose sharp or flat
    const pickSharp = Math.random() < 0.5;
    return {
      main: (pickSharp ? sharp : flat) + octStr,
      alt: `等音 ${(pickSharp ? flat : sharp)}${octStr}`
    };
  }

  function pickRandomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  /**
   * Generates a valid fretboard memorization prompt within the standard 4-string bass range.
   * Supports two quiz modes:
   * - 'note-to-fret': prompt gives a note name (e.g. E2 / F#1), user finds fret position(s)
   * - 'fret-to-note': prompt gives string + fret (e.g. 3弦 · 7品), user names the note (e.g. E2)
   */
  function generateQuestion(options, previousKey) {
    const bounds = getFretBounds(options);
    const { minFret, maxFret } = bounds;
    const quizMode = options.quizMode === 'fret-to-note' ? 'fret-to-note' : 'note-to-fret';
    const notePool = options.notePool || 'chromatic'; // 'chromatic' | 'natural'
    const stringFilter = options.stringFilter || 'any'; // 'any' | 'random' | 'E' | 'A' | 'D' | 'G'
    const showOctave = options.showOctave !== undefined ? Boolean(options.showOctave) : true;
    const accidentalMode = options.accidentalMode || 'mixed';

    let targetString = null;
    if (stringFilter === 'random') {
      targetString = pickRandomItem(BASS_STRINGS);
    } else if (stringFilter !== 'any') {
      targetString = BASS_STRINGS.find(s => s.id === stringFilter) || null;
    }

    const activeStrings = targetString ? [targetString] : BASS_STRINGS;

    // Collect all valid physical positions on the neck
    const positions = [];
    for (const str of activeStrings) {
      for (let fret = minFret; fret <= maxFret; fret++) {
        const midi = str.openMidi + fret;
        const pc = getPitchClass(midi);
        const oct = getOctave(midi);
        if (notePool === 'natural' && !NATURAL_PCS.has(pc)) {
          continue;
        }
        positions.push({
          stringId: str.id,
          stringNum: str.num,
          stringLabel: str.short,
          openNote: str.openNote,
          fret,
          midi,
          pitchClass: pc,
          octave: oct,
          noteLabel: formatCompactNoteWithOctave(pc, oct, accidentalMode)
        });
      }
    }

    // MODE B: Give String + Fret -> Recall Note Name (always has a single exact pitch & octave!)
    if (quizMode === 'fret-to-note') {
      let candidates = positions;
      if (candidates.length > 1 && previousKey) {
        const filtered = candidates.filter(p => `pos:${p.stringId}:${p.fret}` !== previousKey);
        if (filtered.length > 0) candidates = filtered;
      }

      const pos = pickRandomItem(candidates);
      const key = `pos:${pos.stringId}:${pos.fret}`;
      const posStrObj = BASS_STRINGS.find(s => s.id === pos.stringId) || null;

      // Format exact answer (always show scientific octave like E1 / E2 / E3!)
      const exactAnswer = formatNoteDisplay(pos.pitchClass, pos.octave, accidentalMode, true);
      const answerMain = showOctave
        ? exactAnswer.main
        : `${formatNoteDisplay(pos.pitchClass, null, accidentalMode, false).main} (${exactAnswer.main})`;

      return {
        quizMode: 'fret-to-note',
        key,
        pitchClass: pos.pitchClass,
        octave: pos.octave,
        // Prompt shown before reveal: string & fret
        displayMain: `${pos.stringNum}弦 ${pos.fret}品`,
        displayAlt: `${pos.stringId}弦（空弦 ${pos.openNote}）· 第 ${pos.fret} 品`,
        // Answer shown upon reveal
        answerMain,
        answerAlt: exactAnswer.alt,
        targetString: posStrObj,
        bounds,
        matches: [pos],
        referenceMidi: pos.midi
      };
    }

    // MODE A: Give Note Name -> Find Fretboard Position(s)
    const groups = new Map();
    for (const pos of positions) {
      const key = showOctave ? `m:${pos.midi}` : `pc:${pos.pitchClass}`;
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(pos);
    }

    let candidateKeys = Array.from(groups.keys());
    if (candidateKeys.length > 1 && previousKey) {
      const filtered = candidateKeys.filter(k => k !== previousKey);
      if (filtered.length > 0) {
        candidateKeys = filtered;
      }
    }

    const chosenKey = pickRandomItem(candidateKeys);
    const matches = groups.get(chosenKey);
    const sample = matches[0];
    const display = formatNoteDisplay(
      sample.pitchClass,
      showOctave ? sample.octave : null,
      accidentalMode,
      showOctave
    );

    // Even when showOctave is off, summarize the octaves present in this range (e.g. "含 E1 · E2 · E3")
    const distinctOctaveNotes = Array.from(
      new Set([...matches].sort((a, b) => a.midi - b.midi).map(m => m.noteLabel))
    );
    let altText = display.alt;
    if (!showOctave && distinctOctaveNotes.length > 0) {
      const octHint = `含 ${distinctOctaveNotes.join(' · ')}`;
      altText = altText ? `${altText}  |  ${octHint}` : octHint;
    }

    // Choose a representative MIDI note for audio playback (prefer middle of matches)
    const sortedMidis = [...matches].sort((a, b) => a.midi - b.midi);
    const referenceMidi = sortedMidis[Math.floor(sortedMidis.length / 2)].midi;

    return {
      quizMode: 'note-to-fret',
      key: chosenKey,
      pitchClass: sample.pitchClass,
      octave: showOctave ? sample.octave : null,
      displayMain: display.main,
      displayAlt: altText,
      answerMain: display.main,
      answerAlt: altText,
      targetString,
      bounds,
      matches,
      referenceMidi
    };
  }

  /**
   * Renders a crisp interactive SVG 4-string bass fretboard highlighting
   * the active fret zone and all matching note positions with exact octave names (E1/E2/E3).
   */
  function renderFretboardSVG(container, question, maxFrets, onDotClick) {
    if (!container || !question) return;

    const minActive = question.bounds.minFret;
    const maxActive = question.bounds.maxFret;

    // Determine visible fret span (keep it focused and legible on mobile!)
    const startFret = question.bounds.mode === 'high' ? 12 : 0;
    const endFret = question.bounds.mode === 'default' ? 12 : maxFrets;
    const fretCount = endFret - startFret;

    const leftPad = 48;
    const rightPad = 20;
    const topPad = 24;
    const bottomPad = 26;
    const fretWidth = fretCount <= 12 ? 38 : 32;
    const stringSpacing = 27;
    const boardHeight = stringSpacing * 3;
    const svgWidth = leftPad + (fretCount + 1) * fretWidth + rightPad;
    const svgHeight = topPad + boardHeight + bottomPad;

    // Build quick lookup map for matches
    const matchMap = new Map();
    for (const m of question.matches) {
      matchMap.set(`${m.stringId}:${m.fret}`, m);
    }

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${svgWidth} ${svgHeight}`);
    svg.setAttribute('width', String(svgWidth));
    svg.setAttribute('height', String(svgHeight));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', '四弦贝斯指板对照图');

    function el(tag, attrs) {
      const node = document.createElementNS(svgNS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
      return node;
    }

    // Neck wood backdrop
    const boardX = leftPad + fretWidth * 0.5;
    const boardW = fretCount * fretWidth + fretWidth * 0.5;
    svg.appendChild(el('rect', {
      x: boardX,
      y: topPad - 8,
      width: boardW,
      height: boardHeight + 16,
      rx: 6,
      fill: '#1b1f2a',
      stroke: 'rgba(255,255,255,0.1)',
      'stroke-width': 1
    }));

    // Active range highlight band
    const activeStartX = leftPad + (minActive - startFret) * fretWidth;
    const activeEndX = leftPad + (maxActive - startFret + 1) * fretWidth;
    svg.appendChild(el('rect', {
      x: Math.max(boardX, activeStartX),
      y: topPad - 8,
      width: Math.max(0, activeEndX - Math.max(boardX, activeStartX)),
      height: boardHeight + 16,
      rx: 4,
      fill: 'rgba(45, 212, 191, 0.06)'
    }));

    // Fret wires, inlays & fret numbers
    for (let f = startFret; f <= endFret; f++) {
      const idx = f - startFret;
      const centerX = leftPad + idx * fretWidth + fretWidth * 0.5;
      const wireX = leftPad + (idx + 1) * fretWidth;

      // Nut vs normal fret wire
      if (f === 0) {
        svg.appendChild(el('line', {
          x1: wireX,
          y1: topPad - 8,
          x2: wireX,
          y2: topPad + boardHeight + 8,
          stroke: '#e2e8f0',
          'stroke-width': 4
        }));
      } else {
        svg.appendChild(el('line', {
          x1: wireX,
          y1: topPad - 8,
          x2: wireX,
          y2: topPad + boardHeight + 8,
          stroke: f === 12 ? 'rgba(245, 166, 35, 0.55)' : 'rgba(255,255,255,0.16)',
          'stroke-width': f === 12 ? 2 : 1.2
        }));
      }

      // Fret inlays
      if (INLAY_SINGLE_FRETS.has(f)) {
        svg.appendChild(el('circle', {
          cx: centerX,
          cy: topPad + boardHeight / 2,
          r: 4,
          fill: 'rgba(255,255,255,0.16)'
        }));
      } else if (INLAY_DOUBLE_FRETS.has(f)) {
        svg.appendChild(el('circle', {
          cx: centerX,
          cy: topPad + stringSpacing * 0.5,
          r: 4,
          fill: 'rgba(245,166,35,0.35)'
        }));
        svg.appendChild(el('circle', {
          cx: centerX,
          cy: topPad + stringSpacing * 2.5,
          r: 4,
          fill: 'rgba(245,166,35,0.35)'
        }));
      }

      // Fret number labels
      const showNum = f === 0 || f === 12 || f === endFret || f % 2 === 1 || f === 24;
      if (showNum) {
        const txt = el('text', {
          x: centerX,
          y: topPad + boardHeight + 21,
          'text-anchor': 'middle',
          fill: f === 12 ? '#f5a623' : '#7b8498',
          'font-size': 10,
          'font-weight': f === 12 || f === 0 ? '700' : '500',
          'font-family': 'ui-monospace, Menlo, monospace'
        });
        txt.textContent = String(f);
        svg.appendChild(txt);
      }
    }

    // Bass Strings (G2, D2, A1, E1 from top to bottom)
    BASS_STRINGS.forEach((str, sIdx) => {
      const y = topPad + sIdx * stringSpacing;
      const isDimmedString = question.targetString && question.targetString.id !== str.id;

      // Open string pitch with octave on the far left (G2 / D2 / A1 / E1)
      const label = el('text', {
        x: 21,
        y: y + 4,
        'text-anchor': 'middle',
        fill: isDimmedString ? '#4c5363' : '#cbd5e1',
        'font-size': 11.5,
        'font-weight': '700',
        'font-family': 'ui-monospace, Menlo, monospace'
      });
      label.textContent = str.openNote;
      svg.appendChild(label);

      // String wire
      svg.appendChild(el('line', {
        x1: leftPad + fretWidth * 0.5,
        y1: y,
        x2: leftPad + (fretCount + 1) * fretWidth,
        y2: y,
        stroke: isDimmedString ? 'rgba(255,255,255,0.12)' : 'rgba(226,232,240,0.45)',
        'stroke-width': str.gauge
      }));
    });

    // Matching Note Dots showing exact Note + Octave (e.g. E1, E2, E3, C#2)
    BASS_STRINGS.forEach((str, sIdx) => {
      const y = topPad + sIdx * stringSpacing;
      for (let f = startFret; f <= endFret; f++) {
        const match = matchMap.get(`${str.id}:${f}`);
        if (!match) continue;

        const idx = f - startFret;
        const cx = leftPad + idx * fretWidth + fretWidth * 0.5;
        const g = el('g', { style: 'cursor: pointer;' });
        const noteStr = match.noteLabel || `${SHARP_NAMES[match.pitchClass]}${match.octave}`;

        const dot = el('circle', {
          cx,
          cy: y,
          r: 12.5,
          fill: f === 0 ? '#f5a623' : '#2dd4bf',
          stroke: '#0b0d11',
          'stroke-width': 2
        });
        g.appendChild(dot);

        const dotText = el('text', {
          x: cx,
          y: y + 3.3,
          'text-anchor': 'middle',
          fill: '#071312',
          'font-size': noteStr.length >= 3 ? 8.2 : 9.5,
          'font-weight': '800',
          'font-family': 'ui-monospace, Menlo, monospace'
        });
        dotText.textContent = noteStr;
        g.appendChild(dotText);

        g.addEventListener('click', (evt) => {
          evt.stopPropagation();
          if (typeof onDotClick === 'function') {
            onDotClick(match);
          }
        });

        svg.appendChild(g);
      }
    });

    container.innerHTML = '';
    container.appendChild(svg);
  }

  global.FretboardEngine = {
    BASS_STRINGS,
    SHARP_NAMES,
    FLAT_NAMES,
    getOctave,
    getPitchClass,
    getFretBounds,
    formatCompactNoteWithOctave,
    generateQuestion,
    renderFretboardSVG
  };
})(window);
