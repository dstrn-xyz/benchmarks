/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

import { loadImage, registerFont } from 'canvas';
import { ChartJSNodeCanvas } from 'chartjs-node-canvas';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  colors,
  clr,
  selectSingle,
  selectMultiple
} from '../src/lib/cli_menu.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const comparisonsDir = path.join(projectRoot, 'outputs', 'comparisons');
const graphsDir = path.join(projectRoot, 'outputs', 'graphs');
const imagesDir = path.join(projectRoot, 'assets', 'images');
const fontsDir = path.join(projectRoot, 'assets', 'fonts');

if (!fs.existsSync(graphsDir)) fs.mkdirSync(graphsDir, { recursive: true });
if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir, { recursive: true });

const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_');

function parseComparisonFile(filePath, target, mode) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!data.server || !data.runId) return null;

    const targetData = data[target];
    if (!targetData || targetData.mode !== target) return null;

    const source = mode === 'non_pipelined' ? targetData.nonPipelined : targetData.pipelined;
    if (!source) return null;

    const expectedPipelining = mode === 'non_pipelined' ? 1 : 10;
    if (source.pipelining !== expectedPipelining) return null;
    if (source.validation?.closedLoop?.ok !== true) return null;

    const reqPerSec = source.requests?.average || 0;
    if (!reqPerSec) return null;

    if (!data.load) return null;
    const { concurrency, threads, warmupSec, durationSec } = data.load;
    if ([concurrency, threads, warmupSec, durationSec].some(v => !Number.isFinite(v))) return null;
    const loadKey = JSON.stringify({ concurrency, threads, warmupSec, durationSec });

    return {
      id: data.server,
      name: data.server,
      reqPerSec,
      avgMs: source.latency?.average ?? null,
      p99Ms: source.latency?.p99 ?? null,
      p95Ms: source.latency?.p95 ?? null,
      rss: source.memory?.rss || 0,
      runId: data.runId,
      loadKey,
    };
  } catch {
    return null;
  }
}

