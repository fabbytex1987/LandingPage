import { estimateGirths, measureFrameView, stableCapture } from './medidas.js?v=6';
import { definitions, readCatalog, recommendSize } from './catalogo.js?v=3';

const byId = (id) => document.getElementById(id);
const cameraForm = byId('camera-form');
const manualForm = byId('manual-form');
const video = byId('camera');
const start = byId('start');
const capture = byId('capture');
const captureArea = byId('capture-area');
const switchCamera = byId('switch-camera');
const captureDelay = byId('capture-delay');
const cancelCapture = byId('cancel-capture');
const countdown = byId('countdown');
const status = byId('status');
const liveGuide = byId('live-guide');
const result = byId('result');
const productSelect = byId('product');
const colorSelect = byId('color');
const retake = byId('retake');
const verifyForm = byId('verify-form');
const formatter = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });
const version = '0.10.21';
const visionUrl = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + version;
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d');
let detector;
let catalog;
let product;
let assessment;
let stream;
let facing = 'user';
let front;
let generation = 0;
let guidanceTimer;

function measureFields(container, keys, prefix) {
  container.replaceChildren(...keys.map((key) => {
    const group = document.createElement('div');
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.id = prefix + '-' + key;
    input.name = key;
    input.type = 'number';
    input.inputMode = 'decimal';
    input.min = '1';
    input.max = '350';
    input.step = '0.1';
    input.required = true;
    label.htmlFor = input.id;
    label.textContent = definitions[key].name + ' (' + definitions[key].guide + ')';
    group.append(label, input);
    return group;
  }));
}

function readMeasurements(form, keys) {
  return Object.fromEntries(keys.map((key) => [key, form.elements.namedItem(key).valueAsNumber]));
}

function productOption(value, title) {
  return new Option(title, value);
}

async function loadCatalog() {
  try {
    const response = await fetch('./catalogo.json?v=3', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Catálogo no disponible');
    catalog = readCatalog(await response.json());
    productSelect.replaceChildren(...catalog.products.map((item) =>
      productOption(item.id, item.name + (item.status === 'pending' ? ' · tabla pendiente' : ''))));
    const requested = new URLSearchParams(location.search).get('prenda');
    const match = catalog.products.find((item) => item.id === requested);
    productSelect.value = (match ?? catalog.products[0]).id;
    productSelect.disabled = false;
    selectProduct();
    if (requested && !match) {
      byId('catalog-status').textContent = 'La prenda solicitada no está en el catálogo. Elige una prenda.';
      byId('fit-panel').hidden = true;
      productSelect.prepend(productOption('', 'Elige una prenda'));
      productSelect.value = '';
    }
  } catch {
    byId('catalog-status').textContent = 'No pudimos cargar el catálogo. Recarga la página.';
  }
}

function selectProduct() {
  product = catalog.products.find((item) => item.id === productSelect.value);
  selectMode(Boolean(product?.measures?.some((key) => definitions[key].camera)));
  byId('fit-panel').hidden = !product || product.status === 'pending';
  const notice = byId('catalog-status');
  const backlink = byId('back-to-product');
  backlink.hidden = !product?.productPage;
  if (product?.productPage) backlink.href = product.productPage;
  if (!product || product.status === 'pending') {
    notice.textContent = product ? 'La guía estará disponible cuando se incorpore la tabla de esta prenda.' : '';
    if (product?.configError) console.warn(product.id, product.configError);
    return;
  }

  notice.textContent = product.status === 'pilot'
    ? 'Guía piloto. La talla es orientativa hasta validar la tabla con el abrigo.'
    : '';
  byId('camera-tab').disabled = !product.measures.some((key) => definitions[key].camera);
  measureFields(byId('manual-fields'), product.measures, 'manual');
  measureFields(byId('camera-extra'), product.measures.filter((key) => !definitions[key].camera), 'extra');
  colorSelect.replaceChildren(productOption('', 'Selecciona un color'),
    ...(product.colors ?? []).map((color) => productOption(color, color)));
  const requestedColor = new URLSearchParams(location.search).get('color');
  if (product.id === new URLSearchParams(location.search).get('prenda') &&
      product.colors?.includes(requestedColor)) colorSelect.value = requestedColor;
}

function getDetector() {
  detector ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(visionUrl + '/vision_bundle.mjs');
    const vision = await FilesetResolver.forVisionTasks(visionUrl + '/wasm');
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputSegmentationMasks: true,
      numPoses: 2,
    });
  })().catch((error) => {
    detector = undefined;
    throw error;
  });
  return detector;
}

