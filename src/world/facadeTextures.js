import { Random } from '../core/utils/random.js';
import { createCanvas, createTextureArray } from './proceduralTextures.js';

/**
 * Paints the facade texture array. Each layer holds 4 x 4 cells, and one cell is one window
 * bay by one floor. Walls are painted in light greys so each building can tint them. The
 * alpha channel marks glass, which the facade shader turns into reflections and lit rooms.
 */

const LAYER_SIZE = 512;
const CELL = LAYER_SIZE / 4;

/** Layer order in the array. The names are used by world.config.js and the building planner. */
export const FACADE_LAYERS = [
  'brownstone', 'brick', 'brickArched', 'deco', 'limestone', 'curtainWall', 'glassFins',
  'storefront', 'lobby', 'blankBrick', 'stone', 'roof',
];

const painters = {
  brownstone(painter) {
    painter.masonry('#dcd3cb', 32, 0.05);
    painter.eachCell((cell) => {
      cell.wall(0, 0, 1, 0.045, '#c5bab0');
      cell.wall(0.18, 0.1, 0.64, 0.09, '#f3ece4');
      cell.shadow(0.18, 0.19, 0.64, 0.03);
      cell.window(0.25, 0.2, 0.5, 0.62, { rows: 2, columns: 1, frame: '#4a4039' });
      cell.wall(0.2, 0.82, 0.6, 0.055, '#f3ece4');
      cell.shadow(0.2, 0.875, 0.6, 0.03);
    });
  },
  brick(painter) {
    painter.bricks();
    painter.eachCell((cell) => {
      cell.wall(0.2, 0.16, 0.6, 0.075, '#e9e2d8');
      cell.window(0.24, 0.235, 0.52, 0.52, { rows: 2, columns: 2, frame: '#f0ebe2' });
      cell.wall(0.2, 0.755, 0.6, 0.05, '#efe8de');
      cell.shadow(0.2, 0.805, 0.6, 0.03);
    });
  },
  brickArched(painter) {
    painter.bricks();
    painter.eachCell((cell) => {
      for (const x of [0.1, 0.54]) {
        cell.arch(x - 0.03, 0.14, 0.42, '#d9cfc3');
        cell.window(x, 0.24, 0.36, 0.5, { rows: 2, columns: 1, frame: '#3d3a38', arched: true });
        cell.wall(x - 0.03, 0.74, 0.42, 0.045, '#ebe3d8');
      }
      cell.wall(0, 0.93, 1, 0.04, '#bcb1a6');
    });
  },
  deco(painter) {
    painter.masonry('#dfdad2', 64, 0.025);
    painter.eachCell((cell) => {
      // Recessed spandrel between continuous vertical piers.
      cell.wall(0.17, 0, 0.66, 1, '#8f8a84');
      cell.wall(0.3, 0.76, 0.4, 0.2, '#a8a29a');
      for (let i = 0; i < 4; i += 1) cell.wall(0.34 + i * 0.09, 0.78, 0.03, 0.16, '#6f6a65');
      cell.window(0.19, 0.06, 0.29, 0.66, { rows: 2, columns: 1, frame: '#5c5650' });
      cell.window(0.52, 0.06, 0.29, 0.66, { rows: 2, columns: 1, frame: '#5c5650' });
      cell.shadow(0.17, 0, 0.035, 1);
      cell.wall(0, 0, 0.035, 1, '#f4f0e8');
    });
  },
  limestone(painter) {
    painter.masonry('#dcd8d0', 42, 0.045);
    painter.eachCell((cell) => {
      cell.wall(0.1, 0.12, 0.8, 0.05, '#f0ece4');
      cell.window(0.14, 0.17, 0.72, 0.56, { rows: 1, columns: 3, frame: '#6b665f' });
      cell.wall(0.1, 0.73, 0.8, 0.05, '#efebe3');
      cell.shadow(0.1, 0.78, 0.8, 0.035);
    });
  },
  curtainWall(painter) {
    painter.fill('#5b6166');
    painter.eachCell((cell) => {
      cell.window(0.02, 0.03, 0.96, 0.7, { rows: 1, columns: 2, frame: '#aeb4b8', inset: false });
      cell.window(0.02, 0.76, 0.96, 0.21, { rows: 1, columns: 2, frame: '#9aa1a6', inset: false, mask: 0.72, tone: '#39434b' });
    });
  },
  glassFins(painter) {
    painter.fill('#3c4247');
    painter.eachCell((cell) => {
      cell.window(0.05, 0.015, 0.9, 0.9, { rows: 1, columns: 1, frame: '#4b5257', inset: false });
      cell.wall(0, 0.93, 1, 0.07, '#6c747a');
      for (const x of [0, 0.49]) {
        cell.wall(x, 0, 0.045, 1, '#d5dadd');
        cell.shadow(x + 0.045, 0, 0.03, 1);
      }
    });
  },
  /** Each row holds a different set of shops. The planner picks a row for every building. */
  storefront(painter) {
    const { random } = painter;
    const awnings = ['#b23a34', '#2f6b52', '#2d4f7c', '#c98a2b', '#7a3b5e', '#3b3f45', '#cfc4ae', '#a4502f'];
    painter.fill('#6d6862');
    painter.eachCell((cell) => {
      const color = random.pick(awnings);
      cell.wall(0, 0, 0.06, 1, '#8b857d');
      cell.wall(0.06, 0.1, 0.94, 0.17, color);
      cell.sign(0.1, 0.13, 0.86, 0.11, random);
      if (random.chance(0.55)) {
        cell.stripes(0.06, 0.29, 0.94, 0.12, color, '#efe9dd');
        cell.shadow(0.06, 0.41, 0.94, 0.05);
      }
      const doorOnLeft = random.chance(0.5);
      const doorX = doorOnLeft ? 0.09 : 0.71;
      const windowX = doorOnLeft ? 0.4 : 0.09;
      cell.window(windowX, 0.36, 0.57, 0.48, { rows: 1, columns: 2, frame: '#2e2c2a' });
      cell.window(doorX, 0.36, 0.26, 0.6, { rows: 1, columns: 1, frame: '#2e2c2a' });
      cell.wall(windowX, 0.85, 0.57, 0.15, '#4b4743');
    });
  },
  lobby(painter) {
    painter.masonry('#cfc9bf', 64, 0.03);
    painter.eachCell((cell) => {
      cell.window(0.08, 0.12, 0.84, 0.86, { rows: 3, columns: 3, frame: '#6d5a3a' });
      cell.wall(0, 0, 1, 0.07, '#ece6da');
      cell.shadow(0, 0.07, 1, 0.03);
    });
  },
  blankBrick(painter) {
    painter.bricks();
  },
  stone(painter) {
    painter.masonry('#dcd6cc', 64, 0.04);
  },
  roof(painter) {
    painter.fill('#8c8984');
    painter.speckle(9000, 0.16);
    painter.context.strokeStyle = 'rgba(30, 30, 32, 0.35)';
    painter.context.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      painter.context.beginPath();
      painter.context.moveTo(0, i * CELL + 20);
      painter.context.lineTo(LAYER_SIZE, i * CELL + 20);
      painter.context.stroke();
    }
  },
};