function loadItems(target = 'json', mode = 'pipelined', runId = null) {
  if (!fs.existsSync(comparisonsDir)) {
    return null;
  }

  const files = fs.readdirSync(comparisonsDir).filter(f => f.endsWith('.json'));
  if (files.length === 0) return null;

  const results = [];
  let skipped = 0;
  for (const file of files) {
    const item = parseComparisonFile(path.join(comparisonsDir, file), target, mode);
    if (item) results.push(item);
    else skipped++;
  }

  if (skipped > 0) {
    console.warn(`  ${clr(colors.content_d, 'skipped')} ${skipped} ${clr(colors.content_d, 'file(s) without matching run-stamped')} ${target} ${clr(colors.content_d, 'mode data in')} ${comparisonsDir}`);
  }

  if (results.length === 0) return null;

  const groups = new Map();
  for (const item of results) {
    const key = `${item.runId}|${item.loadKey}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  if (runId) {
    const wanted = results.filter(item => item.runId === runId);
    if (wanted.length === 0) {
      throw new Error(`no comparison results for run ${runId} in ${comparisonsDir}`);
    }
    const wantedLoadKeys = new Set(wanted.map(item => item.loadKey));
    if (wantedLoadKeys.size > 1) {
      throw new Error(`run ${runId} has multiple load configurations in ${comparisonsDir}; rerun comparison`);
    }
    return wanted.sort((a, b) => b.reqPerSec - a.reqPerSec);
  }

  if (groups.size > 1) {
    const runs = [...groups.keys()].join(', ');
    throw new Error(`comparison results mix multiple runs or configurations (${runs}); rerun comparison or pass --run=<runId>`);
  }

  return results.sort((a, b) => b.reqPerSec - a.reqPerSec);
}

function buildMenuEntries(items) {
  return items.map(item => ({
    id: item.id,
    label: getDisplayName(item.id),
    available: true
  }));
}

function filterBySelection(items, ids) {
  if (!ids || ids.length === 0) return items;
  const set = new Set(ids);
  return items.filter(item => set.has(item.id));
}

const labelRename = {
  'node-http': 'node.js',
  'h3-router': 'h3.js',
  'next': 'next.js',
  'uws': 'uwebsockets',
};

function getDisplayName(name) {
  if (labelRename[name.toLowerCase()]) return labelRename[name.toLowerCase()];
  return name.toLowerCase();
}

const FONT = {
  light: 'Outfit Light',
  regular: 'Outfit Regular',
  medium: 'Outfit Medium',
  semibold: 'Outfit SemiBold',
  bold: 'Outfit Bold',
  black: 'Outfit Black',
};

const fontFiles = {
  [FONT.light]: 'Outfit-Light.ttf',
  [FONT.regular]: 'Outfit-Regular.ttf',
  [FONT.medium]: 'Outfit-Medium.ttf',
  [FONT.semibold]: 'Outfit-SemiBold.ttf',
  [FONT.bold]: 'Outfit-Bold.ttf',
  [FONT.black]: 'Outfit-Black.ttf',
};

let fontsRegistered = false;
function registerFonts() {
  if (fontsRegistered) return;
  for (const [family, file] of Object.entries(fontFiles)) {
    const p = path.join(fontsDir, file);
    if (fs.existsSync(p)) {
      registerFont(p, { family });
    } else {
      console.warn(`  ${clr(colors.content_d, 'font missing, falling back to system sans:')} ${file}`);
    }
  }
  fontsRegistered = true;
}
registerFonts();

const font = (family, size) => `${size}px "${family}"`;

const palette = {
  bg: '#0d0d0d',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(211, 172, 95, 0.35)',
  accent: '#d3ac5f',
  accentFaint: 'rgba(211, 172, 95, 0.14)',
  title: '#e8e8e8',
  subtitle: '#9a9a9a',
  textDim: '#6b6b6b',
  muted1: '#8c8c8c',
  muted2: '#6f6f6f',
  grid: 'rgba(255, 255, 255, 0.06)',
};

const mutedRotation = ['#8c8c8c', '#6f6f6f', '#8a8a8a', '#5c5c5c', '#7a7a7a', '#666666'];

function isHome(name) {
  return name.toLowerCase().includes('dframework') || name.toLowerCase().includes('dstrn');
}

function getSeriesColor(name, index) {
  if (isHome(name)) return palette.accent;
  return mutedRotation[index % mutedRotation.length];
}

function getIconChar(name) {
  if (isHome(name)) return 'D';
  return name.charAt(0).toUpperCase();
}

const size = { width: 1080, height: 1440 };
const dpr = 2;
const CANVAS_W = size.width * dpr;
const CANVAS_H = size.height * dpr;

const chartJSNodeCanvas = new ChartJSNodeCanvas({
  width: CANVAS_W,
  height: CANVAS_H,
  backgroundColour: 'transparent',
});

function formatVal(v) {
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(1) + 'm';
  if (v >= 1_000) return (v / 1_000).toFixed(1) + 'k';
  return v.toFixed(0);
}

function formatBytesShort(n) {
  const num = Number(n) || 0;
  const val = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (val < 1024) return sign + val.toFixed(0) + ' B';
  if (val >= 1024 * 1024) return sign + (val / (1024 * 1024)).toFixed(0) + ' MB';
  if (val >= 1024) return sign + (val / 1024).toFixed(0) + ' KB';
  return sign + val.toFixed(0) + ' B';
}

function resolveCliOptions() {
  const args = process.argv.slice(2);
  const getArg = (prefix) => {
    const item = args.find(a => a.startsWith(prefix));
    return item ? item.slice(prefix.length) : null;
  };

  if (getArg('--target=') === '') throw new Error('unknown --target value: ');
  if (getArg('--mode=') === '' || getArg('--pipelining=') === '') throw new Error('unknown --mode value: ');

  let target = getArg('--target=')?.toLowerCase() || null;
  if (!target) {
    if (args.includes('--ssr')) target = 'ssr';
    else if (args.includes('--json')) target = 'json';
  }
  if (target && target !== 'json' && target !== 'ssr') {
    throw new Error(`unknown --target value: ${target}`);
  }

  let mode = null;
  const modeVal = getArg('--mode=') || getArg('--pipelining=');
  if (modeVal) {
    const val = modeVal.toLowerCase();
    if (val === 'non_pipelined' || val === 'non-pipelined' || val === 'nonpipelined' || val === '1') {
      mode = 'non_pipelined';
    } else if (val === 'pipelined' || val === '10') {
      mode = 'pipelined';
    } else {
      throw new Error(`unknown --mode value: ${modeVal}`);
    }
  } else if (args.includes('--non-pipelined') || args.includes('--non_pipelined')) {
    mode = 'non_pipelined';
  } else if (args.includes('--pipelined')) {
    mode = 'pipelined';
  }

  const fwArg = getArg('--frameworks=');
  const frameworks = fwArg ? fwArg.split(',').map(s => s.trim()).filter(Boolean) : null;
  const runId = getArg('--run=') || null;

  return { target, mode, frameworks, runId };
}

function roundedRectPath(ctx, bounds, r) {
  const [x, y, w, h] = bounds;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

let noisePattern = null;
function getNoisePattern(ctx) {
  if (noisePattern) return noisePattern;
  const tile = 180;
  const noiseCanvas = new (ctx.canvas.constructor)(tile, tile);
  const nctx = noiseCanvas.getContext('2d');
  const imgData = nctx.createImageData(tile, tile);
  for (let i = 0; i < imgData.data.length; i += 4) {
    const v = Math.floor(Math.random() * 255);
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 26;
  }
  nctx.putImageData(imgData, 0, 0);
  noisePattern = ctx.createPattern(noiseCanvas, 'repeat');
  return noisePattern;
}

function barGradient(ctx, colorStops, direction) {
  const { chartArea } = ctx.chart;
  if (!chartArea) return colorStops[colorStops.length - 1][1];
  const { ctx: c2d } = ctx.chart;
  const gradient = direction === 'vertical'
    ? c2d.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
    : c2d.createLinearGradient(chartArea.left, 0, chartArea.right, 0);
  colorStops.forEach(([stop, color]) => gradient.addColorStop(stop, color));
  return gradient;
}

const MARGIN = 84;
const RADIUS = 96;

function drawFrame(ctx, width, height) {
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  const panelX = MARGIN;
  const panelY = MARGIN;
  const panelW = width - MARGIN * 2;
  const panelH = height - MARGIN * 2;
  const panel = [panelX, panelY, panelW, panelH];

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 90;
  ctx.shadowOffsetY = 36;
  roundedRectPath(ctx, panel, RADIUS);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, panel, RADIUS);
  ctx.save();
  ctx.clip();

  ctx.fillStyle = palette.bg;
  ctx.fillRect(panelX, panelY, panelW, panelH);

  const glowX = panelX + panelW * 0.02;
  const glowY = panelY + panelH * 1.02;
  const glowR = panelW * 0.85;
  const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, glowR);
  glow.addColorStop(0, 'rgba(184, 130, 50, 0.55)');
  glow.addColorStop(0.25, 'rgba(160, 108, 35, 0.30)');
  glow.addColorStop(0.55, 'rgba(100, 65, 15, 0.12)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(panelX, panelY, panelW, panelH);

  ctx.save();
  ctx.translate(glowX, glowY);
  const ringColors = [
    'rgba(211,172,95,0.45)',
    'rgba(211,172,95,0.28)',
    'rgba(184,149,79,0.18)',
    'rgba(184,149,79,0.11)',
  ];
  ringColors.forEach((color, i) => {
    ctx.beginPath();
    ctx.arc(0, 0, (i + 1) * (panelW * 0.11), 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = getNoisePattern(ctx);
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = getNoisePattern(ctx);
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.restore();

  ctx.restore();

  roundedRectPath(ctx, panel, RADIUS);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  const edgeHighlight = ctx.createLinearGradient(panelX, panelY, panelX + panelW, panelY);
  edgeHighlight.addColorStop(0, 'rgba(255,255,255,0)');
  edgeHighlight.addColorStop(0.5, 'rgba(255,238,210,0.35)');
  edgeHighlight.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.moveTo(panelX + RADIUS, panelY + 1.5);
  ctx.lineTo(panelX + panelW - RADIUS, panelY + 1.5);
  ctx.strokeStyle = edgeHighlight;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  return { panelX, panelY, panelW, panelH };
}

const HEADER_BLOCK_HEIGHT = 500;

function drawHeader(ctx, panel, target = 'json', mode = 'pipelined') {
  const { panelX, panelY, panelW } = panel;
  const cx = panelX + panelW / 2;

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.font = font(FONT.bold, 42);
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'left';
  ctx.fillText('dframework', panelX + 76, panelY + 90);
  const wordmarkW = ctx.measureText('dframework').width;
  ctx.font = font(FONT.medium, 36);
  ctx.fillStyle = palette.textDim;
  ctx.fillText('benchmarks', panelX + 76 + wordmarkW + 20, panelY + 90);
  ctx.restore();

  const title = target === 'ssr'
    ? 'ssr templating comparison'
    : 'router frameworks comparison';

  ctx.save();
  ctx.font = font(FONT.black, 92);
  ctx.fillStyle = palette.title;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(title, cx, panelY + 296);
  ctx.restore();

  const subText = mode === 'pipelined'
    ? 'total pipelined requests handled every second (10 req/conn). higher is better.'
    : 'total non pipelined requests handled every second (1 req/conn). higher is better.';

  ctx.save();
  ctx.font = font(FONT.light, 48);
  ctx.fillStyle = palette.subtitle;
  ctx.textAlign = 'center';
  ctx.fillText(subText, cx, panelY + 368);
  ctx.restore();
}

function drawFooter(ctx, panel) {
  const { panelX, panelY, panelW, panelH } = panel;
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.font = font(FONT.medium, 36);

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.muted2;
  ctx.fillText('framework.dstrn.xyz', panelX + panelW - 76, panelY + panelH - 64);
  ctx.restore();
}

async function loadItemIcon(itemId) {
  const slug = slugify(itemId);
  const possibleNames = [...new Set([slug, slug.replace('_router', ''), slug.replace('_http', ''), slug.split('_')[0]])];
  for (const p of possibleNames) {
    if (!p) continue;
    const imgPath = path.join(imagesDir, `${p}.png`);
    if (!fs.existsSync(imgPath)) continue;
    try {
      return await loadImage(imgPath);
    } catch {
      return null;
    }
  }
  return null;
}

async function renderGraph(items, target = 'json', mode = 'pipelined') {
  const loadedIcons = {};
  for (const item of items) {
    const icon = await loadItemIcon(item.id);
    if (icon) loadedIcons[item.id] = icon;
  }

  const labels = items.map(i => getDisplayName(i.id));
  const dataset = [{
    label: 'requests per second',
    data: items.map(i => i.reqPerSec),
    backgroundColor: (ctx) => {
      const item = items[ctx.dataIndex];
      return isHome(item.id)
        ? barGradient(ctx, [[0, '#6b4d1f'], [0.5, palette.accent], [1, '#e3b169']], 'horizontal')
        : barGradient(ctx, [[0, 'rgba(255,255,255,0.05)'], [1, 'rgba(255,255,255,0.16)']], 'horizontal');
    },
    borderColor: (ctx) => (isHome(items[ctx.dataIndex].id) ? 'rgba(227,177,105,0.55)' : 'rgba(255,255,255,0.14)'),
    borderWidth: 1.5,
    borderRadius: 64,
    barThickness: 128,
  }];

  let panelRef = null;

  const configuration = {
    type: 'bar',
    data: { labels, datasets: dataset },
    plugins: [{
      id: 'dframework_chrome',
      beforeDraw: (chart) => {
        panelRef = drawFrame(chart.ctx, chart.width, chart.height);
      },
      afterDraw: (chart) => {
        drawHeader(chart.ctx, panelRef, target, mode);
        drawFooter(chart.ctx, panelRef);
      },
      afterDatasetsDraw: (chart) => {
        const { ctx } = chart;
        const meta = chart.getDatasetMeta(dataset.length - 1);

        meta.data.forEach((bar, index) => {
          const item = items[index];
          const name = item.id;
          const displayName = getDisplayName(name);
          const home = isHome(name);
          const color = getSeriesColor(name, index);

          ctx.save();
          const iconX = bar.base - 220;
          const iconY = bar.y - 35;

          ctx.fillStyle = home ? 'rgba(211,172,95,0.55)' : 'rgba(255,255,255,0.22)';
          ctx.font = font(FONT.bold, 32);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';

          const img = loadedIcons[name];
          if (img) {
            const maxDim = 110;
            const scale = Math.min(maxDim / img.width, maxDim / img.height);
            const w = img.width * scale;
            const h = img.height * scale;
            ctx.drawImage(img, iconX - w / 2, iconY - h / 2, w, h);
          } else {
            ctx.beginPath();
            ctx.arc(iconX, iconY, 52, 0, Math.PI * 2);
            ctx.fillStyle = home ? palette.accentFaint : 'rgba(255,255,255,0.05)';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = home ? palette.borderStrong : palette.border;
            ctx.stroke();

            ctx.fillStyle = color;
            ctx.font = font(FONT.bold, 60);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(getIconChar(name), iconX, iconY + 2);
          }

          const valueBaselineY = bar.y + 18;

          ctx.fillStyle = home ? palette.accent : palette.muted1;
          ctx.font = font(home ? FONT.bold : FONT.medium, home ? 38 : 36);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(displayName, iconX, iconY + 92);

          ctx.fillStyle = home ? palette.accent : palette.subtitle;
          ctx.font = font(FONT.bold, home ? 80 : 64);
          ctx.textAlign = 'left';
          ctx.fillText(formatVal(dataset[0].data[index]), bar.x + 40, valueBaselineY);

          ctx.fillStyle = home ? 'rgba(211,172,95,0.55)' : palette.textDim;
          ctx.font = font(home ? FONT.medium : FONT.regular, 30);
          ctx.textAlign = 'left';
          ctx.fillText('rss ' + formatBytesShort(item.rss), bar.x + 40, valueBaselineY + 38);

          ctx.restore();
        });
      },
    }],
    options: {
      devicePixelRatio: 1,
      indexAxis: 'y',
      responsive: false,
      maintainAspectRatio: false,
      plugins: {
        title: { display: false },
        subtitle: { display: false },
        legend: { display: false },
        tooltip: { enabled: false },
      },
      scales: {
        y: { display: false },
        x: {
          grid: { display: false },
          ticks: { display: false },
        },
      },
      layout: {
        padding: {
          left: 450 + MARGIN,
          right: 350 + MARGIN,
          top: HEADER_BLOCK_HEIGHT + MARGIN,
          bottom: 260 + MARGIN,
        },
      },
    },
  };

  const image = await chartJSNodeCanvas.renderToBuffer(configuration);
  const throughputTag = formatVal(items[0].reqPerSec).replace(/[^a-z0-9]/gi, '');
  const filename = `comparison_${target}_${mode}_${throughputTag}.png`;
  fs.writeFileSync(path.join(graphsDir, filename), image);
  console.log(`  ${clr(colors.content_d, 'graph saved to')} ${clr(colors.content, path.join(graphsDir, filename))}\n`);
}

async function main() {
  const cliOpts = resolveCliOptions();
  let target = cliOpts.target;
  let mode = cliOpts.mode;

  if (!target) {
    target = await selectSingle({
      title: 'benchmark target',
      items: [
        { id: 'json', label: 'json', note: 'raw json throughput (/json)' },
        { id: 'ssr', label: 'ssr', note: 'ssr templating throughput (/ssr)' }
      ]
    });
    if (!target) return;
  }

  if (!mode) {
    mode = await selectSingle({
      title: 'pipelining mode',
      items: [
        { id: 'pipelined', label: 'pipelined', note: '10 requests per connection' },
        { id: 'non_pipelined', label: 'non pipelined', note: '1 request per connection' }
      ]
    });
    if (!mode) return;
  }

  const items = loadItems(target, mode, cliOpts.runId);
  if (!items) {
    console.log(`\n  ${clr(colors.content_d, 'no comparison results found for')} ${clr(colors.content, target)} ${clr(colors.content_d, 'at')} ${clr(colors.content, comparisonsDir)}`);
    console.log(`  ${clr(colors.content_d, 'run comparison first:')} ${clr(colors.content, 'npm run compare')}\n`);
    process.exit(1);
  }

  const entries = buildMenuEntries(items);
  const fromArgs = cliOpts.frameworks;

  let selectedIds;
  if (fromArgs) {
    const valid = new Set(items.map(i => i.id));
    const filtered = fromArgs.filter(id => valid.has(id));
    if (filtered.length === 0) {
      console.log(`\n  ${clr(colors.content_d, 'no matching frameworks from')} ${clr(colors.content, '--frameworks=' + fromArgs.join(','))}\n`);
      process.exit(1);
    }
    selectedIds = filtered;
    console.log(`\n  ${clr(colors.content_d, 'selected from')} ${clr(colors.content, '--frameworks')}: ${selectedIds.map(id => getDisplayName(id)).join(', ')}`);
  } else {
    selectedIds = await selectMultiple({
      title: 'framework selection',
      items: entries
    });
    if (!selectedIds || selectedIds.length === 0) {
      console.log(`\n  ${clr(colors.content_d, 'selection cancelled')}\n`);
      return;
    }
  }

  const filtered = filterBySelection(items, selectedIds);
  if (filtered.length === 0) {
    console.log(`\n  ${clr(colors.content_d, 'no frameworks to graph')}\n`);
    return;
  }

  await renderGraph(filtered, target, mode);
}

main().catch(err => {
  console.error(`  ${clr(colors.content_d, 'graph failed:')} ${err.message}`);
  process.exit(1);
});