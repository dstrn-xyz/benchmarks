/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import readline from 'readline';

export const backgrounds = {
  black: '\x1b[40m',
  red: '\x1b[41m',
  green: '\x1b[42m',
  yellow: '\x1b[43m',
  blue: '\x1b[44m',
  magenta: '\x1b[45m',
  cyan: '\x1b[46m',
  white: '\x1b[47m',
  orange: '\x1b[48;5;208m',
  accent: '\x1b[48;2;211;172;95m',
  content_d: '\x1b[48;2;100;100;100m',
  content: '\x1b[48;2;200;200;200m',
  reset: '\x1b[49m'
};

export const styles = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  italic: '\x1b[3m',
  underline: '\x1b[4m',
  inverse: '\x1b[7m'
};

export const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  black: '\x1b[30m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  orange: '\x1b[38;5;208m',
  accent: '\x1b[38;2;211;172;95m',
  content_d: '\x1b[38;2;100;100;100m',
  content: '\x1b[38;2;200;200;200m'
};

export const clr = (color, text) => `${color}${text}${colors.reset}`;

export function renderAsciiBanner({ badge = 'BENCHMARK', title = '', config = '', note = '' }) {
  const noteLine = note
    ? ` ⠀${colors.accent}⠈⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}       ${colors.content_d}${note}${colors.reset}\n`
    : ` ⠀${colors.accent}⠈⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}\n`;

  return `
⠀⠀⠀⠀⠀⠀⠀⠀ ${colors.accent}⢀⡤⠚⠁⠉⠲⣄ ${colors.reset}
 ⠀⠀⠀⠀⠀⠀⠀ ${colors.accent}⣿⣶⣄⠀⢀⡴⠚⢹${colors.reset}       
 ⠀⠀${colors.accent}⣠⣴⣶⣶⣤⡴⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}       ${colors.accent}${styles.bold}dframework${styles.reset}${colors.reset}                                        ${colors.content_d}elegant by default${colors.reset}
 ${colors.accent}⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⢀⡴⠚⠁${colors.reset}       ${colors.content_d}────────────────────────────────────────────────────────────────────${colors.reset}
 ${colors.accent}⣿⣿⣿⣿⡿⠻⣿⣿⣿⡿⠛⠉⠙⠶⣀⠀${colors.reset}       ${backgrounds.accent}${colors.white} ${badge} ${backgrounds.reset}${colors.reset}    ${colors.content}${styles.bold}${title}${styles.reset}${colors.reset}
 ${colors.accent}⣿⣿⣿⣿⣇⠀⠀ ⣿⣶⣄⠀⢀⣤⠚⢻${colors.reset}       ${backgrounds.content_d}${colors.white} CONFIG ${backgrounds.reset}${colors.reset}       ${colors.content}${config}${colors.reset}
 ${colors.accent}⠘⣿⣿⣿⣿⣷⣄ ⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}       ${colors.content_d}────────────────────────────────────────────────────────────────────${colors.reset}
${noteLine} ⠀⠀⠀⠀${colors.accent}⠉⠻⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}
 ⠀⠀⠀⠀⠀⠀⠀⠀${colors.accent}⠙⠿⣿⣿⢀⡤⠒⠉${colors.reset}
`;
}

export function renderTextBanner(title) {
  return `\n  ${colors.accent}${title}${colors.reset}\n  ${colors.content_d}────────────────────────────────────────────────────────────────────${colors.reset}\n`;
}

