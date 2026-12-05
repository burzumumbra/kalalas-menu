# Kalalas Jus & Café — Menú

Menú digital compartible por código QR y menú impreso trifold para Kalalas Jus & Café (León, Nicaragua).

## Enlaces

| Recurso | URL |
|---------|-----|
| **Menú móvil (QR)** | https://burzumumbra.github.io/kalalas-menu/ |
| **Página del QR** | https://burzumumbra.github.io/kalalas-menu/qr.html |
| **Menú impreso** | `npm run dev` → editor y PDF (ver abajo) |

## Vista previa local

El menú móvil carga datos desde `menu.json`, así que necesitás un servidor local (no funciona abriendo el archivo directamente):

```bash
cd kalalas-menu
python3 -m http.server 8080
```

Abrí http://localhost:8080 en el navegador (o en tu teléfono en la misma red).

## Editor en línea (GitHub Pages)

<https://burzumumbra.github.io/kalalas-menu/editor/> — el mismo editor, sin instalar nada.

- Se puede editar y ver la vista previa sin conectar.
- Para **Publicar** hace falta un token de GitHub (fine-grained) con acceso solo a este repositorio y permiso **Contents: Read and write**. Se pega una vez en el editor y queda guardado en ese navegador ("Olvidar token" lo borra).
- **Publicar** crea un commit con `menu.json` y las fotos nuevas; el sitio se actualiza solo en 1–2 minutos.
- **Imprimir / PDF** abre el diálogo de impresión del navegador: destino "Guardar como PDF", A4 horizontal, sin márgenes, escala 100%, gráficos de fondo activados.
- Quien tenga el token puede modificar el repositorio: no compartirlo, y ponerle fecha de vencimiento.

## Kit de marca

<https://burzumumbra.github.io/kalalas-menu/kit/> — página pública para descargar los logos (SVG y PNG), imágenes para redes sociales, el cartel con QR y el QR suelto, más los colores y tipografías. Incluye un `.zip` con todo.

Los archivos viven en `kit/` y se generan con:

```bash
npm run kit
```

El comando vuelve a trazar los dos logos en vectorial a partir de los originales de baja resolución (`scripts/logo-src/`), arma las piezas con los datos de `menu.json` (dirección, teléfono, eslogan) y actualiza los logos que usa el sitio en `assets/`. Hay que correrlo de nuevo y hacer commit si cambian esos datos.

## Editor del menú impreso (local)

Editor que corre en tu computadora: agregás, editás y quitás productos, secciones, fotos y textos, con vista previa del trifold, y genera el PDF listo para imprimir.

Requisitos: [Node.js](https://nodejs.org) 20 o superior y Google Chrome instalado.

```bash
npm install   # solo la primera vez
npm run dev   # abre http://127.0.0.1:5173/editor/
```

1. **Secciones y productos:** nombre, precio, descripción y nota de cada producto; orden con ↑ ↓; grupos opcionales (ej. Calientes / Fríos); foto y panel del trifold de cada sección.
2. **Textos y contacto:** nombre, eslogan, logo, dirección, teléfono, redes, QR y cinta verde.
3. **Guardar** escribe los cambios en `menu.json` (la versión anterior queda en `menu.backup.json`).
4. **Generar PDF** crea y descarga `out/kalalas-menu.pdf`.

Si un panel se llena, el editor achica la letra y la foto automáticamente; si aun así no cabe, lo marca en rojo: quitá texto o mové una sección a otro panel.

Sin abrir el editor, `npm run pdf` genera el PDF desde `menu.json`.

### Publicar cambios en el menú móvil

`menu.json` es el mismo archivo que usa el menú móvil. Hacé commit y push a `main` y GitHub Pages se actualiza en unos minutos. No hace falta tocar `index.html` para cambios de contenido.

## Código QR

- **Imagen lista para imprimir:** [`assets/qr-menu.png`](assets/qr-menu.png)
- **Regenerar o descargar:** abrí [`qr.html`](qr.html) y usá "Descargar QR (PNG)".
- El QR apunta a: `https://burzumumbra.github.io/kalalas-menu/`

El menú impreso (`kalalas-menu-print.html`) ya incluye el QR en el panel de contacto.

## Imprimir el trifold

1. Generá el PDF con el editor (o `npm run pdf`) y abrilo.
2. Imprimir **doble cara (dúplex)**, tamaño **A4 horizontal**, escala **100%**.
3. Voltear por el **borde corto**.
4. Doblar en 3 por las líneas guía.

**Hoja 1 (afuera):** Panel 1 (solapa) · Contacto · Portada  
**Hoja 2 (adentro):** Paneles 2 · 3 · 4

## Estructura del proyecto

```
index.html              → Menú móvil (destino del QR)
menu.json               → Datos del menú (los escribe el editor)
qr.html                 → Generar / descargar QR
kalalas-menu-print.html → Menú trifold A4 (se arma desde menu.json)
render/print.js         → Dibuja el trifold y ajusta cada panel
editor/                 → Editor local (interfaz + API local)
scripts/build-pdf.mjs   → Genera el PDF con Chrome
assets/
  kalalas-logo-jus.png  → Logo del cafetín
  hostal-rincon-verde.png → Logo del hostal
  qr-menu.png
  fonts/                → Tipografías del impreso
  uploads/              → Fotos subidas desde el editor
```

## Despliegue (GitHub Pages)

El workflow en [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publica el sitio al hacer push a `main`.

**Primera vez:** en el repo de GitHub → Settings → Pages → Source: **GitHub Actions**.
