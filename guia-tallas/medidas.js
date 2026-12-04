const regions = [
  { key: 'bust', position: 0.28 },
  { key: 'waist', position: 0.72 },
  { key: 'hip', position: 1.05 },
];

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function silhouetteBounds(mask, width, height) {
  let top = height, bottom = -1, left = width, right = -1;
  for (let y = 0; y < height; y++) {
    let rowLeft = width, rowRight = -1, count = 0;
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] < 0.5) continue;
      rowLeft = Math.min(rowLeft, x);
      rowRight = x;
      count++;
    }
    if (count < 4) continue;
    top = Math.min(top, y);
    bottom = y;
    left = Math.min(left, rowLeft);
    right = Math.max(right, rowRight);
  }
  return { top, bottom, left, right };
}

const visible = (point) => point && point.visibility >= 0.55;

function armSegments(points, view, width, height) {
  const arms = [[11, 13, 15], [12, 14, 16]].map((indices) =>
    indices.map((index) => points[index]));
  const complete = arms.filter((arm) => arm.every(visible));

  if (view === 'front' ? complete.length !== 2 : !complete.length) {
    throw new Error('Necesitamos ver el hombro, el codo y la muñeca. Vuelve a colocar los brazos según la indicación.');
  }

  return complete.flatMap(([shoulder, elbow, wrist]) => [[shoulder, elbow], [elbow, wrist]])
    .map((segment) => segment.map((point) => ({ x: point.x * width, y: point.y * height })));
}

function armOverlapsRow(arms, row, left, right, clearance) {
  return arms.some(([a, b]) => {
    if (row < Math.min(a.y, b.y) || row > Math.max(a.y, b.y)) return false;
    if (a.y === b.y) return Math.max(a.x, b.x) >= left && Math.min(a.x, b.x) <= right;
    const x = a.x + (b.x - a.x) * (row - a.y) / (b.y - a.y);
    return x >= left - clearance && x <= right + clearance;
  });
}

function torsoWidth(mask, width, height, x, y, arms, bodyHeight, view) {
  const widths = [];
  const step = Math.max(1, Math.round(bodyHeight * 0.003));
  const clearance = Math.max(1, bodyHeight * 0.006);
  let blockedRows = 0;
  for (let offset = -2; offset <= 2; offset++) {
    const row = Math.round(y) + offset * step;
    const center = Math.round(x);
    if (row < 0 || row >= height || center < 0 || center >= width) continue;
    const start = row * width;
    if (mask[start + center] < 0.5) continue;
    let left = center, right = center;
    while (left > 0 && mask[start + left - 1] >= 0.5) left--;
    while (right < width - 1 && mask[start + right + 1] >= 0.5) right++;
    if (armOverlapsRow(arms, row, left, right, clearance)) {
      blockedRows++;
      continue;
    }
    widths.push(right - left + 1);
  }
  if (widths.length < 4) {
    if (blockedRows) {
      throw new Error(view === 'front'
        ? 'Separa más los brazos a los lados hasta que se vea espacio entre los brazos y el torso. Repite de frente.'
        : 'De perfil, extiende los brazos hacia delante a la altura de los hombros para dejar el costado libre.');
    }
    throw new Error('No pudimos distinguir el torso. Busca buena luz y vuelve a tomar la foto.');
  }
  return median(widths);
}

