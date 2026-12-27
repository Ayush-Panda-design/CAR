import { createCanvas, createTextureArray } from './proceduralTextures.js';

/**
 * Paints made-up adverts into a texture array. Wide ads are drawn at 2:1 and tall ads at
 * 1:2, then squeezed into square layers. The last layer is a news ticker.
 */

const SIZE = 512;
const TICKER_ROWS = 8;
const DISPLAY = "'Arial Black', 'Segoe UI Black', Impact, sans-serif";
const TEXT = "'Segoe UI', Arial, sans-serif";

const wideAds = [
  { colors: ['#ff3d6e', '#ff9a3d'], title: 'FIZZWICK', line: 'The soda that argues back', art: 'bubbles', ink: '#fff' },
  { colors: ['#0b1e5b', '#19b5d8'], title: 'QUILLO AIR', line: 'Now boarding: basically everyone', art: 'rays', ink: '#fff' },
  { colors: ['#ffd91a', '#ffb300'], title: 'BIG CAB', line: 'The musical. It never turns on its light.', art: 'checks', ink: '#141414' },
  { colors: ['#17003a', '#7a1fff'], title: 'NOVAKICK', line: 'Shoes for running late', art: 'stripes', ink: '#c8ff3d' },
  { colors: ['#00695c', '#4ddb9e'], title: 'BLORBO BAGELS', line: 'Everything, on everything', art: 'rings', ink: '#fff7d6' },
  { colors: ['#e8e2d6', '#ffffff'], title: 'SNORFLE', line: 'Mattresses for a city that should', art: 'waves', ink: '#2b3a8c' },
  { colors: ['#2a0a12', '#d3122f'], title: 'DUSKLINE 99.9', line: 'Radio after dark', art: 'bars', ink: '#ffe9d1' },
  { colors: ['#003a2b', '#0fae5a'], title: 'PIGEON BANK', line: 'We are everywhere anyway', art: 'dots', ink: '#ffffff' },
];

const tallAds = [
  { colors: ['#ff0f7b', '#f89b29'], title: 'HOOPLA', line: 'Live nightly', art: 'rays', ink: '#fff' },
  { colors: ['#03045e', '#00b4d8'], title: 'GLIMMR', line: 'Phone. Bigger again.', art: 'rings', ink: '#fff' },
  { colors: ['#111111', '#444444'], title: 'VELD', line: 'Coats for the subway grate', art: 'stripes', ink: '#f2f2f2' },
  { colors: ['#7bd100', '#fff04a'], title: 'ZEST-O-MAT', line: 'Juice by machine', art: 'bubbles', ink: '#123b00' },
  { colors: ['#3a0ca3', '#f72585'], title: 'TAPWATER', line: 'A new musical', art: 'waves', ink: '#ffffff' },
  { colors: ['#ff5400', '#ffbd00'], title: 'PRETZL', line: 'Knot what you think', art: 'dots', ink: '#3b1000' },
];

const TICKER_TEXT = [
  'LOCAL PIGEON ELECTED TO BOARD', 'BRIDGE STILL WHERE WE LEFT IT', 'PARKING SPOT FOUND, CROWD GATHERS',
  'WEATHER: YES', 'TRAFFIC HEAVY ON ALL OF THEM', 'SCAFFOLD CELEBRATES 20TH YEAR',
  'DIAGONAL AVENUE REFUSES TO EXPLAIN', 'BAGEL PRICES RISE, AS DOES DOUGH',
];

export const WIDE_AD_COUNT = wideAds.length;
export const TALL_AD_COUNT = tallAds.length;

export function createAdTexture(anisotropy) {
  const layers = [
    ...wideAds.map((ad) => paintAd(ad, SIZE * 2, SIZE)),
    ...tallAds.map((ad) => paintAd(ad, SIZE, SIZE * 2)),
    paintTicker(),
  ];
  return createTextureArray(layers, SIZE, anisotropy);
}

