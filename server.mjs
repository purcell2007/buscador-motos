import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { PORTALES } from './lib/portales/index.mjs';
import { ErrorPortal, PortalCerrado } from './lib/http.mjs';
import { completar } from './lib/completar.mjs';

const PUBLICO = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const CACHE_MS = 5 * 60_000;
const cache = new Map();
const visitas = new Map();
const cerrados = new Map(); // portales que han rechazado la consulta: no se insiste en 10 minutos

const SEGURIDAD = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'self'",
};

function enviar(req, res, estado, tipo, cuerpo, extra = {}) {
  const comprimir = /gzip/.test(req.headers['accept-encoding'] ?? '') && !/font/.test(tipo) && cuerpo.length > 1000;
  res.writeHead(estado, { 'Content-Type': tipo, Vary: 'Accept-Encoding', ...SEGURIDAD, ...(comprimir && { 'Content-Encoding': 'gzip' }), ...extra });
  res.end(req.method === 'HEAD' ? undefined : comprimir ? gzipSync(cuerpo) : cuerpo);
}
const json = (req, res, estado, datos) => enviar(req, res, estado, TIPOS['.json'], JSON.stringify(datos), { 'Cache-Control': 'no-store' });

const num = (v, min, max) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null; };
function filtros(p) {
  return {
    q: (p.get('q') ?? '').slice(0, 80).trim(),
    ccMin: num(p.get('ccMin'), 0, 3000), ccMax: num(p.get('ccMax'), 0, 3000),
    pMin: num(p.get('pMin'), 0, 1e6), pMax: num(p.get('pMax'), 0, 1e6),
    yMin: num(p.get('yMin'), 1900, 2100), yMax: num(p.get('yMax'), 1900, 2100), kmMax: num(p.get('kmMax'), 0, 1e6),
    lat: num(p.get('lat'), -90, 90), lng: num(p.get('lng'), -180, 180), radio: num(p.get('radio'), 0, 500) ?? 0,
    estado: ['nueva', 'usada'].includes(p.get('estado')) ? p.get('estado') : null,
    vendedor: ['particular', 'profesional'].includes(p.get('vendedor')) ? p.get('vendedor') : null,
    orden: ['precio', 'cerca', 'recientes'].includes(p.get('orden')) ? p.get('orden') : 'recientes',
  };
}

// Tope por visitante, para que la web no castigue a los portales.
function demasiadas(req) {
  const ip = (process.env.TRUST_PROXY ? req.headers['x-forwarded-for']?.split(',')[0].trim() : null) || req.socket.remoteAddress;
  const minuto = Math.floor(Date.now() / 60_000);
  const v = visitas.get(ip);
  if (visitas.size > 5000) visitas.clear();
  if (!v || v.minuto !== minuto) { visitas.set(ip, { minuto, n: 1 }); return false; }
  return ++v.n > 240;
}

// Repite la última respuesta durante unos minutos en vez de volver a pedirla al portal.
function recordar(partes, pedirlo) {
  const clave = JSON.stringify(partes);
  let g = cache.get(clave);
  if (!g || g.hasta < Date.now()) {
    g = { hasta: Date.now() + CACHE_MS, promesa: pedirlo() };
    cache.delete(clave);
    cache.set(clave, g);
    if (cache.size > 800) cache.delete(cache.keys().next().value);
    g.promesa.catch(() => cache.delete(clave));
  }
  return g.promesa;
}

async function anuncios(req, res, p) {
  const portal = PORTALES.find((x) => x.id === p.get('portal'));
  if (!portal) return json(req, res, 404, { error: 'Portal desconocido' });
  if (demasiadas(req)) return json(req, res, 429, { error: 'Demasiadas búsquedas seguidas. Espera un minuto.' });
  const f = filtros(p);
  const cursor = (p.get('cursor') ?? '').slice(0, 6000) || null;
  const cerrado = () => json(req, res, 503, { cerrado: true, enlace: portal.enlace?.(f) ?? null, error: 'No permite mostrar sus anuncios aquí ahora mismo.' });
  if (cerrados.get(portal.id) > Date.now()) return cerrado();
  try {
    json(req, res, 200, await recordar([portal.id, f, cursor], async () => {
      const r = await portal.buscar(f, cursor);
      return { ...r, items: r.items.map((x) => completar(x, f)) };
    }));
  } catch (e) {
    console.error(`[${portal.id}]`, e.message);
    if (e instanceof PortalCerrado) { cerrados.set(portal.id, Date.now() + 10 * 60_000); return cerrado(); }
    json(req, res, 502, { error: e instanceof ErrorPortal ? e.message : 'No se ha podido leer la respuesta del portal.' });
  }
}

async function detalle(req, res, p) {
  const portal = PORTALES.find((x) => x.id === p.get('portal'));
  if (!portal) return json(req, res, 404, { error: 'Portal desconocido' });
  if (demasiadas(req)) return json(req, res, 429, { error: 'Demasiadas consultas seguidas. Espera un minuto.' });
  try {
    json(req, res, 200, await recordar([portal.id, 'ficha', p.get('ref')], () => portal.detalle(p.get('ref') ?? '')));
  } catch (e) {
    console.error(`[${portal.id}] detalle`, e.message);
    json(req, res, 502, { error: e instanceof ErrorPortal ? e.message : 'No se ha podido leer el anuncio.' });
  }
}

export const servidor = http.createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return json(req, res, 405, { error: 'Método no permitido' });
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/portales') return json(req, res, 200, PORTALES.map(({ id, nombre }) => ({ id, nombre })));
    if (url.pathname === '/api/anuncios') return await anuncios(req, res, url.searchParams);
    if (url.pathname === '/api/detalle') return await detalle(req, res, url.searchParams);
    if (url.pathname === '/salud') return json(req, res, 200, { ok: true });
    const ruta = normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    const archivo = join(PUBLICO, ruta);
    if (!archivo.startsWith(PUBLICO)) return json(req, res, 404, { error: 'No encontrado' });
    const cuerpo = await readFile(archivo);
    enviar(req, res, 200, TIPOS[extname(archivo)] ?? 'application/octet-stream', cuerpo,
      { 'Cache-Control': /fonts|ciudades/.test(ruta) ? 'public, max-age=604800' : 'no-cache' });
  } catch (e) {
    if (['ENOENT', 'EISDIR'].includes(e.code) || e instanceof URIError) return enviar(req, res, 404, 'text/plain; charset=utf-8', 'Página no encontrada');
    console.error(e);
    json(req, res, 500, { error: 'Error interno' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.env.PORT) || 3000;
  servidor.listen(puerto, () => console.log(`Buscador de motos en http://localhost:${puerto}`));
}