export function createFacadeTexture(anisotropy) {
  const layers = FACADE_LAYERS.map((name, index) => {
    const painter = new FacadePainter(new Random(900 + index));
    painters[name](painter);
    return { color: painter.canvas, mask: painter.maskCanvas };
  });
  return createTextureArray(layers, LAYER_SIZE, anisotropy);
}

class FacadePainter {
  constructor(random) {
    this.random = random;
    this.canvas = createCanvas(LAYER_SIZE);
    this.maskCanvas = createCanvas(LAYER_SIZE);
    this.context = this.canvas.getContext('2d', { willReadFrequently: true });
    this.maskContext = this.maskCanvas.getContext('2d', { willReadFrequently: true });
    this.maskContext.fillStyle = '#000';
    this.maskContext.fillRect(0, 0, LAYER_SIZE, LAYER_SIZE);
  }

  fill(color) {
    this.context.fillStyle = color;
    this.context.fillRect(0, 0, LAYER_SIZE, LAYER_SIZE);
  }

  speckle(count, strength) {
    for (let i = 0; i < count; i += 1) {
      const shade = this.random.chance(0.5) ? 0 : 255;
      this.context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${this.random.next() * strength})`;
      this.context.fillRect(this.random.range(0, LAYER_SIZE), this.random.range(0, LAYER_SIZE), 3, 3);
    }
  }

  bricks() {
    const height = 4;
    const width = 16;
    this.fill('#b0a59b');
    for (let row = 0; row < LAYER_SIZE / height; row += 1) {
      const shift = row % 2 === 0 ? 0 : -width / 2;
      for (let column = 0; column <= LAYER_SIZE / width; column += 1) {
        const value = 208 + this.random.range(-28, 28);
        this.context.fillStyle = `rgb(${value}, ${value * 0.985}, ${value * 0.97})`;
        this.context.fillRect(column * width + shift + 1, row * height + 1, width - 1, height - 1);
      }
    }
  }

  /** Large stone blocks with thin joints. */
  masonry(color, blockHeight, variation) {
    this.fill(color);
    const blockWidth = blockHeight * 2;
    for (let row = 0; row < LAYER_SIZE / blockHeight; row += 1) {
      const shift = row % 2 === 0 ? 0 : -blockWidth / 2;
      for (let column = 0; column <= LAYER_SIZE / blockWidth; column += 1) {
        const dark = this.random.chance(0.5);
        const alpha = this.random.next() * variation * 2;
        this.context.fillStyle = dark ? `rgba(40, 30, 20, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
        this.context.fillRect(column * blockWidth + shift, row * blockHeight, blockWidth, blockHeight);
        this.context.fillStyle = 'rgba(50, 40, 30, 0.2)';
        this.context.fillRect(column * blockWidth + shift, row * blockHeight, 1.5, blockHeight);
      }
      this.context.fillStyle = 'rgba(50, 40, 30, 0.2)';
      this.context.fillRect(0, row * blockHeight, LAYER_SIZE, 1.5);
    }
    this.speckle(2500, 0.07);
  }

  eachCell(paint) {
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) paint(new CellPainter(this, column * CELL, row * CELL));
    }
  }
}

