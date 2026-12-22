# Buscador de motos

Web que busca motos nuevas y de segunda mano en **Wallapop** y **Motos.net** a la vez, en directo, y une los anuncios repetidos quedándose con el más barato. No usa dependencias: solo Node.js 20 o superior.

## Ponerla en marcha

```bash
npm start
```

Se abre en http://localhost:3000. Las pruebas se ejecutan con `npm test`.

## Publicarla en internet

Necesita un servidor que ejecute Node (no vale un alojamiento solo de archivos), porque es el servidor quien consulta los portales. Incluye `Dockerfile` y `render.yaml`: en Render, por ejemplo, se conecta el repositorio como *Blueprint* y se publica solo. El navegador solo da la ubicación si la web usa HTTPS.

- `PORT`: puerto (3000 por defecto).
- `TRUST_PROXY=1`: si hay un proxy delante, para contar bien las búsquedas por visitante.

## Cómo decide

- **Repetidos.** Dos anuncios de portales distintos son la misma moto si coinciden el modelo y la zona y, además, el año y los kilómetros o el precio. Si falta un dato, se lee la ficha antes de decidir. Dentro de un mismo portal solo se unen las copias exactas, porque los concesionarios repiten texto en motos distintas.
- **Datos.** Solo se muestran los que da el anuncio. Si falta alguno que pide un filtro, el anuncio se aparta y la web avisa.
- **Recambios.** Se descartan por el título; alguno puede colarse.

## Portales

| Portal | Situación |
|---|---|
| Wallapop | En directo. Usa la búsqueda interna de su web, que no está documentada y puede cambiar. |
| Motos.net | En directo, leyendo su página de resultados. Rechaza las consultas desde Render (403): entonces la web ofrece un enlace a su página con los mismos filtros y no insiste en 10 minutos. Sus condiciones reservan los derechos sobre el contenido. |
| Milanuncios | Bloquea las consultas automáticas con un captcha. Se abre la búsqueda en su web. |
| Facebook Marketplace | Prohíbe la recogida automática sin permiso escrito. Se abre la búsqueda en su web. |
| eBay | Su API oficial (Browse) exige aprobación de eBay Partner Network y contrato para usarla en producción. Mientras tanto se abre la búsqueda en su web. |

Antes de darle un uso público amplio o comercial conviene pedir permiso a los portales. Para añadir otro, crea un archivo en `lib/portales/` y ponlo en `lib/portales/index.mjs`.

Localidades: [GeoNames](https://www.geonames.org/) (CC BY 4.0), con el paquete `cities.json`. Tipografía: Overpass (OFL).