function renderMenuBanner(title, controls) {
  return `
⠀⠀⠀⠀⠀⠀⠀⠀ ${colors.accent}⢀⡤⠚⠁⠉⠲⣄ ${colors.reset}
 ⠀⠀⠀⠀⠀⠀⠀ ${colors.accent}⣿⣶⣄⠀⢀⡴⠚⢹${colors.reset}       
 ⠀⠀${colors.accent}⣠⣴⣶⣶⣤⡴⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}       ${colors.accent}${styles.bold}dframework${styles.reset}${colors.reset}                                        ${colors.content_d}elegant by default${colors.reset}
 ${colors.accent}⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⢀⡴⠚⠁${colors.reset}       ${colors.content_d}────────────────────────────────────────────────────────────────────${colors.reset}
 ${colors.accent}⣿⣿⣿⣿⡿⠻⣿⣿⣿⡿⠛⠉⠙⠶⣀⠀${colors.reset}       ${backgrounds.accent}${colors.white} SELECT ${backgrounds.reset}${colors.reset}       ${colors.content}${styles.bold}${title}${styles.reset}${colors.reset}
 ${colors.accent}⣿⣿⣿⣿⣇⠀⠀ ⣿⣶⣄⠀⢀⣤⠚⢻${colors.reset}       ${backgrounds.content_d}${colors.white} CONTROLS ${backgrounds.reset}${colors.reset}     ${controls}
 ${colors.accent}⠘⣿⣿⣿⣿⣷⣄ ⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}       ${colors.content_d}────────────────────────────────────────────────────────────────────${colors.reset}
 ⠀${colors.accent}⠈⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}       ${colors.content_d}arrow keys or j/k to navigate${colors.reset}
 ⠀⠀⠀⠀${colors.accent}⠉⠻⣿⣿⣿⣿⣿⣿⠀⠀⠀⢹${colors.reset}
 ⠀⠀⠀⠀⠀⠀⠀⠀${colors.accent}⠙⠿⣿⣿⢀⡤⠒⠉${colors.reset}
`;
}

export async function selectSingle({ title, items, defaultIndex = 0 }) {
  if (!items || items.length === 0) return null;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return items[defaultIndex]?.id || items[0].id;
  }

  process.stdin.setRawMode(true);
  readline.emitKeypressEvents(process.stdin);
  process.stdin.resume();

  let cursorIdx = Math.max(0, Math.min(defaultIndex, items.length - 1));
  let prevLineCount = 0;

  const controls = `${colors.content_d}enter / space${colors.reset} select`;
  const maxLabelLen = Math.max(...items.map(e => e.label.length));

  const draw = () => {
    const lines = [renderMenuBanner(title, controls)];
    items.forEach((item, i) => {
      const isCur = i === cursorIdx;
      const pointer = isCur ? `${colors.accent}●${colors.reset}` : ' ';
      const checkBadge = isCur
        ? `${backgrounds.accent}${colors.white} ON ${backgrounds.reset}`
        : `${backgrounds.content_d}${colors.white} OFF ${backgrounds.reset}`;
      const nameColor = isCur ? `${colors.accent}${styles.bold}` : colors.content;
      const namePad = item.label.padEnd(maxLabelLen);
      const noteStr = item.note ? `  ${colors.content_d}${item.note}${colors.reset}` : '';
      lines.push(`  ${pointer} ${checkBadge} ${nameColor}${namePad}${colors.reset}${noteStr}`);
    });
    lines.push('');
    lines.push(`  ${backgrounds.accent}${colors.white} 1 SELECTED ${backgrounds.reset}  ${colors.content_d}press enter to confirm${colors.reset}`);
    return lines.join('\n');
  };

  const render = () => {
    const rendered = draw();
    const lines = rendered.split('\n');
    if (prevLineCount > 0) {
      process.stdout.write(`\x1b[${prevLineCount}A`);
    }
    for (const line of lines) {
      process.stdout.write(`\x1b[2K\r${line}\n`);
    }
    prevLineCount = lines.length;
  };

  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
  }

  render();

  return new Promise((resolve) => {
    const onKeypress = (_str, key) => {
      if (!key) return;

      if (key.name === 'up' || key.name === 'k') {
        cursorIdx = (cursorIdx - 1 + items.length) % items.length;
      } else if (key.name === 'down' || key.name === 'j') {
        cursorIdx = (cursorIdx + 1) % items.length;
      } else if (key.name === 'return' || key.name === 'enter' || key.name === 'space') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener('keypress', onKeypress);
        process.stdout.write('\n');
        resolve(items[cursorIdx].id);
        return;
      } else if (key.name === 'escape' || (key.ctrl && key.name === 'c')) {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener('keypress', onKeypress);
        process.exit(0);
      }

      render();
    };

    process.stdin.on('keypress', onKeypress);
  });
}