function names(keys) {
  return new Intl.ListFormat('es-EC').format(keys.map((key) => definitions[key].name.toLowerCase()));
}

function showComparison(rows) {
  const container = byId('comparison');
  container.hidden = Boolean(product.tableId) || rows.length < 2;
  if (container.hidden) return;
  const table = document.createElement('table');
  table.createCaption().textContent = 'Rangos corporales por talla, en cm';
  const header = table.createTHead().insertRow();
  for (const label of ['Talla', ...product.measures.map((key) => definitions[key].name)]) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    header.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = row.size;
    for (const key of product.measures) {
      const { min, max } = row.values[key];
      tr.insertCell().textContent = formatter.format(min) + '–' + formatter.format(max);
    }
  }
  container.replaceChildren(table);
}

function updateOrder() {
  const { recommendation, cameraCoat, nearbySizes } = assessment ?? {};
  const hasSize = recommendation?.kind === 'size';
  const outsideRange = cameraCoat && ['above', 'below'].includes(recommendation.kind);
  const ready = product?.status === 'ready' && catalog.whatsapp &&
    (outsideRange || (hasSize && (cameraCoat || !recommendation.verify.length)));
  byId('order').hidden = !ready;
  if (!ready) return;
  const needsColor = Boolean(product.colors?.length);
  byId('color-picker').hidden = !needsColor;
  const link = byId('whatsapp');
  link.hidden = needsColor && !colorSelect.value;
  const color = colorSelect.value ? ' en color ' + colorSelect.value : '';
  let message = 'Hola, me interesa el ' + product.name + color + '. ';
  if (outsideRange) {
    message += 'La estimación por cámara quedó fuera de la tabla. ¿Me ayudan a elegir una talla?';
  } else if (product.sizeSystem === 'patrón') {
    message += nearbySizes?.length
      ? 'La cámara estimó entre las tallas ' + nearbySizes.join(' y ') + ' del patrón. '
      : (cameraCoat ? 'La cámara estimó la talla ' : 'La guía me sugirió la talla ') +
        recommendation.size + ' del patrón. ';
    message += '¿Me ayudan a confirmar el ajuste y la talla comercial disponible?';
  } else {
    message += 'Me interesa la talla ' + recommendation.size + '. ¿Me confirmas disponibilidad y entrega?';
  }
  link.href = 'https://wa.me/' + catalog.whatsapp + '?text=' + encodeURIComponent(message);
}

