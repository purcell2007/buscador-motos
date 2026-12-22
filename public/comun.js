// Lógica compartida por el servidor, el navegador y las pruebas.

export const normal = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function distanciaKm(a, b) {
  if (![a?.lat, a?.lng, b?.lat, b?.lng].every(Number.isFinite)) return null;
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Cilindrada escrita literalmente en el anuncio ("125 cc", "600cm3").
export function ccEscrita(texto) {
  const m = normal(texto).match(/(?:^|[^\d.,])(\d{1,2}[.]\d{3}|\d{2,4})\s*(?:cc\b|c\.c\.?|cm3|cm³|centimetros cubicos)/);
  const n = m ? Number(m[1].replace('.', '')) : null;
  return n >= 49 && n <= 2500 ? n : null;
}

// Número del nombre comercial ("CBR 600", "R1250 GS"). Solo sirve para filtrar:
// nunca se enseña como si fuera la cilindrada declarada en el anuncio.
const CC_RARAS = new Set([49, 748, 749, 796, 821, 848, 899, 916, 937, 959, 996, 998, 999, 1098, 1198, 1199, 1299]);
export function ccDelNombre(titulo) {
  const re = /(?:^|[^\d.,])(\d{2,4})(?![\d]|[.,]\d|\s*(?:km|kms|€|e\b|eur|cv|kw|kg|ano|h\b))/g;
  for (const [, d] of normal(titulo).matchAll(re)) {
    const n = Number(d);
    if (CC_RARAS.has(n) || n === 50 || n === 80 || n === 90 || (n >= 100 && n <= 1950 && n % 5 === 0)) return n;
  }
  return null;
}

// Kilómetros escritos en el anuncio, solo si no hay duda de cuáles son.
export function kmEscritos(texto) {
  const v = new Set();
  const t = normal(texto).replace(/\n/g, ' ');
  for (const m of t.matchAll(/(?<![\d.,])(\d{1,3}(?:[. ]\d{3})+|\d{1,6})\s*(mil\s*)?(?:kms?\b|kilometros)/g)) {
    const antes = t.slice(Math.max(0, m.index - 24), m.index);
    if (/cada|cambio|cambiad|revis|hace|ultim|garantia|a los|desde|autonomia|menos de|hasta|limite|aceite|ruedas|proxim/.test(antes)) continue;
    const n = Number(m[1].replace(/\D/g, '')) * (m[2] ? 1000 : 1);
    if (/^(19|20)\d\d$/.test(m[1])) continue; // "año 2025 km 5000"
    if (n >= 100 && n <= 300000) v.add(n);
  }
  return v.size === 1 ? [...v][0] : null;
}

// Año escrito en el título o, con palabras claras, en la descripción.
export function anoEscrito(texto) {
  const [titulo, ...resto] = normal(texto).split('\n');
  const tope = new Date().getFullYear() + 1;
  const buenos = (it) => new Set([...it].map((m) => Number(m[1])).filter((n) => n >= 1950 && n <= tope));
  const t = buenos(titulo.matchAll(/(?:^|[^\d.,])((?:19|20)\d{2})(?![\d]|[.,]\d|\s*(?:€|eur|km))/g));
  if (t.size) return t.size === 1 ? [...t][0] : null;
  const d = buenos(resto.join(' ').matchAll(/(?:ano|matriculada en|matriculada el|matriculacion|es del|del ano)\s*:?\s*(?:de |del )?((?:19|20)\d{2})\b/g));
  return d.size === 1 ? [...d][0] : null;
}

// Recambios y ropa que los vendedores cuelan en la categoría de motos.
const NO_ES_MOTO = /^\W*(?:(?:se )?vend[eo] )?(?:\d+ )?(?:zapatillas?|zapatos?|cubre ?\w*|camaras?|scooter de movilidad|set de|suspension|parabrisas|mando|pantalones|gafas|escapes|bolsas?|collarin|lavadora|motorola|elevador|cubrecarter|rotor|carcasas?|alfombrilla|fueraborda|cubremanos|barras?|casco|cascos|intermitentes?|tijas?|tapas?|linea de escape|linea completa|bombas?|embrague|discos?|pastillas|pinzas?|pistones?|piston|cilindro|culata|ciguenal|carburador(?:es)?|centralita|cuadro|cuentakilometros|estriberas?|colin|guardabarros|manetas?|punos|basculante|chasis|radiador|catalizador|silenciador|colectores?|cadena|corona|pinon|variador|correa|filtros?|aceite|alarma|antirrobo|candado|pata de cabra|pantalla|quilla|tapon|topcase|top case|respaldo|kit|juego de|lote de|accesorios|camiseta|sudadera|traje|peto|libro|poster|maqueta|despiece|recambio|recambios|piezas?|guantes|chaqueta|cazadora|mono|botas|pantalon|maleta|maletas|baul|alforjas|escape|tubo de escape|cupula|llantas?|ruedas?|neumaticos?|asiento|faro|deposito|carenado|carenados|espejos?|retrovisor|retrovisores|manillar|soporte|soportes|remolque|patinete|porta ?equipajes?|parrilla|defensas?|funda|intercomunicador|motor|plasticos|horquilla|amortiguador|bateria|cargador|manual|caballete|kit|topes|busco|compro|se busca|alquiler|alquilo)\b|\b(?:infantil|para ninos|de juguete|miniatura|despiece|patinete)\b/;
export const pareceMoto = (x) => !NO_ES_MOTO.test(normal(x.titulo));

const plano = (s) => normal(s).replace(/[^a-z0-9]+/g, '');
export function contiene(x, q) {
  if (!q) return true;
  const nombre = plano([x.marca, x.titulo, x.modelo].filter(Boolean).join(' '));
  const todo = nombre + plano(x.descripcion);
  // El modelo ("mt07") tiene que estar en el título; la marca puede estar en el texto.
  return normal(q).split(/\s+/).map(plano).filter(Boolean).every((p) => (/\d/.test(p) ? nombre : todo).includes(p));
}

const VACIAS = new Set(('moto motos vendo vende se de del la el los las en con y o por para cc venta segunda mano ocasion oportunidad urgente ' +
  'perfecto estado impecable nueva nuevo muy buen buena scooter motocicleta ano km kms version abs a2 a1 carnet garantia oficial naked trail custom ' +
  'negra negro blanca blanco roja rojo azul gris plata verde amarilla amarillo naranja').split(' '));

const palabras = (s) => normal(s).replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(/[^a-z0-9]+/).filter(Boolean);

function huella(x) {
  const titulo = palabras(x.titulo).filter((p) => !VACIAS.has(p) && !/^(19|20)\d\d$/.test(p));
  return { x, titulo: new Set(titulo), texto: palabras(x.descripcion).join(' ') };
}

const comunes = (a, b) => { let c = 0; for (const p of a) if (b.has(p)) c++; return c; };
const cerca = (a, b, km) => {
  const d = distanciaKm(a, b);
  return d != null ? d <= km : !!a.ciudad && normal(a.ciudad) === normal(b.ciudad);
};

function mismoModelo(A, B) {
  const c = comunes(A.titulo, B.titulo), menor = Math.min(A.titulo.size, B.titulo.size);
  return { parte: menor >= 2 ? c / menor : 0, total: c / (A.titulo.size + B.titulo.size - c || 1) };
}

// ¿Son la misma moto? Los concesionarios repiten título y texto en motos distintas,
// así que parecerse no basta: tienen que coincidir también los datos.
export function mismoAnuncio(A, B) {
  if (!A.x) A = huella(A);
  if (!B.x) B = huella(B);
  const a = A.x, b = B.x;
  if (a.year && b.year && a.year !== b.year) return false;
  const mismoPrecio = !!a.precio && a.precio === b.precio;
  if (a.portal === b.portal) {
    // En el mismo portal: solo si es una copia exacta.
    return mismoPrecio && a.km === b.km && A.texto === B.texto && normal(a.titulo) === normal(b.titulo) && cerca(a, b, 5) &&
      (A.texto.length > 40 || a.km > 100);
  }
  if (!a.precio || !b.precio || Math.max(a.precio, b.precio) > 2 * Math.min(a.precio, b.precio) || !cerca(a, b, 40)) return false;
  if (a.cc && b.cc && Math.abs(a.cc - b.cc) > 0.15 * Math.max(a.cc, b.cc)) return false;
  const { parte, total } = mismoModelo(A, B);
  const hayKm = a.km != null && b.km != null;
  if (hayKm && a.km > 100 && a.km === b.km) return parte >= 0.5;
  if (parte < 1 && total < 0.7) return false;
  if (hayKm && Math.min(a.km, b.km) > 100) return !!a.year && a.year === b.year && Math.abs(a.km - b.km) <= 0.03 * a.km;
  return mismoPrecio && !!a.year && a.year === b.year;
}

// Anuncios que podrían ser la misma moto que otro de otro portal, pero a los que les
// falta el año o los kilómetros: conviene leer su ficha antes de decidir.
export function dudosos(lista, tope = 24) {
  const h = lista.map(huella);
  return h.filter((A) => (A.x.km == null || A.x.year == null) && !A.x.leido && A.x.ref && h.some((B) => {
    const a = A.x, b = B.x;
    if (a.portal === b.portal || !a.precio || !b.precio || Math.max(a.precio, b.precio) > 1.5 * Math.min(a.precio, b.precio)) return false;
    if (a.year && b.year && a.year !== b.year) return false;
    return cerca(a, b, 40) && mismoModelo(A, B).parte === 1;
  })).slice(0, tope).map((A) => A.x);
}

// Junta los anuncios repetidos y devuelve uno por moto: el disponible más barato.
export function sinRepetir(lista) {
  const vistos = new Set();
  const grupos = [];
  for (const x of lista) {
    if (vistos.has(x.id)) continue;
    vistos.add(x.id);
    const h = huella(x);
    const g = grupos.find((g) => g.some((o) => mismoAnuncio(o, h)));
    if (g) g.push(h); else grupos.push([h]);
  }
  return grupos.map((g) => {
    const orden = g.map((h) => h.x).sort((a, b) =>
      Number(!!a.reservado) - Number(!!b.reservado) || (a.precio || Infinity) - (b.precio || Infinity) || b.imagenes.length - a.imagenes.length);
    const x = { ...orden[0], repetidos: orden.slice(1) };
    // Es la misma moto: lo que un anuncio calla lo puede decir el otro.
    for (const o of x.repetidos) for (const k of ['year', 'km', 'cc', 'cv', 'marca', 'estado', 'vendedor']) x[k] ??= o[k];
    return x;
  });
}

export const RADIOS = [5, 10, 25, 50, 75, 100, 150, 200, 300, 400, 500, 0]; // 0 = toda España

// Devuelve 'si', 'no' o 'falta' (el anuncio no da un dato que el filtro necesita).
export function cumple(x, f) {
  const ya = (k) => x.verificados?.includes(k); // el propio portal ya aplicó ese filtro
  const rango = (k, v, min, max) => !(min || max) ? 'si' : v == null ? (ya(k) ? 'si' : 'falta') : (min && v < min) || (max && v > max) ? 'no' : 'si';
  const igual = (k, v, q) => !q ? 'si' : v == null ? (ya(k) ? 'si' : 'falta') : v === q ? 'si' : 'no';
  const r = [
    contiene(x, f.q) ? 'si' : x.verificados?.includes('q') ? 'si' : 'no',
    ya('cc') && x.cc == null ? 'si' : rango('cc', x.cc ?? x.ccNombre, f.ccMin, f.ccMax),
    rango('precio', x.precio, f.pMin, f.pMax), rango('year', x.year, f.yMin, f.yMax), rango('km', x.km, 0, f.kmMax),
    igual('estado', x.estado, f.estado), igual('vendedor', x.vendedor, f.vendedor),
    f.radio && f.lat != null ? rango('dist', x.dist, 0, f.radio) : 'si',
  ];
  return r.includes('no') ? 'no' : r.includes('falta') ? 'falta' : 'si';
}