/** Draws in cell units: 0 to 1 across the bay and from the top of the floor to the bottom. */
class CellPainter {
  constructor({ context, maskContext }, x, y) {
    this.context = context;
    this.maskContext = maskContext;
    this.x = x;
    this.y = y;
  }

  rect(context, x, y, width, height, style) {
    context.fillStyle = style;
    context.fillRect(this.x + x * CELL, this.y + y * CELL, width * CELL, height * CELL);
  }

  wall(x, y, width, height, color) {
    this.rect(this.context, x, y, width, height, color);
    this.rect(this.maskContext, x, y, width, height, '#000');
  }

  shadow(x, y, width, height) {
    this.rect(this.context, x, y, width, height, 'rgba(20, 16, 14, 0.45)');
  }

  window(x, y, width, height, options) {
    const { rows, columns, frame, inset = true, mask = 1, tone = '#20262b', arched = false } = options;
    const bar = 0.028;
    this.wall(x, y, width, height, frame);
    const paneWidth = (width - bar * (columns + 1)) / columns;
    const paneHeight = (height - bar * (rows + 1)) / rows;
    const level = Math.round(mask * 255);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const paneX = x + bar + column * (paneWidth + bar);
        const paneY = y + bar + row * (paneHeight + bar);
        this.rect(this.context, paneX, paneY, paneWidth, paneHeight, tone);
        this.rect(this.maskContext, paneX, paneY, paneWidth, paneHeight, `rgb(${level}, ${level}, ${level})`);
      }
    }
    if (arched) {
      // Cover the top corners to suggest a curved head.
      this.wall(x, y, width * 0.14, height * 0.09, '#d9cfc3');
      this.wall(x + width * 0.86, y, width * 0.14, height * 0.09, '#d9cfc3');
    }
    if (inset) {
      // The wall above and beside a recessed window shades it.
      this.shadow(x, y, width, 0.04);
      this.shadow(x, y, 0.025, height);
    }
  }

  arch(x, y, width, color) {
    this.wall(x, y + 0.04, width, 0.08, color);
    this.wall(x + width * 0.15, y, width * 0.7, 0.05, color);
  }

  sign(x, y, width, height, random) {
    // Abstract lettering: readable as a shop sign, but not as words.
    let position = x + 0.04;
    while (position < x + width - 0.08) {
      const letter = random.range(0.025, 0.06);
      if (random.chance(0.85)) this.rect(this.context, position, y + 0.015, letter, height - 0.03, '#f6f0e2');
      position += letter + 0.018;
    }
  }

  stripes(x, y, width, height, first, second) {
    const count = 10;
    for (let i = 0; i < count; i += 1) {
      this.wall(x + (width * i) / count, y, width / count + 0.005, height, i % 2 === 0 ? first : second);
    }
  }
}