function paintAd({ colors, title, line, art, ink }, width, height) {
  const canvas = createCanvas(SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.scale(SIZE / width, SIZE / height);

  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, colors[0]);
  gradient.addColorStop(1, colors[1]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.save();
  artwork[art](context, width, height);
  context.restore();

  context.fillStyle = ink;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const isTall = height > width;
  if (isTall) {
    // Tall ads stack the name vertically, one letter per row.
    const letters = [...title];
    const step = Math.min(110, (height * 0.74) / letters.length);
    context.font = `900 ${step * 1.05}px ${DISPLAY}`;
    letters.forEach((letter, i) => context.fillText(letter, width / 2, height * 0.1 + step * (i + 0.5)));
    fitText(context, line, 700, 54, TEXT, width * 0.88);
    context.fillText(line, width / 2, height * 0.92);
  } else {
    fitText(context, title, 900, 210, DISPLAY, width * 0.86);
    context.fillText(title, width / 2, height * 0.44);
    fitText(context, line, 700, 58, TEXT, width * 0.86);
    context.fillText(line, width / 2, height * 0.77);
  }
  return { color: canvas };
}

function fitText(context, text, weight, size, family, maxWidth) {
  context.font = `${weight} ${size}px ${family}`;
  const width = context.measureText(text).width;
  if (width > maxWidth) context.font = `${weight} ${(size * maxWidth) / width}px ${family}`;
}

const artwork = {
  bubbles(context, width, height) {
    context.fillStyle = 'rgba(255, 255, 255, 0.2)';
    for (let i = 0; i < 26; i += 1) {
      circle(context, (i * 197) % width, (i * 331) % height, 16 + ((i * 47) % 80));
    }
  },
  rays(context, width, height) {
    context.translate(width / 2, height / 2);
    context.fillStyle = 'rgba(255, 255, 255, 0.15)';
    for (let i = 0; i < 14; i += 1) {
      context.rotate((Math.PI * 2) / 14);
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(1300, -130);
      context.lineTo(1300, 130);
      context.fill();
    }
  },
  checks(context, width, height) {
    context.fillStyle = 'rgba(20, 20, 20, 0.92)';
    const size = 40;
    for (let x = 0; x < width / size; x += 1) {
      for (const y of [0, 1]) {
        if ((x + y) % 2 === 0) {
          context.fillRect(x * size, y * size, size, size);
          context.fillRect(x * size, height - (y + 1) * size, size, size);
        }
      }
    }
  },
  stripes(context, width, height) {
    context.fillStyle = 'rgba(255, 255, 255, 0.11)';
    context.transform(1, 0, -0.5, 1, 0, 0);
    for (let x = 0; x < width + height; x += 120) context.fillRect(x, 0, 52, height);
  },
  rings(context, width, height) {
    context.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    context.lineWidth = 26;
    for (let radius = 60; radius < width; radius += 90) {
      context.beginPath();
      context.arc(width * 0.8, height * 0.25, radius, 0, Math.PI * 2);
      context.stroke();
    }
  },
  waves(context, width, height) {
    for (let row = 0; row < 7; row += 1) {
      context.fillStyle = `rgba(90, 110, 240, ${0.05 + row * 0.03})`;
      context.beginPath();
      context.moveTo(0, height);
      for (let x = 0; x <= width; x += 16) {
        context.lineTo(x, height * (0.35 + row * 0.09) + Math.sin(x / 110 + row) * 34);
      }
      context.lineTo(width, height);
      context.fill();
    }
  },
  bars(context, width, height) {
    context.fillStyle = 'rgba(255, 200, 150, 0.2)';
    for (let i = 0; i < 32; i += 1) {
      const size = height * (0.15 + 0.65 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.4)));
      context.fillRect((i * width) / 32, height - size, width / 46, size);
    }
  },
  dots(context, width, height) {
    context.fillStyle = 'rgba(255, 255, 255, 0.17)';
    for (let x = 0; x < width; x += 64) {
      for (let y = 0; y < height; y += 64) circle(context, x + ((y / 64) % 2) * 32, y, 8 + 14 * (y / height));
    }
  },
};

function circle(context, x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

/** Eight strips of text, which the shader joins into one long scrolling line. */
function paintTicker() {
  const canvas = createCanvas(SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const rowHeight = SIZE / TICKER_ROWS;
  context.fillStyle = '#0a0603';
  context.fillRect(0, 0, SIZE, SIZE);
  context.fillStyle = '#ffb52e';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  TICKER_TEXT.forEach((text, row) => {
    fitText(context, text, 900, 40, TEXT, SIZE * 0.9);
    context.fillText(text, SIZE / 2, (row + 0.52) * rowHeight);
  });
  return { color: canvas };
}
