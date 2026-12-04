# Incorporar una prenda

La web usa `catalogo.json`. Cada ficha puede enlazar al recomendador con
`?prenda=abrigo-flowers`. Si tiene colores definidos, también acepta
`?prenda=abrigo-flowers&color=Azul%20marino`. La cámara está seleccionada
al abrir una prenda con medidas que el sistema puede estimar.

## Qué debe indicar el PDF

- Nombre exacto de la prenda, tallas en orden y unidad.
- Si la tabla describe **el cuerpo** o **la prenda terminada**.
- Para cada columna, nombre de la medida y método. Indicar si es un ancho
  en plano, un contorno completo o una longitud.
- Si el PDF da medidas de prenda terminada, incluir rangos corporales de
  referencia o la holgura mínima y máxima de ajuste por medida, comprobadas
  con esa prenda. Si el ajuste sigue pendiente, se puede registrar la prenda
  como `pending` hasta confirmar estos datos.

Al incorporar el PDF se transcribe a centímetros, se verifica el modelo
y se revisan todas las filas antes de publicar. Un ancho plano se convierte
a contorno solo si ambas mitades representan el contorno completo de esa
sección. El ancho de hombros y los largos son distancias directas.

## Datos del catálogo

| Campo | Contenido |
| --- | --- |
| `status` | `pending` para tabla pendiente, `pilot` para pruebas, `ready` para una tabla revisada |
| `tableType` | `body` para rangos corporales, `garment` para medidas de prenda terminada |
| `unit` | `cm` |
| `measures` | `bust`, `waist`, `hip`, `shoulders`, `upperArm`, `armLength`, `thigh` o `inseam` |
| `sizes` | Filas ordenadas de menor a mayor. Cada fila lleva `size` y `values` |
| `values` | Un objeto con `min` y `max` por medida para `body`. Un número por medida para `garment` |
| `ease` | En tablas `garment`, un objeto con `min` y `max` de holgura por medida |
| `source.file` | Nombre del PDF, requerido para `ready`. Puede registrarse la página en `source.page` |
| `colors` | Nombres de colores opcionales para incluir en la consulta de WhatsApp |
| `cameraMargin` | Margen en centímetros para identificar límites de talla. El valor piloto es 3 cm y no representa una precisión validada |

La cámara estima busto, cintura y cadera. Para otras medidas, el formulario
solicita cinta. Una tabla de prenda terminada se convierte a rangos
corporales restando la holgura máxima y mínima a cada valor, respectivamente.

## Tabla compartida de los tres abrigos

El abrigo Flowers largo, el abrigo con botones y el abrigo sherpa
texturizado apuntan a `tables.abrigos-tres-modelos` mediante `tableId`.
La guía elige automáticamente la tabla según la prenda. La chaqueta
corta queda pendiente hasta recibir su tabla propia.

La tabla original se transcribió de la captura de la página 7 del patrón.
Todos los valores son medidas corporales en centímetros. La numeración
32–54 pertenece al patrón. Cualquier equivalencia comercial XS–XXL debe
confirmarse con el taller.

| Original | Español | Uso |
| --- | --- | --- |
| Größe | Talla del patrón | Resultado |
| Brustumfang | Contorno de busto | Referencia principal |
| Taillenumfang | Contorno de cintura | Comprobación del ajuste |
| Hüftumfang | Contorno de cadera | Comprobación del ajuste |
| Bauchumfang | Contorno de abdomen | Referencia de confección |
| Oberarmumfang | Contorno de la parte alta del brazo | Referencia de confección |
| Schulterbreite | Ancho de hombros | Valor nominal y rango de confección |
| Oberschenkelumfang | Contorno de muslo | Referencia de confección |
| Innenbeinlänge | Largo de entrepierna | Referencia de confección |

El busto marca la talla inicial. Si cintura o cadera exceden su límite, la
guía busca la primera talla que cubra los tres contornos. En un límite
compartido se toma la primera talla que cubre las medidas. El `0` de algunos
rangos de la talla 32 indica que el patrón no fija un mínimo.

Los ajustes de largo por estatura se conservan como referencia de confección.
La estatura ingresada en la guía sirve para escalar las imágenes. La
recomendación se calcula automáticamente con los contornos de las dos tomas.
La guía muestra la talla estimada y habilita la consulta por WhatsApp. Si la
estimación queda cerca de un límite, la clienta puede repetir las tomas o
seguir a WhatsApp con la talla estimada. Si queda fuera de la tabla, puede
consultar al taller sin que el mensaje proponga una talla. El taller confirma
el ajuste y la talla comercial disponible.

## Preparación para la tienda

El recomendador es estático. Se puede publicar junto a la tienda en una
carpeta y enlazar cada ficha al identificador respectivo. La cámara requiere
un contexto seguro. En ASUSFABIAN funciona desde `http://127.0.0.1:8765`.
Para la tienda, debe servirse por HTTPS. El piloto procesa las tomas en el
navegador con MediaPipe, que se descarga al activar la cámara.