export async function selectMultiple({ title, items, initialSelected = null }) {
  if (!items || items.length === 0) return [];

  const availableIndices = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.installed !== false && item.available !== false)
    .map(({ idx }) => idx);

  const selected = new Set();
  if (Array.isArray(initialSelected)) {
    items.forEach((item, idx) => {
      if (initialSelected.includes(item.id)) selected.add(idx);
    });
  } else {
    availableIndices.forEach(idx => selected.add(idx));
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return Array.from(selected).sort().map(i => items[i].id);
  }

  process.stdin.setRawMode(true);
  readline.emitKeypressEvents(process.stdin);
  process.stdin.resume();

  let cursorIdx = 0;
  let prevLineCount = 0;

  const controls = `${colors.content_d}space${colors.reset} toggle  ${colors.content_d}enter${colors.reset} confirm  ${colors.content_d}a${colors.reset} all  ${colors.content_d}n${colors.reset} none`;
  const maxLabelLen = Math.max(...items.map(e => e.label.length));

  const draw = () => {
    const lines = [renderMenuBanner(title, controls)];
    items.forEach((item, i) => {
      const isCur = i === cursorIdx;
      const isSel = selected.has(i);
      const isInstalled = item.installed !== false;
      const isAvailable = item.available !== false;
      const pointer = isCur ? `${colors.accent}●${colors.reset}` : ' ';
      const checkBadge = isSel
        ? `${backgrounds.accent}${colors.white} ON ${backgrounds.reset}`
        : `${backgrounds.content_d}${colors.white} OFF ${backgrounds.reset}`;
      let nameColor = colors.content_d;
      if (isCur) {
        nameColor = `${colors.accent}${styles.bold}`;
      } else if (isSel || (isInstalled && isAvailable)) {
        nameColor = colors.content;
      }
      const namePad = item.label.padEnd(maxLabelLen);

      let statusBadge = '';
      if (!isInstalled) {
        statusBadge = ` ${backgrounds.red}${colors.white} NOT INSTALLED ${backgrounds.reset}`;
      } else if (!isAvailable) {
        statusBadge = ` ${backgrounds.content_d}${colors.white} NO DATA ${backgrounds.reset}`;
      }

      lines.push(`  ${pointer} ${checkBadge} ${nameColor}${namePad}${colors.reset}${statusBadge}`);
    });

    lines.push('');
    const atLeastOne = selected.size > 0;
    const countBadge = atLeastOne
      ? `${backgrounds.accent}${colors.white} ${selected.size} SELECTED ${backgrounds.reset}`
      : `${backgrounds.content_d}${colors.white} 0 SELECTED ${backgrounds.reset}`;
    const hint = atLeastOne
      ? `${colors.content_d}press enter to confirm${colors.reset}`
      : `${colors.content_d}select at least one framework to continue${colors.reset}`;
    lines.push(`  ${countBadge}  ${hint}\n`);

    return lines.join('\n');
  };

  const render = () => {
    const rendered = draw();
    const lines = rendered.split('\n');
    if (prevLineCount > 0) {
      process.stdout.write(`\x1b[${prevLineCount}A`);
    }
    for (const line of lines) {
      process.stdout.write(`\x1b[2K\r${line}\n`);
    }
    prevLineCount = lines.length;
  };

  if (process.stdout.isTTY) {
    process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
  }

  render();

  return new Promise((resolve) => {
    const onKeypress = (_str, key) => {
      if (!key) return;

      if (key.name === 'up' || key.name === 'k') {
        cursorIdx = (cursorIdx - 1 + items.length) % items.length;
      } else if (key.name === 'down' || key.name === 'j') {
        cursorIdx = (cursorIdx + 1) % items.length;
      } else if (key.name === 'space') {
        const item = items[cursorIdx];
        if (item.installed !== false && item.available !== false) {
          if (selected.has(cursorIdx)) selected.delete(cursorIdx);
          else selected.add(cursorIdx);
        }
      } else if (key.name === 'a') {
        availableIndices.forEach(idx => selected.add(idx));
      } else if (key.name === 'n') {
        selected.clear();
      } else if (key.name === 'return' || key.name === 'enter') {
        if (selected.size > 0) {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.unref();
          process.stdin.removeListener('keypress', onKeypress);
          resolve(Array.from(selected).sort().map(i => items[i].id));
          return;
        }
      } else if (key.name === 'escape' || (key.ctrl && key.name === 'c')) {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.unref();
        process.stdin.removeListener('keypress', onKeypress);
        process.exit(0);
      }

      render();
    };

    process.stdin.on('keypress', onKeypress);
  });
}