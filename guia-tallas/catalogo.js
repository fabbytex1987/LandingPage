export const definitions = {
  bust: { name: 'Busto', guide: 'en la parte más amplia, con la cinta horizontal', camera: true },
  waist: { name: 'Cintura', guide: 'alrededor de la parte más estrecha del torso', camera: true },
  hip: { name: 'Cadera', guide: 'alrededor de la parte más amplia', camera: true },
  shoulders: { name: 'Ancho de hombros', guide: 'entre los extremos de ambos hombros' },
  upperArm: { name: 'Contorno de brazo', guide: 'alrededor de la parte más ancha del brazo relajado' },
  armLength: { name: 'Largo de brazo', guide: 'desde el extremo del hombro hasta la muñeca' },
  thigh: { name: 'Contorno de muslo', guide: 'alrededor de la parte más ancha de un muslo' },
  inseam: { name: 'Entrepierna', guide: 'desde la entrepierna hasta el tobillo por el lado interno' },
};

const positive = (value) => Number.isFinite(value) && value > 0;
const validText = (value) => typeof value === 'string' && value.trim().length > 0;
const unique = (items) => new Set(items).size === items.length;

function readSizeRange(product, row, key) {
  const value = row.values?.[key];
  if (product.tableType === 'body') {
    if (!Number.isFinite(value?.min) || value.min < 0 || !positive(value?.max) || value.min > value.max) {
      throw new Error('Rango corporal inválido (' + row.size + ', ' + key + ')');
    }
    return value;
  }

  const ease = product.ease?.[key];
  if (!positive(value) || !Number.isFinite(ease?.min) || !Number.isFinite(ease?.max) ||
      ease.min > ease.max || value - ease.max <= 0) {
    throw new Error('Medida de prenda u holgura inválida (' + row.size + ', ' + key + ')');
  }
  return { min: value - ease.max, max: value - ease.min };
}

export function prepareProduct(product) {
  if (!['pending', 'pilot', 'ready'].includes(product.status)) throw new Error('Estado inválido');
  if (product.status === 'pending') return product;
  if (!['body', 'garment'].includes(product.tableType) || product.unit !== 'cm') {
    throw new Error('Indica si la tabla es corporal o de prenda y conviértela a centímetros');
  }
  if (!Array.isArray(product.measures) || !product.measures.length || !unique(product.measures) ||
      !product.measures.every((key) => Object.hasOwn(definitions, key))) {
    throw new Error('Lista de medidas inválida');
  }
  if (!Array.isArray(product.sizes) || !product.sizes.length ||
      !product.sizes.every((row) => validText(row?.size)) ||
      !unique(product.sizes.map((row) => row.size))) {
    throw new Error('La tabla debe tener tallas únicas y ordenadas');
  }
  if (product.status === 'ready' && !validText(product.source?.file)) {
    throw new Error('Falta identificar la tabla de origen');
  }
  if (product.colors !== undefined &&
      (!Array.isArray(product.colors) || !product.colors.every(validText) || !unique(product.colors))) {
    throw new Error('Lista de colores inválida');
  }
  if (product.cameraMargin !== undefined &&
      (!Number.isFinite(product.cameraMargin) || product.cameraMargin < 0)) {
    throw new Error('Margen de cámara inválido');
  }
  const ranges = product.sizes.map((row) => ({
    size: row.size,
    values: Object.fromEntries(product.measures.map((key) => [key, readSizeRange(product, row, key)])),
  }));
  for (const [i, row] of ranges.entries()) {
    if (i && product.measures.some((key) => {
      const previous = ranges[i - 1].values[key];
      const current = row.values[key];
      return current.max < previous.max || current.min < previous.min;
    })) throw new Error('Las medidas deben avanzar en el mismo orden que las tallas');
  }
  return { ...product, ranges };
}

export function readCatalog(data) {
  if (data?.version !== 1 || !Array.isArray(data.products) || !data.products.length ||
      !data.products.every((item) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item?.id ?? '') && validText(item?.name)) ||
      !unique(data.products.map((item) => item.id))) throw new Error('Catálogo inválido');
  return {
    whatsapp: typeof data.whatsapp === 'string' && /^\d{8,15}$/.test(data.whatsapp) ? data.whatsapp : null,
    products: data.products.map((item) => {
      const productPage = /^\.\.\/productos\/[a-z0-9-]+\.html$/.test(item.productPage ?? '') ? item.productPage : null;
      try {
        const table = item.tableId && Object.hasOwn(data.tables ?? {}, item.tableId)
          ? data.tables[item.tableId] : null;
        if (item.tableId && !table) throw new Error('Tabla de referencia no encontrada');
        return { ...prepareProduct({ ...table, ...item }), productPage };
      } catch (error) {
        return { id: item.id, name: item.name, status: 'pending', configError: error.message, productPage };
      }
    }),
  };
}

export function recommendSize(product, measurements, estimatedKeys = []) {
  const { measures, ranges } = product;
  if (measures.some((key) => !positive(measurements[key]))) return { kind: 'incomplete' };

  const margin = product.cameraMargin ?? 3;
  const lower = (key) => measurements[key] - (estimatedKeys.includes(key) ? margin : 0);
  const upper = (key) => measurements[key] + (estimatedKeys.includes(key) ? margin : 0);
  const indexFor = (valueFor) => ranges.findIndex((row) =>
    measures.every((key) => valueFor(key) <= row.values[key].max));
  const index = indexFor((key) => measurements[key]);
  const smallerIndex = indexFor(lower);
  const largerIndex = indexFor(upper);
  const last = ranges.at(-1).values;
  if (index < 0) {
    const keys = measures.filter((key) => measurements[key] > last[key].max);
    return { kind: 'above', keys, verify: keys.filter((key) => lower(key) <= last[key].max) };
  }
  const first = ranges[0].values;
  if (measures.every((key) => measurements[key] < first[key].min)) {
    const verify = estimatedKeys.filter((key) => upper(key) >= first[key].min);
    return { kind: 'below', size: ranges[0].size, verify };
  }

  const row = ranges[index];
  const previous = ranges[index - 1];
  const keys = measures.filter((key) => !previous || measurements[key] > previous.values[key].max);
  const verify = estimatedKeys.filter((key) =>
    upper(key) > row.values[key].max ||
    (previous && keys.includes(key) && smallerIndex >= 0 && smallerIndex < index) ||
    (index === 0 && lower(key) < first[key].min &&
      measures.every((measure) => lower(measure) < first[measure].min)));
  const compare = [smallerIndex, index, largerIndex].filter((candidate) => candidate >= 0);
  const room = measures.filter((key) => measurements[key] < row.values[key].min);

  return {
    kind: 'size',
    size: row.size,
    keys,
    verify,
    room,
    alternatives: [...new Set(compare)].sort((a, b) => a - b).map((candidate) => ranges[candidate]),
  };
}