export function measureFrameView(mask, width, height, points, view, heightCm, keys = regions.map(({ key }) => key)) {
  if (!points?.length) throw new Error('Ponte dentro del encuadre para que podamos detectar tu cuerpo.');
  const bounds = silhouetteBounds(mask, width, height);
  const bodyHeight = bounds.bottom - bounds.top + 1;
  if (bodyHeight < height * 0.55 || bounds.top < height * 0.015 ||
      bounds.bottom > height * 0.985 || bounds.left < 2 || bounds.right >= width - 2) {
    throw new Error('Encuadra todo tu cuerpo, de cabeza a pies, con un margen alrededor.');
  }

  const shoulders = [points[11], points[12]];
  const hips = [points[23], points[24]];
  const ankles = [points[27], points[28]];
  const hasFrontPoints = [...shoulders, ...hips, ...ankles].every(visible);
  const hasSidePoints = [0, 1].some((side) => [shoulders[side], hips[side], ankles[side]].every(visible));
  if (view === 'front' ? !hasFrontPoints : !hasSidePoints) {
    throw new Error('Necesitamos ver hombros, cadera y pies. Ajusta tu posición y repite.');
  }

  const shoulderRatio = Math.abs(shoulders[0].x - shoulders[1].x) * width / bodyHeight;
  const hipRatio = Math.abs(hips[0].x - hips[1].x) * width / bodyHeight;
  if (view === 'front' && (shoulderRatio < 0.12 || hipRatio < 0.07)) {
    throw new Error('Coloca hombros y cadera de frente a la cámara.');
  }
  if (view === 'side' && (shoulderRatio > 0.11 || hipRatio > 0.085)) {
    throw new Error('Gira hasta quedar de perfil, con un hombro detrás del otro.');
  }

  const shoulder = { x: (shoulders[0].x + shoulders[1].x) / 2, y: (shoulders[0].y + shoulders[1].y) / 2 };
  const hip = { x: (hips[0].x + hips[1].x) / 2, y: (hips[0].y + hips[1].y) / 2 };
  const torsoHeight = (hip.y - shoulder.y) * height;
  if (torsoHeight < bodyHeight * 0.16 || torsoHeight > bodyHeight * 0.38) {
    throw new Error('Mantén el cuerpo erguido y la cámara nivelada.');
  }

  const arms = armSegments(points, view, width, height);
  const scale = heightCm / bodyHeight;
  const widths = Object.fromEntries(regions.filter(({ key }) => keys.includes(key)).map(({ key, position }) => {
    const x = (shoulder.x + (hip.x - shoulder.x) * position) * width;
    const y = shoulder.y * height + torsoHeight * position;
    return [key, torsoWidth(mask, width, height, x, y, arms, bodyHeight, view) * scale];
  }));
  return { widths, bodyHeightRatio: bodyHeight / height };
}

export function measureView(...args) {
  return measureFrameView(...args).widths;
}

// Choose the tightest set of three valid frames from a short capture window.
export function stableCapture(samples, keys) {
  if (samples.length < 3) return null;
  let best = null;
  let lowestDrift = Infinity;
  for (let i = 0; i < samples.length - 2; i++) {
    for (let j = i + 1; j < samples.length - 1; j++) {
      for (let k = j + 1; k < samples.length; k++) {
        const group = [samples[i], samples[j], samples[k]];
        const heights = group.map((sample) => sample.bodyHeightRatio);
        const bodyHeightRatio = median(heights);
        const heightDrift = (Math.max(...heights) - Math.min(...heights)) / bodyHeightRatio;
        const widths = keys.map((key) => group.map((sample) => sample.widths[key]));
        const centers = widths.map(median);
        const widthDrift = Math.max(...widths.map((values, index) =>
          (Math.max(...values) - Math.min(...values)) / centers[index]));
        if (heightDrift > 0.04 || widthDrift > 0.09 || heightDrift + widthDrift >= lowestDrift) continue;
        lowestDrift = heightDrift + widthDrift;
        best = { bodyHeightRatio, dimensions: Object.fromEntries(keys.map((key, index) => [key, centers[index]])) };
      }
    }
  }
  return best;
}

export function estimateGirths(front, side, keys = regions.map(({ key }) => key)) {
  return Object.fromEntries(keys.map((key) => {
    const a = front[key] / 2;
    const b = side[key] / 2;
    const h = ((a - b) / (a + b)) ** 2;
    const perimeter = Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h)));
    return [key, perimeter];
  }));
}
