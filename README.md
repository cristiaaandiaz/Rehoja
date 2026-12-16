# Rehoja — editor de PDF 100 % local

**Rehoja** (de «rehacer la hoja») es un aplicativo que se usa en el navegador para editar archivos PDF sin subirlos a ningún servidor: tus documentos nunca salen del equipo. Está construido sobre proyectos de código abierto:

- **[pdf-lib](https://pdf-lib.js.org/)** — composición y generación del PDF final.
- **[pdf.js](https://mozilla.github.io/pdf.js/)** (Mozilla) — visualización y miniaturas.
- **React + Vite** — interfaz.

> Repositorio: <https://github.com/cristiaaandiaz/Rehoja>

## Cómo usarlo

Requisitos: Node.js 20 o superior (probado con Node 26).

```bash
git clone https://github.com/cristiaaandiaz/Rehoja.git
cd Rehoja
npm install        # solo la primera vez
npm run dev        # abre la app en http://localhost:5173
```

En Windows también puedes hacer doble clic en `Iniciar Editor PDF.cmd` (instala las dependencias la primera vez y arranca la app).

Para generar la versión de producción:

```bash
npm run build      # deja los archivos en dist/
npm run preview    # sirve dist/ en http://localhost:4173
```

La carpeta `dist/` se puede servir con cualquier servidor estático. Los PDF **nunca salen del equipo**: todo el procesamiento ocurre en el navegador.

## Funciones

**Páginas (panel izquierdo)**
- Abrir un PDF, o varios a la vez (se concatenan).
- Añadir otro PDF al final («Añadir PDF») y arrastrar y soltar archivos sobre la ventana.
- Reordenar páginas arrastrando las miniaturas.
- Rotar a izquierda/derecha (90°), duplicar y eliminar páginas.
- Insertar una página en blanco A4 después de la actual.
- Deshacer / rehacer (Ctrl+Z / Ctrl+Y) para todas las operaciones.

**Edición (panel derecho)**
- **Texto**: clic en la página, se escribe el contenido en el inspector; fuente (Helvetica, Times, Courier), tamaño, negrita, color, ancho ajustable, arrastrar para mover.
- **Imagen**: PNG/JPG (cualquier otro formato se convierte a PNG); mover y redimensionar (Shift mantiene la proporción), opacidad.
- **Rectángulo**: dibujar arrastrando; color y opacidad.
- Supr elimina la anotación seleccionada; «Traer al frente».
- **Marca de agua** diagonal en todas las páginas (texto, tamaño, opacidad).
- **Numeración de páginas** (formato, posición, tamaño).

**Salida**
- «Guardar PDF» (o Ctrl+S) descarga `<nombre>-editado.pdf`.
- El zoom y «Ajustar a la ventana» solo afectan a la vista previa.

## Pruebas

```bash
npm test             # 111 comprobaciones del motor de exportación (Node, sin navegador)
npm run test:visual  # 18 comprobaciones píxel a píxel contra el PDF original (Chrome + pdf.js + canvas)
npm run test:e2e     # 38 comprobaciones en Chrome headless: edita la app y verifica el PDF descargado
npm run test:all     # las tres
```

- `test/export.test.mjs` construye PDFs de prueba y verifica con pdf.js el resultado de `buildPdf`: tamaños, rotaciones horneadas, páginas con `/Rotate` propio, CropBox desplazado, posición exacta de textos (incluidas páginas giradas 90/180/270), saltos de línea, acentos, marca de agua, numeración y tolerancia a errores.
- `test/visual.test.mjs` imprime una página HTML compleja (gradientes, tabla, SVG, imagen PNG, elementos girados, fuentes incrustadas) a PDF con Chrome, la pasa por `buildPdf` con rotaciones de 0/90/180/270° y compara cada página exportada **píxel a píxel** con la original renderizada por pdf.js: las páginas sin girar salen idénticas (diferencia 0) y las giradas difieren menos del 0,05 % de píxeles (solo antialiasing en bordes). Además comprueba que texto, rectángulo e imagen se dibujan exactamente dentro de su recuadro y que no se modifica ni un píxel fuera de ellos.
- `test/e2e.mjs` abre la app compilada en Chrome (usa `playwright-core` y el Chrome instalado en `C:\Program Files\Google\Chrome\Application\chrome.exe`; si tu Chrome está en otra ruta, ajusta la constante `CHROME`), añade texto, rectángulo e imagen, mueve/redimensiona, rota, deshace, rehace, une otro PDF, guarda y comprueba el archivo descargado y que no haya errores de consola.
- Si se intenta cerrar la pestaña con un documento abierto, el navegador pide confirmación para no perder los cambios.

## Estructura

```
src/
  App.jsx                    estado, historial, paneles y acciones
  components/PageCanvas.jsx  canvas + capa de anotaciones (mover/redimensionar/dibujar)
  components/Thumbnail.jsx   miniaturas perezosas
  components/Icons.jsx       iconos SVG
  lib/coords.js              matemática de rotación (página ↔ anotación)
  lib/pdfjs.js               apertura y renderizado con pdf.js
  lib/export.js              buildPdf(): genera el PDF final con pdf-lib (sin DOM)
  styles.css
test/
  export.test.mjs            pruebas unitarias/de integración del exportador
  visual.test.mjs            fidelidad píxel a píxel con un PDF real de Chrome
  e2e.mjs                    prueba end-to-end en Chrome
```

### Cómo se genera el PDF

Cada página de salida es una página nueva con el tamaño ya rotado; el contenido de la página original se incrusta como XObject (Form) con la matriz de rotación adecuada (`drawParams`), de modo que el PDF resultante no depende de `/Rotate`. Las anotaciones se guardan en coordenadas de la página tal como se ve (origen arriba-izquierda) y se convierten a coordenadas PDF al dibujarlas. Las páginas con `/Rotate` propio y CropBox desplazado se normalizan usando los datos de pdf.js (`view` y `rotate`).

## Limitaciones conocidas

- Es un editor **por superposición**: se añaden textos, imágenes, rectángulos, marca de agua y numeración, pero no se modifica el texto ni los gráficos ya existentes dentro del PDF original.
- Las fuentes son las estándar del PDF (WinAnsi): se admite español y la mayoría de idiomas latinos, pero no emoji, chino, cirílico, etc. Esos caracteres se omiten al exportar.
- Al recomponer las páginas se conserva todo el contenido visual, pero no los elementos interactivos del PDF original (campos de formulario, enlaces, marcadores/índices, adjuntos).
- Los PDF protegidos con contraseña no se pueden abrir.
