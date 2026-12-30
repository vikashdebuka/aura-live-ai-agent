'use strict';

const MISCHIEF_LEVELS = Object.freeze(['off', 'playful', 'chaos']);

function normalizeMischiefLevel(raw) {
  const clean = String(raw || 'playful').trim().toLowerCase();
  return MISCHIEF_LEVELS.includes(clean) ? clean : 'playful';
}

function getCheekyTimeComment(date = new Date(), langName = 'English') {
  const hour = date.getHours();
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const isHi = /hindi|hinglish/i.test(String(langName || ''));

  if (hour >= 0 && hour < 5) {
    return isHi
      ? `Yahan dekho! ${timeStr} ho rahe hain — so jao ab!`
      : `Look right here! It's ${timeStr} — why are you still awake?!`;
  }
  if (hour >= 5 && hour < 9) {
    return isHi
      ? `Yeh dekho! Subah ke ${timeStr} baje hain — good morning!`
      : `Look here! It's ${timeStr} — bright and early!`;
  }
  if (hour >= 9 && hour < 17) {
    return isHi
      ? `Yahan dekho taskbar par! Abhi ${timeStr} baje hain.`
      : `Look right here on the clock — it's ${timeStr}!`;
  }
  if (hour >= 17 && hour < 21) {
    return isHi
      ? `Dekho yahan! Shaam ke ${timeStr} ho gaye hain.`
      : `Look right here! It's ${timeStr} — evening already!`;
  }
  return isHi
    ? `Taskbar dekho! Raat ke ${timeStr} ho rahe hain.`
    : `Look right here! It's ${timeStr} — winding down time!`;
}

/**
 * Computes window top-left coordinate so Aura hovers RIGHT beside the taskbar clock
 * (bottom-right of the primary display workArea) without clipping off-screen.
 */
function computeClockBonkTarget(workArea, winWidth, winHeight) {
  const x = Math.round(workArea.x + workArea.width - winWidth - 8);
  const y = Math.round(workArea.y + workArea.height - winHeight + 18);
  return { x, y };
}

function computeAppEscortTarget(workArea, winWidth, winHeight) {
  const x = Math.round(workArea.x + workArea.width * 0.5 - winWidth / 2);
  const y = Math.round(workArea.y + workArea.height - winHeight + 10);
  return { x, y };
}

function computeEdgePeekTarget(workArea, winWidth, winHeight, side = 'right', curY = null) {
  const yBase = typeof curY === 'number' ? curY : workArea.y + workArea.height * 0.45 - winHeight / 2;
  const y = Math.round(Math.max(workArea.y + 10, Math.min(yBase, workArea.y + workArea.height - winHeight + 10)));
  const x = side === 'left'
    ? Math.round(workArea.x - winWidth * 0.36)
    : Math.round(workArea.x + workArea.width - winWidth * 0.64);
  return { x, y, side };
}

function interpolatePath(from, to, steps = 18) {
  const points = [];
  const total = Math.max(4, steps);
  for (let i = 1; i <= total; i++) {
    const t = i / total;
    // Ease-in-out cubic with tiny playful hop arc
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const arc = Math.sin(t * Math.PI) * -28;
    points.push({
      x: Math.round(from.x + (to.x - from.x) * ease),
      y: Math.round(from.y + (to.y - from.y) * ease + arc)
    });
  }
  return points;
}

function shouldRunMischief(level, kind = 'clock_bonk') {
  const lv = normalizeMischiefLevel(level);
  if (lv === 'off') return false;
  if (lv === 'chaos') return true;
  // Playful mode runs all signature actions except unprompted chaotic idle pranks
  return kind !== 'random_wander';
}

module.exports = {
  MISCHIEF_LEVELS,
  normalizeMischiefLevel,
  getCheekyTimeComment,
  computeClockBonkTarget,
  computeAppEscortTarget,
  computeEdgePeekTarget,
  interpolatePath,
  shouldRunMischief
};