function showResult(measurements, estimated) {
  const recommendation = recommendSize(product, measurements, estimated);
  const cameraCoat = product.sizeSystem === 'patrón' && estimated.length > 0;
  const candidates = recommendation.alternatives ?? [];
  const firstCandidate = product.ranges.indexOf(candidates[0]);
  const nearbySizes = cameraCoat && candidates.length === 2 &&
    product.ranges[firstCandidate + 1] === candidates[1] ? candidates.map(({ size }) => size) : [];
  assessment = { measurements, estimated, recommendation, cameraCoat, nearbySizes };
  let title;
  let detail;
  if (recommendation.kind === 'above') {
    title = 'Fuera de la tabla disponible';
    detail = 'Medida por encima del rango: ' + names(recommendation.keys) + '.';
  } else if (recommendation.kind === 'below') {
    title = 'Por debajo de la talla ' + recommendation.size;
    detail = 'Las medidas quedan por debajo del rango de esta prenda.';
  } else if (recommendation.kind === 'incomplete') {
    status.textContent = 'Completa todas las medidas para consultar tu talla.';
    return;
  } else {
    title = nearbySizes.length ? 'Entre las tallas ' + nearbySizes.join(' y ')
      : (estimated.length ? 'Talla estimada ' : 'Talla sugerida ') + recommendation.size;
    detail = 'Medida que determina la talla: ' + names(recommendation.keys) + '.';
    if (product.sizeSystem === 'patrón') detail += ' Numeración del patrón. Confirma la talla comercial con la tienda.';
    if (recommendation.room.length) detail += ' Quedaría más holgada en ' + names(recommendation.room) + '.';
  }
  if (cameraCoat && recommendation.kind === 'size' && recommendation.verify.length) {
    detail += ' La estimación está cerca de un límite de la tabla. Puedes repetir las tomas o consultar al taller.';
  } else if (!cameraCoat && recommendation.verify.length) {
    detail += ' Confirma ' + names(recommendation.verify) + ' para resolver la duda de talla.';
  }
  byId('result-title').textContent = title;
  byId('result-detail').textContent = detail;
  byId('result-measures').replaceChildren(...product.measures.map((key) => {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = definitions[key].name;
    value.textContent = formatter.format(measurements[key]) + ' cm' + (estimated.includes(key) ? ' (estimación)' : '');
    group.append(term, value);
    return group;
  }));
  showComparison(recommendation.alternatives ?? []);
  const verifyKeys = cameraCoat ? [] : recommendation.verify;
  measureFields(byId('verify-fields'), verifyKeys, 'verify');
  verifyForm.hidden = !verifyKeys.length;
  retake.hidden = !estimated.length;
  updateOrder();
  result.hidden = false;
  result.focus();
}

function releaseStream() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
}

function showGuidance(message, ready = false) {
  if (liveGuide.textContent !== message) liveGuide.textContent = message;
  liveGuide.dataset.ready = String(ready);
}

function setCaptureReady(ready) {
  clearTimeout(guidanceTimer);
  showGuidance('');
  if (ready && stream) guideCapture(generation);
  capture.disabled = !ready;
  switchCamera.disabled = !ready;
  captureDelay.disabled = !ready;
}

function clearCountdown() {
  countdown.hidden = true;
  cancelCapture.hidden = true;
}

function stopCamera() {
  generation++;
  releaseStream();
  clearCountdown();
  canvas.width = canvas.height = 0;
  front = undefined;
  captureArea.hidden = true;
  start.hidden = false;
  start.disabled = false;
  setCaptureReady(false);
  cameraForm.querySelectorAll('input').forEach((input) => { input.readOnly = false; });
}

function updateStep() {
  byId('step').textContent = front ? 'Segunda toma · De perfil' : 'Primera toma · De frente';
  byId('pose-help').textContent = front
    ? 'Gira un cuarto de vuelta en el mismo sitio y extiende los brazos hacia delante a la altura de los hombros.'
    : 'Mira a la cámara y separa los brazos hacia los lados hasta que se vea espacio entre ellos y tu torso.';
  capture.textContent = front ? 'Capturar de perfil' : 'Capturar de frente';
}

function selectMode(useCamera) {
  stopCamera();
  cameraForm.hidden = !useCamera;
  manualForm.hidden = useCamera;
  byId('camera-tab').setAttribute('aria-pressed', String(useCamera));
  byId('manual-tab').setAttribute('aria-pressed', String(!useCamera));
  status.textContent = '';
  result.hidden = true;
  assessment = undefined;
}

productSelect.addEventListener('change', selectProduct);
colorSelect.addEventListener('change', updateOrder);
byId('camera-tab').addEventListener('click', () => selectMode(true));
byId('manual-tab').addEventListener('click', () => selectMode(false));
byId('stop').addEventListener('click', () => {
  stopCamera();
  status.textContent = 'Cámara cerrada.';
  start.focus();
});
retake.addEventListener('click', () => {
  result.hidden = true;
  assessment = undefined;
  status.textContent = '';
  start.focus();
  cameraForm.requestSubmit(start);
});
window.addEventListener('pagehide', stopCamera);

