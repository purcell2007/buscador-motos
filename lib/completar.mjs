// Completa cada anuncio con lo que se deduce de sus propios datos: coordenadas del
// municipio que indica, distancia a la localidad buscada y cilindrada escrita en el texto.
import { readFileSync } from 'node:fs';
import { normal, distanciaKm, ccEscrita, ccDelNombre, pareceMoto } from '../public/comun.js';

const CIUDADES = JSON.parse(readFileSync(new URL('../public/ciudades.json', import.meta.url)));
const porNombre = new Map();
for (const c of CIUDADES) {
  const k = normal(c[0]);
  if (!porNombre.has(k)) porNombre.set(k, []);
  porNombre.get(k).push(c);
}
const ALIAS = { 'sta. c. tenerife': 'santa cruz de tenerife',  alava: 'araba / alava', vizcaya: 'bizkaia', castellon: 'castello', valencia: 'valencia', 'la coruna': 'a coruna', guipuzcoa: 'gipuzkoa',
  gerona: 'girona', baleares: 'illes balears', 'islas baleares': 'illes balears', lerida: 'lleida', orense: 'ourense', tenerife: 'santa cruz de tenerife' };
const prov = (p) => ALIAS[normal(p)] ?? normal(p);

const NOMBRES = { 'san cristobal de la laguna': 'la laguna', eivissa: 'ibiza', 'ciutadella de menorca': 'ciutadella', muskiz: 'san julian de muskiz',
  'vitoria-gasteiz': 'gasteiz / vitoria', siero: 'pola de siero', 'palma de mallorca': 'palma', 'riba-roja de turia': 'ribarroja del turia' };
const junto = (s) => normal(s).replace(/[^a-z0-9]/g, '');

export function situar(ciudad, provincia) {
  const n = NOMBRES[normal(ciudad)] ?? normal(ciudad);
  let c = porNombre.get(n);
  if (!c && provincia && n.length > 3) {
    // "Ejido" → "El Ejido", "Palmas de Gran Canaria" → "Las Palmas de Gran Canaria"
    const p = prov(provincia);
    c = CIUDADES.filter((y) => normal(y[1]) === p && (junto(y[0]).replace(/^(las|los|el|la|as|os|a|o|l)/, '') === junto(n) || y[0].split('/').some((z) => junto(z) === junto(n))));
  }
  c ??= [];
  const x = provincia ? c.find((y) => normal(y[1]) === prov(provincia)) : c.length === 1 ? c[0] : null;
  if (!x && /\s\/\s/.test(ciudad)) return ciudad.split(/\s+\/\s+/).reduce((r, z) => r ?? situar(z, provincia), null);
  return x ? { lat: x[2], lng: x[3], provincia: x[1] } : null;
}

export function completar(x, f) {
  if (x.lat == null && x.ciudad) {
    const s = situar(x.ciudad, x.provincia);
    if (s) { x.lat = s.lat; x.lng = s.lng; x.provincia ??= s.provincia; }
  }
  const d = distanciaKm(f, x);
  x.dist = d == null ? null : Math.round(d);
  x.cc ??= ccEscrita(x.titulo) ?? ccEscrita(x.descripcion);
  x.moto = pareceMoto(x);
  if (x.estado == null && x.km >= 500) x.estado = 'usada';
  x.ccNombre = x.cc == null ? ccDelNombre([x.titulo, x.modelo].filter(Boolean).join(' ')) : null;
  return x;
}

const INE = ['', 'araba / alava', 'albacete', 'alicante', 'almeria', 'avila', 'badajoz', 'illes balears', 'barcelona', 'burgos', 'caceres', 'cadiz', 'castello',
  'ciudad real', 'cordoba', 'a coruna', 'cuenca', 'girona', 'granada', 'guadalajara', 'gipuzkoa', 'huelva', 'huesca', 'jaen', 'leon', 'lleida', 'la rioja', 'lugo',
  'madrid', 'malaga', 'murcia', 'navarra', 'ourense', 'asturias', 'palencia', 'las palmas', 'pontevedra', 'salamanca', 'santa cruz de tenerife', 'cantabria',
  'segovia', 'sevilla', 'soria', 'tarragona', 'teruel', 'toledo', 'valencia', 'valladolid', 'bizkaia', 'zamora', 'zaragoza', 'ceuta', 'melilla'];

// Códigos de las provincias con algún municipio dentro del radio, de cerca a lejos.
export function provinciasCerca(f, radio) {
  const min = new Map();
  for (const [, p, lat, lng] of CIUDADES) {
    const d = distanciaKm(f, { lat, lng });
    if (d <= radio && d < (min.get(p) ?? Infinity)) min.set(p, d);
  }
  return [...min].sort((a, b) => a[1] - b[1]).map(([p]) => INE.indexOf(normal(p))).filter((n) => n > 0);
}
