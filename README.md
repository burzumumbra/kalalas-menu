# Kalala Juice & Café — Menú

Menú digital compartible por código QR y menú impreso trifold para Kalala Juice & Café (León, Nicaragua).

## Enlaces

| Recurso | URL |
|---------|-----|
| **Menú móvil (QR)** | https://burzumumbra.github.io/kalalas-menu/ |
| **Página del QR** | https://burzumumbra.github.io/kalalas-menu/qr.html |
| **Menú impreso** | Abrir `kalalas-menu-print.html` en el navegador |

## Vista previa local

El menú móvil carga datos desde `menu.json`, así que necesitás un servidor local (no funciona abriendo el archivo directamente):

```bash
cd kalalas-menu
python3 -m http.server 8080
```

Abrí http://localhost:8080 en el navegador (o en tu teléfono en la misma red).

## Editar el menú

1. Editá [`menu.json`](menu.json) — precios, nombres, descripciones y secciones.
2. Hacé commit y push a `main`.
3. GitHub Pages se actualiza automáticamente en unos minutos.

No hace falta tocar `index.html` para cambios de contenido.

## Código QR

- **Imagen lista para imprimir:** [`assets/qr-menu.png`](assets/qr-menu.png)
- **Regenerar o descargar:** abrí [`qr.html`](qr.html) y usá "Descargar QR (PNG)".
- El QR apunta a: `https://burzumumbra.github.io/kalalas-menu/`

El menú impreso (`kalalas-menu-print.html`) ya incluye el QR en el panel de contacto.

## Imprimir el trifold

1. Abrí `kalalas-menu-print.html` en Chrome o Safari.
2. Imprimir **doble cara (dúplex)**, tamaño **A4 horizontal**, escala **100%**.
3. Voltear por el **borde corto**.
4. Doblar en 3 por las líneas guía.

**Hoja 1 (afuera):** Portada · Contacto · Cafés  
**Hoja 2 (adentro):** Salados · Dulces · Smoothies

## Estructura del proyecto

```
index.html              → Menú móvil (destino del QR)
menu.json               → Datos del menú (editar aquí)
qr.html                 → Generar / descargar QR
kalalas-menu-print.html → Menú trifold A4 para imprimir
assets/
  kalalas-logo.png
  qr-menu.png
```

## Despliegue (GitHub Pages)

El workflow en [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publica el sitio al hacer push a `main`.

**Primera vez:** en el repo de GitHub → Settings → Pages → Source: **GitHub Actions**.