async function openCamera(selection, fallbackFacing, current) {
  const opened = await navigator.mediaDevices.getUserMedia({
    video: { ...selection, width: { ideal: 960 }, height: { ideal: 720 } },
    audio: false,
  });
  if (current !== generation) {
    opened.getTracks().forEach((track) => track.stop());
    return false;
  }
  stream = opened;
  const settings = opened.getVideoTracks()[0].getSettings();
  facing = settings.facingMode === 'environment' ? 'environment'
    : settings.facingMode === 'user' ? 'user' : fallbackFacing;
  switchCamera.textContent = facing === 'user' ? 'Usar cámara trasera' : 'Usar cámara frontal';
  video.srcObject = stream;
  captureArea.hidden = false;
  await video.play();
  return current === generation;
}

switchCamera.addEventListener('click', async () => {
  if (!stream || switchCamera.disabled) return;
  const current = ++generation;
  const previousFacing = facing;
  const previousDevice = stream.getVideoTracks()[0].getSettings().deviceId;
  const target = facing === 'user' ? 'environment' : 'user';
  setCaptureReady(false);
  status.textContent = 'Cambiando de cámara…';
  releaseStream();

  try {
    if (!await openCamera({ facingMode: { exact: target } }, target, current)) return;
    const repeatFront = Boolean(front);
    front = undefined;
    updateStep();
    status.textContent = repeatFront
      ? 'Cámara cambiada. Repite la toma de frente con este encuadre.'
      : 'Cámara cambiada. Comprueba que se vean la cabeza y los pies.';
  } catch {
    if (current !== generation) return;
    releaseStream();
    try {
      const previous = previousDevice ? { deviceId: { exact: previousDevice } }
        : { facingMode: { ideal: previousFacing } };
      if (!await openCamera(previous, previousFacing, current)) return;
      status.textContent = 'No se pudo cambiar de cámara. Puedes seguir con la cámara anterior.';
    } catch {
      if (current !== generation) return;
      stopCamera();
      status.textContent = 'No se pudo recuperar la cámara. Actívala de nuevo o usa cinta métrica.';
    }
  } finally {
    if (current === generation) setCaptureReady(Boolean(stream));
  }
});

cancelCapture.addEventListener('click', () => {
  if (cancelCapture.hidden) return;
  generation++;
  clearCountdown();
  setCaptureReady(true);
  status.textContent = 'Cuenta regresiva cancelada.';
  capture.focus();
});

cameraForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!product?.ranges || start.disabled || start.hidden) return;
  result.hidden = true;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    status.textContent = 'Abre la página por HTTPS para usar la cámara o elige cinta métrica.';
    return;
  }

  const current = ++generation;
  start.disabled = true;
  status.textContent = 'Permite el acceso a la cámara para empezar.';
  let stage = 'camera';
  try {
    setCaptureReady(false);
    if (!await openCamera({ facingMode: { ideal: 'user' } }, 'user', current)) return;
    start.hidden = true;
    cameraForm.querySelectorAll('input').forEach((input) => { input.readOnly = true; });
    updateStep();
    stage = 'model';
    status.textContent = 'Cargando el detector de postura…';
    await getDetector();
    if (current !== generation) return;
    setCaptureReady(true);
    status.textContent = '';
  } catch (error) {
    if (current !== generation) return;
    stopCamera();
    status.textContent = stage === 'model'
      ? 'No se pudo cargar el detector. Revisa tu conexión o usa cinta métrica.'
      : error.name === 'NotAllowedError'
        ? 'El navegador no dio permiso para la cámara. Actívalo o usa cinta métrica.'
        : 'No se pudo abrir la cámara. Comprueba si está conectada o en uso.';
  }
});

function measureFrame(landmarker, view, heightCm, maxDimension = 720) {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) throw new Error('La cámara todavía no muestra imagen.');
  const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);
  canvas.width = width;
  canvas.height = height;
  context.drawImage(video, 0, 0, width, height);

  const { landmarks, segmentationMasks } = landmarker.detect(canvas);
  try {
    if (landmarks.length > 1) throw new Error('Solo debe aparecer una persona en el encuadre.');
    const mask = segmentationMasks?.[0];
    if (!mask) throw new Error('No detectamos el cuerpo completo. Ajusta el encuadre.');
    return measureFrameView(mask.getAsFloat32Array(), mask.width, mask.height, landmarks[0], view, heightCm, product.measures);
  } finally {
    segmentationMasks?.forEach((mask) => mask.close());
  }
}

