# Rehoja — editor de PDF 100 % local

[![CI](https://github.com/cristiaaandiaz/Rehoja/actions/workflows/ci.yml/badge.svg)](https://github.com/cristiaaandiaz/Rehoja/actions/workflows/ci.yml)
[![Demo](https://github.com/cristiaaandiaz/Rehoja/actions/workflows/deploy.yml/badge.svg)](https://cristiaaandiaz.github.io/Rehoja/)
[![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
[![PWA](https://img.shields.io/badge/PWA-instalable%20y%20offline-5a0fc8.svg)](#aplicación-instalable-pwa)

**Rehoja** (de «rehacer la hoja») es un aplicativo que se usa en el navegador para editar archivos PDF sin subirlos a ningún servidor: tus documentos nunca salen del equipo. Está construido sobre proyectos de código abierto:

- **[pdf-lib](https://pdf-lib.js.org/)** — composición y generación del PDF final.
- **[pdf.js](https://mozilla.github.io/pdf.js/)** (Mozilla) — visualización y miniaturas.
- **React + Vite** — interfaz.
- **vite-plugin-pwa** — instalación como aplicación y funcionamiento sin conexión.

> Repositorio: <https://github.com/cristiaaandiaz/Rehoja>
> Demo: <https://cristiaaandiaz.github.io/Rehoja/> (se publica con GitHub Pages; si aún no responde, activa *Settings → Pages → Source: GitHub Actions*).

![Pantalla de bienvenida de Rehoja](docs/screenshots/bienvenida.png)

## Cómo usarlo

Requisitos: Node.js 20.19+ o 22.12+ (probado con Node 26).

```bash
git clone https://github.com/cristiaaandiaz/Rehoja.git
cd Rehoja
npm install        # solo la primera vez
npm run dev        # abre la app en http://localhost:5173
```

En Windows también puedes hacer doble clic en `Iniciar Editor PDF.cmd` (instala las dependencias la primera vez y arranca la app).

Para generar la versión de producción:

```bash
npm run build      # deja los archivos en dist/ (incluye manifest y service worker)
npm run preview    # sirve dist/ en http://localhost:4173
```

La carpeta `dist/` se puede servir con cualquier servidor estático (incluido GitHub Pages, con rutas relativas). Los PDF **nunca salen del equipo**: todo el procesamiento ocurre en el navegador.

## Capturas

| Edición sobre la página | Formularios PDF |
| --- | --- |
| ![Editor con texto, resaltado, línea, recuadro con borde y panel de propiedades](docs/screenshots/editor.png) | ![Panel de formulario rellenado en el inspector](docs/screenshots/formulario.png) |

Las capturas se generan con la app real mediante `npm run screenshots` (ver [Scripts](#scripts)).

## Funciones

**Páginas (panel izquierdo)**
- Abrir un PDF, o varios a la vez (se concatenan).
- Añadir otro PDF al final («Añadir PDF») y arrastrar y soltar archivos sobre la ventana.
- Reordenar páginas arrastrando las miniaturas.
- Rotar a izquierda/derecha (90°), duplicar y eliminar páginas.
- **Selección múltiple** con Ctrl+clic o Shift+clic: rotar, eliminar o **exportar solo las páginas seleccionadas** (barra de acciones sobre la lista).
- Insertar una página en blanco A4 después de la actual.
- Deshacer / rehacer (Ctrl+Z / Ctrl+Y) para todas las operaciones.

**Edición (panel derecho)**
- **Texto**: clic en la página, se escribe el contenido en el inspector; fuente (Helvetica, Times, Courier), tamaño, negrita, color, ancho ajustable, arrastrar para mover.
- **Imagen**: PNG/JPG (cualquier otro formato se convierte a PNG); mover y redimensionar (Shift mantiene la proporción), opacidad. También se puede **pegar una imagen con Ctrl+V** desde el portapapeles.
- **Rectángulo**: dibujar arrastrando; color de relleno, opacidad, **borde con color y grosor** (0–12 pt).
- **Resaltador**: subraya con un color translúcido (como un rotulador); color y opacidad ajustables.
- **Línea**: dibujar arrastrando de un punto a otro; color, opacidad y grosor. Se puede mover y redimensionar desde las esquinas.
- **Duplicar** la anotación seleccionada con Ctrl+D, **copiar/pegar** entre páginas con Ctrl+C / Ctrl+V y **mover con las flechas** (1 pt; con Shift, 10 pt).
- Supr elimina la anotación seleccionada; «Traer al frente».
- **Marca de agua** diagonal en todas las páginas (texto, tamaño, opacidad).
- **Pie de página / encabezado** con texto libre, posición, alineación, tamaño y color. Admite las variables `{n}` (página), `{total}` (total de páginas) y `{title}` (título del documento).
- **Numeración de páginas** (formato, posición, tamaño). Si hay un pie de página abajo, la numeración se desplaza para no solaparse.
- **Metadatos del PDF**: título, autor, asunto y palabras clave.

**Formularios PDF (AcroForm)**
- Al abrir un PDF con campos, el inspector muestra el panel **Formulario**.
- Se admiten campos de **texto** (simples y multilínea), **casilla de verificación**, **desplegable**, **opciones de radio** y **listas de opciones** (simples o múltiples).
- Los valores se aplican al guardar: el PDF resultante se **rellena y aplana** (sin campos editables), con las apariencias generadas por pdf-lib.
- Los campos de solo lectura se muestran deshabilitados y «Limpiar» restablece los valores originales.

**Salida**
- «Guardar PDF» (o Ctrl+S) descarga `<nombre>-editado.pdf`; la exportación de una selección parcial descarga `<nombre>-seleccion.pdf`.
- El zoom (`+` / `-` / `0` para ajustar) y «Ajustar a la ventana» solo afectan a la vista previa.

### Atajos de teclado

| Atajo | Acción |
| --- | --- |
| `Ctrl+S` | Guardar PDF |
| `Ctrl+Z` / `Ctrl+Y` (o `Ctrl+Shift+Z`) | Deshacer / rehacer |
| `Supr` / `Backspace` | Eliminar la anotación seleccionada (o las páginas seleccionadas si no hay anotación) |
| `Ctrl+D` | Duplicar la anotación seleccionada |
| `Ctrl+C` / `Ctrl+V` | Copiar / pegar la anotación seleccionada en la página actual (si hay una imagen en el portapapeles, se inserta) |
| Flechas (`Shift`+flecha) | Mover la anotación 1 pt (10 pt con Shift) |
| `+` / `-` / `0` | Acercar / alejar / ajustar a la ventana |
| `Esc` | Volver a «Seleccionar» y deseleccionar |

## Aplicación instalable (PWA)

Rehoja se puede **instalar como aplicación** desde el icono de instalación del navegador (Chrome/Edge) y **funciona sin conexión**: el service worker precachea la interfaz, pdf-lib, pdf.js y su worker.

- `vite-plugin-pwa` genera `manifest.webmanifest`, `sw.js` y el registro automático (`registerType: 'autoUpdate'`).
- El manifest usa rutas relativas (`start_url: './'`, `scope: './'`) para funcionar igual en `localhost` y en GitHub Pages bajo `/Rehoja/`.
- Iconos en `public/` (192×192, 512×512, máscara y `apple-touch-icon`), regenerables con `npm run icons`.

## Pruebas

```bash
npm test             # 123 comprobaciones del exportador + 33 de formularios (Node, sin navegador)
npm run test:visual  # 18 comprobaciones píxel a píxel contra el PDF original (Chrome + pdf.js + canvas)
npm run test:e2e     # 74 comprobaciones en Chrome headless: edita la app, verifica el PDF descargado y la PWA sin conexión
npm run test:all     # las tres
```

- `test/export.test.mjs` construye PDFs de prueba y verifica con pdf.js el resultado de `buildPdf`: tamaños, rotaciones horneadas, páginas con `/Rotate` propio, CropBox desplazado, posición exacta de textos (incluidas páginas giradas 90/180/270), saltos de línea, acentos, líneas, rectángulos con borde, marca de agua, numeración, pie de página/encabezado con variables, metadatos y tolerancia a errores.
- `test/forms.test.mjs` inspecciona y rellena formularios AcroForm (texto, casilla, desplegable, radio y lista de opciones), comprueba que se aplanan al exportar, la validación de opciones inexistentes, los límites de longitud y la integración con `buildPdf`.
- `test/visual.test.mjs` imprime una página HTML compleja (gradientes, tabla, SVG, imagen PNG, elementos girados, fuentes incrustadas) a PDF con Chrome, la pasa por `buildPdf` con rotaciones de 0/90/180/270° y compara cada página exportada **píxel a píxel** con la original renderizada por pdf.js: las páginas sin girar salen idénticas (diferencia 0) y las giradas difieren menos del 0,05 % de píxeles (solo antialiasing en bordes). Además comprueba que texto, rectángulo e imagen se dibujan exactamente dentro de su recuadro y que no se modifica ni un píxel fuera de ellos.
- `test/e2e.mjs` abre la app compilada en Chrome con `playwright-core`, rellena el formulario, añade texto, rectángulo, resaltado, línea e imagen (incluida la pegada desde el portapapeles), mueve con las flechas, duplica, copia entre páginas, rota, deshace, rehace, selecciona varias páginas y exporta solo una parte, une otro PDF, configura pie de página y metadatos, guarda y comprueba el archivo descargado. También valida el manifest, el service worker y que la app abre y renderiza un PDF **sin conexión**. Al terminar verifica que no haya errores de consola.
- Las pruebas que usan Chrome lo buscan en las rutas habituales de Windows, macOS y Linux. Puedes indicar otra ruta con la variable de entorno `CHROME_PATH` (por ejemplo `CHROME_PATH=/usr/bin/google-chrome npm run test:e2e`).
- Si se intenta cerrar la pestaña con un documento abierto, el navegador pide confirmación para no perder los cambios.

### Integración continua y publicación

- `.github/workflows/ci.yml` ejecuta las tres suites en Ubuntu con Node 24 y Chrome en cada push y pull request a `main`.
- `.github/workflows/deploy.yml` compila y publica `dist/` en GitHub Pages en cada push a `main`. Para la primera publicación hay que activar una vez *Settings → Pages → Source: GitHub Actions* en el repositorio.
- Las etiquetas de versión (`v1.0.0`) se pueden convertir en *Release* desde GitHub con las notas correspondientes.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` / `npm run preview` | Compila a `dist/` (incluida la PWA) y lo sirve localmente |
| `npm run icons` | Regenera los iconos PNG de `public/` con `@napi-rs/canvas` |
| `npm run screenshots` | Compila y genera las capturas reales de `docs/screenshots/` |
| `npm test`, `npm run test:visual`, `npm run test:e2e`, `npm run test:all` | Suites de pruebas |

## Estructura

```
src/
  App.jsx                    estado, historial, selección múltiple, atajos y paneles
  components/PageCanvas.jsx  canvas + capa de anotaciones (mover/redimensionar/dibujar)
  components/FormPanel.jsx   panel para rellenar campos AcroForm
  components/Thumbnail.jsx   miniaturas perezosas
  components/Icons.jsx       iconos SVG
  lib/coords.js              matemática de rotación (página ↔ anotación) y geometría de líneas
  lib/pdfjs.js               apertura y renderizado con pdf.js
  lib/export.js              buildPdf(): genera el PDF final con pdf-lib (sin DOM)
  lib/forms.js               inspección, rellenado y aplanado de formularios AcroForm
  lib/text.js                sanitización de texto y sustitución de variables ({n}, {total}, {title})
  styles.css
public/
  pwa-*.png, apple-touch-icon.png   iconos de la PWA
scripts/
  generate-icons.mjs         genera los iconos de public/
  screenshots.mjs            genera las capturas reales del README
test/
  export.test.mjs            pruebas unitarias/de integración del exportador
  forms.test.mjs             pruebas de formularios AcroForm
  visual.test.mjs            fidelidad píxel a píxel con un PDF real de Chrome
  e2e.mjs                    prueba end-to-end en Chrome (incluye PWA offline)
  chrome.mjs                 localización portable de Chrome
docs/screenshots/            capturas usadas en este README
.github/workflows/           CI y publicación en GitHub Pages
```

### Cómo se genera el PDF

Cada página de salida es una página nueva con el tamaño ya rotado; el contenido de la página original se incrusta como XObject (Form) con la matriz de rotación adecuada (`drawParams`), de modo que el PDF resultante no depende de `/Rotate`. Las anotaciones se guardan en coordenadas de la página tal como se ve (origen arriba-izquierda) y se convierten a coordenadas PDF al dibujarlas. Las páginas con `/Rotate` propio y CropBox desplazado se normalizan usando los datos de pdf.js (`view` y `rotate`).

Antes de incrustar cada PDF de origen, `buildPdf` aplica los valores de su formulario con `fillFormPdf` (pdf-lib): rellena los campos, regenera sus apariencias y los aplana, de modo que el resultado conserva la apariencia del formulario pero sin campos interactivos. Después dibuja las anotaciones (incluidas líneas y bordes), la marca de agua, la numeración y el pie/encabezado, y fija los metadatos del documento.

## Limitaciones conocidas

- Es un editor **por superposición**: se añaden textos, imágenes, rectángulos, resaltados, líneas, marca de agua, numeración y pies de página, pero no se modifica el texto ni los gráficos ya existentes dentro del PDF original.
- Las fuentes son las estándar del PDF (WinAnsi): se admite español y la mayoría de idiomas latinos, pero no emoji, chino, cirílico, etc. Esos caracteres se omiten al exportar.
- Los formularios se rellenan y **se aplanan** al exportar; no se guardan como campos editables. No se ejecutan cálculos, validaciones ni JavaScript propios del PDF, ni se admiten formularios XFA. Los campos de firma, botones e imágenes dentro de formularios no se editan desde el panel.
- Al recomponer las páginas se conserva todo el contenido visual, pero no los elementos interactivos del PDF original (enlaces, marcadores/índices, adjuntos).
- Los PDF protegidos con contraseña no se pueden abrir.

## Licencia

[MIT](LICENSE) © 2026 Cristian Camilo Diaz Ramirez.
