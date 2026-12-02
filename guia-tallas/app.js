import { estimateGirths, measureView, median } from './medidas.js';
import { definitions, readCatalog, recommendSize } from './catalogo.js';

const byId = (id) => document.getElementById(id);
const cameraForm = byId('camera-form');
const manualForm = byId('manual-form');
const video = byId('camera');
const start = byId('start');
const capture = byId('capture');
const captureArea = byId('capture-area');
const status = byId('status');
const result = byId('result');
const productSelect = byId('product');
const colorSelect = byId('color');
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
let front;
let generation = 0;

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
    const response = await fetch('./catalogo.json', { cache: 'no-cache' });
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
  container.hidden = rows.length < 2;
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
  const { recommendation } = assessment ?? {};
  const ready = product?.status === 'ready' && catalog.whatsapp &&
    recommendation?.kind === 'size' && !recommendation.verify.length;
  byId('order').hidden = !ready;
  if (!ready) return;
  const needsColor = Boolean(product.colors?.length);
  byId('color-picker').hidden = !needsColor;
  const link = byId('whatsapp');
  link.hidden = needsColor && !colorSelect.value;
  const color = colorSelect.value ? ' en color ' + colorSelect.value : '';
  const message = 'Hola, quiero el ' + product.name + color + ', talla ' + recommendation.size +
    '. ¿Me confirmas disponibilidad y entrega?';
  link.href = 'https://wa.me/' + catalog.whatsapp + '?text=' + encodeURIComponent(message);
}

function showResult(measurements, estimated) {
  const recommendation = recommendSize(product, measurements, estimated);
  assessment = { measurements, estimated, recommendation };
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
    title = (estimated.length ? 'Talla estimada ' : 'Talla sugerida ') + recommendation.size;
    detail = 'Medida que determina la talla: ' + names(recommendation.keys) + '.';
    if (recommendation.room.length) detail += ' Quedaría más holgada en ' + names(recommendation.room) + '.';
  }
  if (recommendation.verify.length) {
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
  measureFields(byId('verify-fields'), recommendation.verify, 'verify');
  verifyForm.hidden = !recommendation.verify.length;
  updateOrder();
  result.hidden = false;
  result.focus();
}

function stopCamera() {
  generation++;
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
  video.srcObject = null;
  canvas.width = canvas.height = 0;
  front = undefined;
  captureArea.hidden = true;
  start.hidden = false;
  start.disabled = false;
  capture.disabled = false;
  cameraForm.querySelectorAll('input').forEach((input) => { input.readOnly = false; });
}

function updateStep() {
  byId('step').textContent = front ? 'Segunda toma · De perfil' : 'Primera toma · De frente';
  byId('pose-help').textContent = front
    ? 'Gira un cuarto de vuelta sin cambiar de sitio y deja el torso visible.'
    : 'Mira hacia la cámara, ponte de pie y separa un poco los brazos del torso.';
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
window.addEventListener('pagehide', stopCamera);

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
    const opened = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'user' }, width: { ideal: 960 }, height: { ideal: 720 } },
      audio: false,
    });
    if (current !== generation) {
      opened.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = opened;
    video.srcObject = stream;
    captureArea.hidden = false;
    start.hidden = true;
    capture.disabled = true;
    cameraForm.querySelectorAll('input').forEach((input) => { input.readOnly = true; });
    updateStep();
    await video.play();
    if (current !== generation) return;
    stage = 'model';
    status.textContent = 'Cargando el detector de postura…';
    await getDetector();
    if (current !== generation) return;
    capture.disabled = false;
    status.textContent = 'Cuando estés listo, pulsa capturar.';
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

function measureFrame(landmarker, view, heightCm) {
  if (!video.videoWidth || !video.videoHeight) throw new Error('La cámara todavía no muestra imagen.');
  const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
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
    return measureView(mask.getAsFloat32Array(), mask.width, mask.height, landmarks[0], view, heightCm, product.measures);
  } finally {
    segmentationMasks?.forEach((mask) => mask.close());
  }
}

capture.addEventListener('click', async () => {
  const current = generation;
  const view = front ? 'side' : 'front';
  const heightCm = byId('height').valueAsNumber;
  capture.disabled = true;

  try {
    for (let remaining = 3; remaining > 0; remaining--) {
      if (current !== generation) return;
      status.textContent = 'Captura en ' + remaining + '…';
      await delay(1000);
    }

    const landmarker = await getDetector();
    const samples = [];
    for (let i = 0; i < 3; i++) {
      if (current !== generation) return;
      status.textContent = 'Mantén la posición…';
      samples.push(measureFrame(landmarker, view, heightCm));
      if (i < 2) await delay(280);
    }
    const dimensions = Object.fromEntries(product.measures.filter((key) => definitions[key].camera).map((key) => {
      const values = samples.map((sample) => sample[key]);
      const center = median(values);
      if (Math.max(...values) - Math.min(...values) > center * 0.09) {
        throw new Error('La toma salió inestable. Mantén la postura y vuelve a intentar.');
      }
      return [key, center];
    }));

    if (view === 'front') {
      front = dimensions;
      updateStep();
      status.textContent = 'Toma frontal lista. Gira para la segunda captura.';
      return;
    }
    const estimated = product.measures.filter((key) => definitions[key].camera);
    const extra = product.measures.filter((key) => !definitions[key].camera);
    const measured = estimateGirths(front, dimensions, estimated);
    const measurements = { ...measured, ...readMeasurements(cameraForm, extra) };
    stopCamera();
    status.textContent = '';
    showResult(measurements, estimated);
  } catch (error) {
    if (current !== generation) return;
    status.textContent = error.message;
  } finally {
    if (current === generation) capture.disabled = false;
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
  if (!assessment) return;
  const { verify } = assessment.recommendation;
  const corrected = { ...assessment.measurements, ...readMeasurements(verifyForm, verify) };
  showResult(corrected, assessment.estimated.filter((key) => !verify.includes(key)));
});

loadCatalog();