function guideCapture(current) {
  let lastTime = -1;
  const tick = async () => {
    if (current !== generation || !stream || capture.disabled) return;
    if (!document.hidden && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      try {
        const landmarker = await getDetector();
        if (current !== generation || capture.disabled) return;
        measureFrame(landmarker, front ? 'side' : 'front', byId('height').valueAsNumber, 480);
        showGuidance('Encuadre y postura listos. Mantén la posición.', true);
      } catch (error) {
        if (current === generation && !capture.disabled) showGuidance(error.message);
      }
    }
    if (current === generation && !capture.disabled) guidanceTimer = setTimeout(tick, 650);
  };
  guidanceTimer = setTimeout(tick, 0);
}

async function captureStableView(landmarker, view, heightCm, keys, current) {
  const samples = [];
  const deadline = performance.now() + 10000;
  let lastTime = -1;
  let lastError = 'Mantén la posición unos segundos y vuelve a intentar.';
  while (performance.now() < deadline) {
    if (current !== generation) return null;
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      try {
        samples.push(measureFrame(landmarker, view, heightCm));
        if (samples.length > 5) samples.shift();
        if (samples.length === 5) {
          const stable = stableCapture(samples, keys);
          if (stable) return stable;
        }
        lastError = 'La postura todavía se mueve. Mantente quieta y vuelve a intentar.';
        showGuidance('Mantén la postura. Buscando fotogramas estables…', true);
      } catch (error) {
        samples.length = 0;
        lastError = error.message;
        showGuidance(lastError);
      }
    }
    await delay(280);
  }
  if (current !== generation) return null;
  const stable = stableCapture(samples, keys);
  if (!stable) throw new Error(lastError);
  return stable;
}

capture.addEventListener('click', async () => {
  if (!stream || capture.disabled) return;
  const current = generation;
  const view = front ? 'side' : 'front';
  const heightCm = byId('height').valueAsNumber;
  const seconds = Number(captureDelay.value);
  setCaptureReady(false);
  countdown.hidden = cancelCapture.hidden = seconds === 0;

  try {
    for (let remaining = seconds; remaining > 0; remaining--) {
      if (current !== generation) return;
      countdown.textContent = remaining;
      showGuidance('Captura en ' + remaining + '…');
      await delay(1000);
    }

    if (current !== generation) return;
    clearCountdown();
    status.textContent = '';
    const landmarker = await getDetector();
    const estimated = product.measures.filter((key) => definitions[key].camera);
    const stable = await captureStableView(landmarker, view, heightCm, estimated, current);
    if (!stable || current !== generation) return;
    const { dimensions, bodyHeightRatio } = stable;

    if (view === 'front') {
      front = stable;
      updateStep();
      status.textContent = 'Toma frontal lista. Gira para la segunda captura.';
      return;
    }
    const extra = product.measures.filter((key) => !definitions[key].camera);
    if (Math.abs(bodyHeightRatio / front.bodyHeightRatio - 1) > 0.08) {
      throw new Error('Vuelve al mismo sitio de la primera toma y mantén el celular fijo. Repite la toma de perfil.');
    }
    const measured = estimateGirths(front.dimensions, dimensions, estimated);
    const measurements = { ...measured, ...readMeasurements(cameraForm, extra) };
    stopCamera();
    status.textContent = '';
    showResult(measurements, estimated);
  } catch (error) {
    if (current !== generation) return;
    status.textContent = error.message;
  } finally {
    if (current === generation) {
      clearCountdown();
      setCaptureReady(true);
    }
  }
});

manualForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!product?.ranges) return;
  status.textContent = '';
  showResult(readMeasurements(manualForm, product.measures), []);
});

verifyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!assessment || verifyForm.hidden) return;
  const { verify } = assessment.recommendation;
  const corrected = { ...assessment.measurements, ...readMeasurements(verifyForm, verify) };
  showResult(corrected, assessment.estimated.filter((key) => !verify.includes(key)));
});

loadCatalog();
