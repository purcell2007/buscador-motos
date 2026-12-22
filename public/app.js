import { normal, distanciaKm, sinRepetir, dudosos, cumple, ccDelNombre, RADIOS } from './comun.js';

const $ = (id) => document.getElementById(id);
const form = $('busqueda');
const nf = new Intl.NumberFormat('es-ES', { useGrouping: 'always' });
const euros = (n) => (n ? `${nf.format(n)} €` : 'Precio no indicado');
const TODA = RADIOS.length - 1; // última posición: toda España
const TOPE = 1000; // anuncios leídos como máximo en una búsqueda
const TANDA = 3; // páginas de cada portal por tanda

const CILINDRADAS = [['Todas', '', ''], ['50', '', 50], ['125', 51, 125], ['126 a 400', 126, 400], ['401 a 700', 401, 700], ['701 a 1.000', 701, 1000], ['Más de 1.000', 1001, '']];
const MARCAS = ['Aprilia', 'Benelli', 'Beta', 'BMW', 'Derbi', 'Ducati', 'Gas Gas', 'Harley Davidson', 'Honda', 'Husqvarna', 'Indian', 'Kawasaki', 'Keeway', 'KTM', 'Kymco',
  'Montesa', 'Moto Guzzi', 'MV Agusta', 'Peugeot', 'Piaggio', 'Rieju', 'Royal Enfield', 'Sherco', 'Suzuki', 'SYM', 'Triumph', 'Vespa', 'Voge', 'Yamaha', 'Zontes'];

// Crea elementos con texto seguro: nada de lo que viene de un anuncio se interpreta como HTML.
function h(etiqueta, props = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'clase') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.flat().filter((x) => x != null && x !== false));
  return e;
}
const segura = (u) => (/^https:\/\//i.test(u ?? '') || /^data:image\/jpeg;base64,/.test(u ?? '') ? u : null);
const fuera = (url, ...hijos) => h('a', { href: segura(url), target: '_blank', rel: 'noopener noreferrer' }, ...hijos);

/* ---------- Estado ---------- */
let portales = [];
let lugar = null; // { nombre, provincia, lat, lng }
let vuelta = 0; // identifica la búsqueda en curso
let anuncios = new Map();
let fuentes = {}; // por portal: { cursor, fin, error, leidos }
let visibles = [];
let pintados = 0;
let verFaltan = false;
let cargando = false;

const leerMios = () => { try { return JSON.parse(localStorage.getItem('mis-anuncios')) ?? []; } catch { return []; } };
const guardarMios = (l) => localStorage.setItem('mis-anuncios', JSON.stringify(l));

function filtros() {
  const n = (id) => Number($(id).value) || null;
  const radio = lugar ? RADIOS[$('radio').value] : 0;
  return { q: $('q').value.trim(), ccMin: n('ccMin'), ccMax: n('ccMax'), pMin: n('pMin'), pMax: n('pMax'), yMin: n('yMin'), yMax: n('yMax'), kmMax: n('kmMax'),
    estado: $('estado').value || null, vendedor: $('vendedor').value || null, orden: $('orden').value, radio, lat: lugar?.lat ?? null, lng: lugar?.lng ?? null };
}
const nombrePortal = (id) => portales.find((p) => p.id === id)?.nombre ?? { facebook: 'Facebook Marketplace', milanuncios: 'Milanuncios' }[id] ?? 'su web';
const activos = () => portales.filter((p) => $(`p-${p.id}`)?.checked);

/* ---------- Búsqueda ---------- */
async function pagina(portal, f, mia) {
  const s = fuentes[portal.id];
  const p = new URLSearchParams({ portal: portal.id });
  for (const [k, v] of Object.entries(f)) if (v != null && v !== '' && v !== 0) p.set(k, v);
  if (s.cursor) p.set('cursor', s.cursor);
  try {
    const r = await fetch(`api/anuncios?${p}`);
    const d = await r.json();
    if (mia !== vuelta) return false;
    if (d.cerrado) { s.cerrado = true; s.enlace = d.enlace; }
    if (!r.ok) throw new Error(d.error);
    for (const x of d.items) if (!anuncios.has(x.id)) anuncios.set(x.id, x);
    s.leidos += d.items.length;
    s.cursor = d.next;
    s.fin = !d.next;
    s.error = null;
  } catch (e) {
    if (mia !== vuelta) return false;
    s.error = e instanceof TypeError || e instanceof SyntaxError ? 'No hay conexión con el buscador.' : e.message;
    s.fin = true;
  }
  return !s.fin;
}

async function traer(paginas) {
  const mia = vuelta, f = filtros();
  cargando = true;
  estadoCarga();
  await Promise.all(activos().map(async (p) => {
    for (let i = 0; i < paginas && !fuentes[p.id].fin && anuncios.size < TOPE; i++) {
      if (!await pagina(p, f, mia)) { if (mia === vuelta) pintar(); return; }
      pintar();
    }
  }));
  if (mia !== vuelta) return;
  await comprobarRepetidos(mia);
  if (mia !== vuelta) return;
  cargando = false;
  pintar();
}

// Lee la ficha de los anuncios que podrían estar también en otro portal.
async function comprobarRepetidos(mia) {
  const cola = dudosos([...anuncios.values()].filter((x) => cumple(x, filtros()) !== 'no'));
  if (!cola.length) return;
  await Promise.all([0, 1, 2, 3].map(async () => {
    // Si una ficha falla, el anuncio se queda como está: no se da por repetido.
    while (cola.length && mia === vuelta) await leerFicha(cola.shift()).catch(() => {});
  }));
}

async function leerFicha(x) {
  if (x.leido || !x.ref) return;
  const r = await fetch(`api/detalle?${new URLSearchParams({ portal: x.portal, ref: x.ref })}`);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  for (const [k, v] of Object.entries(d)) if (v != null && v !== '') x[k] = v;
  x.leido = true;
}

async function buscar() {
  vuelta++;
  anuncios = new Map();
  fuentes = Object.fromEntries(portales.map((p) => [p.id, { cursor: null, fin: false, error: null, leidos: 0 }]));
  verFaltan = false;
  pintados = 0;
  visibles = [];
  guardarUrl();
  enlacesFuera();
  huesos();
  const mia = vuelta;
  await traer(TANDA);
  // Con filtros muy finos se sigue leyendo un poco más antes de rendirse.
  for (let i = 0; i < 2 && mia === vuelta && visibles.length < 24 && quedan(); i++) await traer(TANDA);
}
const quedan = () => anuncios.size < TOPE && activos().some((p) => !fuentes[p.id]?.fin);

/* ---------- Resultados ---------- */
function ordenar(l, orden) {
  const nulo = (v) => (v == null ? Infinity : v);
  // Un precio de 1 € es un "a convenir": va al final para no encabezar la lista.
  const precio = (x) => (x.precio > 10 ? x.precio : Infinity);
  const por = { recientes: (a, b) => (b.fecha ?? 0) - (a.fecha ?? 0), precio: (a, b) => precio(a) - precio(b), cerca: (a, b) => nulo(a.dist) - nulo(b.dist),
    km: (a, b) => nulo(a.km) - nulo(b.km), year: (a, b) => (b.year ?? 0) - (a.year ?? 0) }[orden];
  return l.sort((a, b) => { const d = por(a, b); return Number.isNaN(d) ? 0 : d; });
}

function mios(f) {
  return leerMios().map((x) => ({ ...x, mio: true, dist: lugar && x.lat != null ? Math.round(distanciaKm(f, x)) : null, ccNombre: x.cc == null ? ccDelNombre(x.titulo) : null }));
}

function pintar() {
  const f = filtros();
  const on = new Set(activos().map((p) => p.id));
  const todos = [...anuncios.values()].filter((x) => x.moto !== false && on.has(x.portal)).concat(mios(f));
  const si = [], faltan = [];
  for (const x of todos) { const c = cumple(x, f); if (c === 'si') si.push(x); else if (c === 'falta') faltan.push(x); }
  const antes = visibles.map((x) => x.id).join();
  visibles = ordenar(sinRepetir(verFaltan ? si.concat(faltan) : si), f.orden);
  if (visibles.map((x) => x.id).join() !== antes || !visibles.length || !cargando) {
    const cuantos = Math.max(24, pintados);
    pintados = 0;
    if (visibles.length) { $('lista').replaceChildren(); pintarMas(cuantos); }
    else if (cargando) huesos();
    else $('lista').replaceChildren(vacio());
  }
  const n = sinRepetir(faltan).length;
  $('falta').hidden = !n;
  $('falta').firstElementChild.textContent = n === 1 ? 'Hay 1 anuncio más que no dice algún dato de tus filtros.' : `Hay ${nf.format(n)} anuncios más que no dicen algún dato de tus filtros.`;
  $('falta').lastElementChild.textContent = verFaltan ? 'Ocultarlos' : n === 1 ? 'Mostrarlo' : 'Mostrarlos';
  $('falta').lastElementChild.setAttribute('aria-pressed', verFaltan);
  estadoCarga();
}

function estadoCarga() {
  const n = visibles.length;
  $('cuenta').textContent = !n ? (cargando ? 'Buscando motos…' : 'Sin resultados') : `${nf.format(n)} ${n === 1 ? 'moto' : 'motos'}${cargando ? ' y buscando más…' : ''}`;
  const repes = visibles.reduce((s, x) => s + x.repetidos.length, 0);
  const fallos = activos().filter((p) => fuentes[p.id]?.error && !fuentes[p.id].cerrado).map((p) => `${p.nombre}: ${fuentes[p.id].error}`);
  $('avisos').textContent = [
    !cargando && repes ? `${nf.format(repes)} ${repes === 1 ? 'anuncio repetido unido' : 'anuncios repetidos unidos'} al más barato.` : '', ...fallos].filter(Boolean).join(' ');
  for (const p of portales) {
    const s = fuentes[p.id];
    $(`n-${p.id}`).textContent = !s ? '' : s.cerrado ? 'en su web' : s.error ? 'sin respuesta' : `${nf.format(s.leidos)} leídos`;
  }
  const cerrados = portales.filter((p) => fuentes[p.id]?.cerrado && segura(fuentes[p.id].enlace));
  $('ir-cerrados').replaceChildren(...cerrados.map((p) => h('a', { clase: 'boton', href: fuentes[p.id].enlace, target: '_blank', rel: 'noopener noreferrer' }, `${p.nombre}, con tus filtros`)));
  const lista = new Intl.ListFormat('es');
  $('otros-t').textContent = `Busca lo mismo en ${lista.format([...cerrados.map((p) => p.nombre), 'Facebook', 'Milanuncios', 'eBay'])}`;
  const dentro = portales.filter((p) => !fuentes[p.id]?.cerrado).map((p) => p.nombre);
  if (dentro.length) $('lema').textContent = `Anuncios reales de ${lista.format(dentro)}, sin repetidos y al precio más bajo.`;
  $('mas').hidden = !quedan() || !n;
  $('mas').disabled = cargando;
  $('mas').textContent = cargando ? 'Buscando más anuncios…' : 'Traer más anuncios';
  $('ver-resultados').textContent = n ? `Ver ${nf.format(n)} motos` : 'Ver anuncios';
}

const huesos = () => $('lista').replaceChildren(...Array.from({ length: 6 }, () => h('li', { clase: 'hueso', 'aria-hidden': 'true' }, h('div', { clase: 'foto' }), h('i'), h('i'))));

function vacio() {
  const consejos = [];
  if (!activos().length) consejos.push('Marca al menos un portal en los filtros.');
  else {
    if (lugar && RADIOS[$('radio').value]) consejos.push('Amplía la distancia.');
    consejos.push('Prueba solo con la marca, o quita algún filtro.');
  }
  return h('li', { clase: 'vacio' }, h('h3', {}, 'No hay motos con estos filtros'), h('p', {}, consejos.join(' ')));
}

function pintarMas(n = 24) {
  $('lista').append(...visibles.slice(pintados, pintados + n).map(tarjeta));
  pintados = Math.min(visibles.length, pintados + n);
}
new IntersectionObserver((e) => { if (e[0].isIntersecting && pintados < visibles.length) pintarMas(); }, { rootMargin: '900px' }).observe($('fin'));

const hito = (km) => h('div', { clase: 'hito' }, h('b', {}, 'a'), h('span', {}, km < 1 ? 'menos de 1 km' : `${nf.format(km)} km`));
const sinFoto = () => h('div', { clase: 'sin-foto' }, 'Sin foto');
function imagen(url, alt, extra = {}) {
  const u = segura(url);
  if (!u) return sinFoto();
  const i = h('img', { src: u, alt, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', ...extra });
  i.addEventListener('error', () => i.replaceWith(sinFoto()), { once: true });
  return i;
}
const lineaDatos = (x) => [x.year, x.km != null && `${nf.format(x.km)} km`, x.cc && `${nf.format(x.cc)} cc`, x.cv && `${x.cv} CV`].filter(Boolean).join(', ');
const sitio = (x) => [x.ciudad, x.provincia && normal(x.provincia) !== normal(x.ciudad) ? x.provincia : null].filter(Boolean).join(', ');

function tarjeta(x) {
  const mejor = x.repetidos.find((r) => r.precio);
  return h('li', {}, h('article', { clase: 'moto' },
    h('div', { clase: 'foto' }, imagen(x.miniatura ?? x.imagenes[0], ''), x.dist != null && hito(x.dist),
      (x.reservado || x.mio || x.estado === 'nueva') && h('span', { clase: 'sello' }, x.reservado ? 'Reservada' : x.mio ? 'Añadida por ti' : 'Nueva')),
    h('p', { clase: 'precio' }, euros(x.precio)),
    h('h3', {}, h('button', { type: 'button', onclick: () => abrir(x) }, x.titulo)),
    h('p', { clase: 'datos' }, lineaDatos(x)),
    h('p', { clase: 'sitio' }, sitio(x)),
    mejor && h('p', { clase: 'mejor' }, `También en ${nombrePortal(mejor.portal)} por ${euros(mejor.precio)}`),
    enApp(x) ? h('a', { clase: 'enlace', href: enApp(x) }, 'Abrir en la app de Wallapop')
      : h('a', { clase: 'enlace', href: segura(x.url), target: '_blank', rel: 'noopener noreferrer' }, `Ver en ${nombrePortal(x.portal)}`)));
}

/* ---------- Ficha ---------- */
// Enlace que Wallapop declara para su app de Android; sin la app, se abre su web.
const ANDROID = /Android/i.test(navigator.userAgent);
// Navegador metido dentro de otra app (WhatsApp, Facebook...): los portales suelen bloquearlo.
const INCRUSTADO = /; wv\)|FBAN|FBAV|Instagram|Line\//.test(navigator.userAgent);
function enApp(x) {
  const n = x.portal === 'wallapop' && ANDROID && !INCRUSTADO && x.url.match(/-(\d+)$/)?.[1];
  return n && `intent://i/${n}#Intent;scheme=wallapop;package=com.wallapop;S.browser_fallback_url=${encodeURIComponent(x.url)};end`;
}

async function copiarEnlace(url, boton) {
  try { await navigator.clipboard.writeText(url); boton.textContent = 'Enlace copiado'; }
  catch { prompt('Copia este enlace:', url); }
  setTimeout(() => { boton.textContent = 'Copiar enlace del anuncio'; }, 2500);
}

function flecha(clase, nombre, onclick) {
  const b = h('button', { type: 'button', clase, 'aria-label': nombre, onclick });
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${clase === 'previa' ? 'M15 4 7 12l8 8' : 'M9 4l8 8-8 8'}"/></svg>`;
  return b;
}

function abrir(x) {
  const d = $('ficha');
  const dibujar = (nota) => {
    const real = anuncios.get(x.id) ?? x;
    const v = (k) => real[k] ?? x[k];
    const dato = (t, val) => val != null && val !== '' && [h('dt', {}, t), h('dd', {}, String(val))];
    const varias = x.imagenes.length > 1;
    const galeria = h('div', { clase: 'galeria', tabindex: '0', role: 'group', 'aria-label': `Fotos: ${x.imagenes.length}` },
      x.imagenes.length ? x.imagenes.map((u, i) => imagen(u, `${x.titulo}, foto ${i + 1}`)) : sinFoto());
    const cuenta = varias && h('span', {}, `1 de ${x.imagenes.length}`);
    const pasar = (n) => galeria.scrollBy({ left: n * galeria.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (varias) galeria.addEventListener('scroll', () => { cuenta.textContent = `${Math.round(galeria.scrollLeft / galeria.clientWidth) + 1} de ${x.imagenes.length}`; }, { passive: true });
    const visor = h('div', { clase: 'visor' }, galeria, cuenta, varias && flecha('previa', 'Foto anterior', () => pasar(-1)), varias && flecha('proxima', 'Foto siguiente', () => pasar(1)));
    const donde = d.querySelector('.galeria')?.scrollLeft ?? 0;
    d.replaceChildren(visor, h('div', { clase: 'info' },
      h('button', { type: 'button', clase: 'texto cerrar', onclick: () => d.close() }, 'Cerrar'),
      h('p', { clase: 'precio' }, euros(x.precio)),
      h('h2', { id: 'ficha-t' }, x.titulo),
      h('dl', {}, dato('Año', v('year')), dato('Kilómetros', v('km') != null ? nf.format(v('km')) : null), dato('Cilindrada', v('cc') ? `${nf.format(v('cc'))} cc` : 'No indicada'),
        dato('Potencia', v('cv') && `${v('cv')} CV`), dato('Marca', v('marca')), dato('Modelo', v('modelo')), dato('Tipo', v('tipo')), dato('Color', v('color')),
        dato('Combustible', v('combustible')), dato('Estado', { nueva: 'Nueva', usada: 'Segunda mano' }[v('estado')]), dato('Garantía', v('garantia') ? 'Sí' : null),
        dato('Vendedor', { particular: 'Particular', profesional: 'Profesional' }[v('vendedor')]),
        dato('Lugar', sitio(x)), dato('Distancia', x.dist != null ? `${nf.format(x.dist)} km de ${lugar?.nombre ?? 'ti'}` : null),
        dato('Publicado', x.fecha ? new Date(x.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }) : null)),
      enApp(x) && h('a', { clase: 'buscar', href: enApp(x) }, 'Abrir en la app de Wallapop'),
      h('a', { clase: enApp(x) ? 'enlace' : 'buscar', href: segura(x.url), target: '_blank', rel: 'noopener noreferrer' }, enApp(x) ? 'Ver en la web de Wallapop' : `Ver el anuncio en ${nombrePortal(x.portal)}`),
      h('div', {}, h('button', { type: 'button', clase: 'texto', onclick: (e) => copiarEnlace(x.url, e.target) }, 'Copiar enlace del anuncio'),
        h('p', { clase: 'sitio' }, 'Si el portal da un error 403, pega el enlace en Chrome o Safari.')),
      x.repetidos.length > 0 && h('div', { clase: 'repes' }, h('h3', {}, 'La misma moto, en otro anuncio'),
        h('ul', {}, x.repetidos.map((r) => h('li', {}, fuera(r.url, `${nombrePortal(r.portal)}, ${euros(r.precio)}`))))),
      nota && h('p', { role: 'status' }, nota),
      v('descripcion') && h('p', { clase: 'desc' }, v('descripcion')),
      x.mio && h('button', { type: 'button', clase: 'texto', onclick: () => { guardarMios(leerMios().filter((m) => m.id !== x.id)); d.close(); pintar(); } }, 'Quitar de mi lista')));
    galeria.scrollLeft = donde;
  };
  d.replaceChildren();
  const real = anuncios.get(x.id);
  dibujar(real && !real.leido ? 'Leyendo la ficha completa…' : '');
  d.showModal();
  d.scrollTop = 0;
  if (real && !real.leido) {
    const sigue = () => d.open && d.querySelector('#ficha-t')?.textContent === x.titulo;
    leerFicha(real).then(() => sigue() && dibujar(''), () => sigue() && dibujar('No se ha podido leer la ficha completa. Ábrela en el portal para ver el resto.'));
  }
}
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-cerrar]')) d.close(); });

/* ---------- Localidades ---------- */
let ciudades = null;
const cargarCiudades = async () => (ciudades ??= (await (await fetch('ciudades.json')).json()).map(([nombre, provincia, lat, lng]) => ({ nombre, provincia, lat, lng, k: normal(nombre) })));
const etiqueta = (c) => (normal(c.provincia) === c.k ? c.nombre : `${c.nombre}, ${c.provincia}`);

function sugerir(texto) {
  const t = normal(texto.split(',')[0]);
  if (!t || !ciudades) return [];
  const nota = (c) => {
    const partes = [c.k, ...c.k.split(/\s*\/\s*|^(?:el|la|los|las|l'|a|o)\s*/)];
    if (partes.includes(t)) return normal(c.provincia) === c.k ? 0 : 1;
    if (c.k.startsWith(t)) return normal(c.provincia) === c.k ? 2 : 3;
    return partes.some((p) => p && p.startsWith(t)) ? 4 : c.k.includes(t) ? 5 : 9;
  };
  return ciudades.map((c) => [nota(c), c]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0] || a[1].k.length - b[1].k.length).slice(0, 30).map(([, c]) => c);
}

function ponerLugar(c, texto) {
  lugar = c;
  if (c) $('lugar').value = texto ?? etiqueta(c);
  $('radio').disabled = !c;
  if (c && RADIOS[$('radio').value] === 0 && !ponerLugar.tocado) $('radio').value = 3;
  if (!c) $('radio').value = TODA;
  pintarRadio();
}
function pintarRadio() {
  [...$('fichas-radio').children].forEach((b) => b.setAttribute('aria-pressed', b.value === String(RADIOS[$('radio').value])));
  const r = $('radio'), km = RADIOS[r.value];
  r.parentElement.style.setProperty('--p', r.value / TODA);
  $('radio-valor').lastElementChild.textContent = km ? km : 'España';
  $('radio-valor').firstElementChild.textContent = km ? 'km' : 'toda';
  r.setAttribute('aria-valuetext', km ? `${km} kilómetros` : 'Toda España');
  $('radio-ayuda').textContent = lugar ? `desde ${lugar.nombre}` : 'Escribe antes tu localidad';
}

let opciones = [], marcada = -1;
const campoLugar = $('lugar'), cajaLugares = $('lugares');
function cerrarLugares() { cajaLugares.hidden = true; campoLugar.setAttribute('aria-expanded', 'false'); campoLugar.removeAttribute('aria-activedescendant'); marcada = -1; }
function marcar(i) {
  marcada = i;
  [...cajaLugares.children].forEach((li, j) => li.setAttribute('aria-selected', i === j));
  if (i >= 0) { campoLugar.setAttribute('aria-activedescendant', `lugar-${i}`); cajaLugares.children[i].scrollIntoView({ block: 'nearest' }); }
}
function elegir(c) { ponerLugar(c); cerrarLugares(); pronto(0); }
campoLugar.addEventListener('focus', cargarCiudades);
campoLugar.addEventListener('input', async () => {
  lugar = null;
  $('radio').disabled = true;
  pintarRadio();
  await cargarCiudades();
  opciones = sugerir(campoLugar.value);
  cajaLugares.replaceChildren(...opciones.map((c, i) => h('li', { id: `lugar-${i}`, role: 'option', 'aria-selected': 'false', onpointerdown: (e) => { e.preventDefault(); elegir(c); } },
    c.nombre, ' ', h('span', {}, c.provincia))));
  cajaLugares.hidden = !opciones.length;
  campoLugar.setAttribute('aria-expanded', String(!!opciones.length));
  marcada = -1;
  if (!campoLugar.value.trim()) { ponerLugar(null); pronto(); }
});
campoLugar.addEventListener('keydown', (e) => {
  if (cajaLugares.hidden) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); marcar((marcada + 1) % opciones.length); }
  if (e.key === 'ArrowUp') { e.preventDefault(); marcar((marcada - 1 + opciones.length) % opciones.length); }
  if (e.key === 'Escape') cerrarLugares();
  if (e.key === 'Enter') { e.preventDefault(); elegir(opciones[Math.max(0, marcada)]); }
});
campoLugar.addEventListener('blur', () => { if (!lugar && !cajaLugares.hidden && opciones.length && campoLugar.value.trim()) elegir(opciones[0]); else cerrarLugares(); });

$('ubicacion').addEventListener('click', () => {
  if (!navigator.geolocation) return aviso('Este navegador no permite usar tu ubicación. Escribe la localidad.');
  $('ubicacion').disabled = true;
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    const aqui = { lat: coords.latitude, lng: coords.longitude };
    const cercana = (await cargarCiudades()).reduce((m, c) => { const d = distanciaKm(aqui, c); return d < m.d ? { d, c } : m; }, { d: Infinity }).c;
    $('ubicacion').disabled = false;
    elegir(cercana); // se usa el municipio, no el punto exacto
  }, () => { $('ubicacion').disabled = false; aviso('No se ha podido leer tu ubicación. Escribe la localidad.'); }, { timeout: 10000, maximumAge: 600000 });
});
const aviso = (t) => { $('avisos').textContent = t; $('radio-ayuda').textContent = t; };

/* ---------- Otros portales y anuncios propios ---------- */
function enlacesFuera() {
  const f = filtros();
  const texto = [f.q || 'moto', f.ccMax === 125 || f.ccMax === 50 ? f.ccMax : ''].filter(Boolean).join(' ');
  const fb = new URLSearchParams({ query: f.q ? `moto ${texto}` : texto });
  if (f.pMin) fb.set('minPrice', f.pMin);
  if (f.pMax) fb.set('maxPrice', f.pMax);
  $('ir-facebook').href = `https://www.facebook.com/marketplace/search/?${fb}`;
  const ma = new URLSearchParams({ s: f.q ? `moto ${texto}` : texto });
  if (f.pMin) ma.set('desde', f.pMin);
  if (f.pMax) ma.set('hasta', f.pMax);
  $('ir-milanuncios').href = `https://www.milanuncios.com/anuncios/?${ma}`;
  const eb = new URLSearchParams({ _nkw: f.q || '', _sacat: '9804' }); // 9804: Motos
  if (f.pMin) eb.set('_udlo', f.pMin);
  if (f.pMax) eb.set('_udhi', f.pMax);
  $('ir-ebay').href = `https://www.ebay.es/sch/i.html?${eb}`;
}

function abrirNuevo(previo = {}) {
  $('form-nuevo').reset();
  $('n-error').textContent = '';
  $('n-url').value = previo.url ?? '';
  $('n-titulo').value = previo.titulo ?? '';
  cargarCiudades();
  $('nuevo').showModal();
}
$('anadir').addEventListener('click', () => abrirNuevo());
$('n-lugar').addEventListener('input', () => $('n-lugares').replaceChildren(...sugerir($('n-lugar').value).map((c) => h('option', { value: etiqueta(c) }))));

async function reducirFoto(archivo) {
  const b = await createImageBitmap(archivo);
  const e = Math.min(1, 900 / Math.max(b.width, b.height));
  const c = h('canvas', { width: Math.round(b.width * e), height: Math.round(b.height * e) });
  c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

$('form-nuevo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const error = (t, id) => { $('n-error').textContent = t; $(id)?.focus(); };
  let url;
  try { url = new URL($('n-url').value.trim()); } catch { /* se avisa abajo */ }
  if (url?.protocol !== 'https:') return error('Pega el enlace completo del anuncio, empezando por https://', 'n-url');
  if (!$('n-titulo').value.trim()) return error('Escribe el título del anuncio.', 'n-titulo');
  const n = (id) => ($(id).value === '' ? null : Number($(id).value));
  if (!(n('n-precio') > 0)) return error('Escribe el precio del anuncio.', 'n-precio');
  await cargarCiudades();
  const c = $('n-lugar').value.trim() ? sugerir($('n-lugar').value).find((x) => etiqueta(x) === $('n-lugar').value) ?? sugerir($('n-lugar').value)[0] : null;
  if ($('n-lugar').value.trim() && !c) return error('No encuentro esa localidad. Elige una de la lista.', 'n-lugar');
  let foto = null;
  if ($('n-foto').files[0]) { try { foto = await reducirFoto($('n-foto').files[0]); } catch { return error('No se puede leer esa foto. Prueba con otra.', 'n-foto'); } }
  const portal = /(^|\.)(facebook|fb)\.com$/.test(url.hostname) ? 'facebook' : /(^|\.)milanuncios\.com$/.test(url.hostname) ? 'milanuncios' : 'otro';
  const x = { id: `mio-${Date.now()}`, portal, titulo: $('n-titulo').value.trim(), descripcion: '', precio: n('n-precio'), cc: n('n-cc') || null, year: n('n-year') || null, km: n('n-km'),
    ciudad: c?.nombre ?? null, provincia: c?.provincia ?? null, lat: c?.lat ?? null, lng: c?.lng ?? null, imagenes: foto ? [foto] : [], url: url.href, fecha: Date.now(), estado: null, vendedor: null };
  try { guardarMios([x, ...leerMios().filter((m) => m.url !== x.url)]); } catch { return error('No queda espacio en este dispositivo. Guarda el anuncio sin foto o quita alguno.', 'n-foto'); }
  $('nuevo').close();
  pintar();
  const sale = visibles.some((v) => v.id === x.id || v.repetidos.some((r) => r.id === x.id));
  $('avisos').textContent = sale ? 'Anuncio añadido a la lista.' : 'Anuncio guardado. No aparece ahora porque no cumple los filtros.';
  $('resultados').scrollIntoView();
});

/* ---------- Dirección para compartir ---------- */
const CAMPOS = ['q', 'ccMin', 'ccMax', 'pMin', 'pMax', 'yMin', 'yMax', 'kmMax', 'estado', 'vendedor'];
function guardarUrl() {
  const p = new URLSearchParams();
  for (const k of CAMPOS) if ($(k).value) p.set(k, $(k).value);
  if (lugar) { p.set('lugar', etiqueta(lugar)); p.set('radio', RADIOS[$('radio').value]); }
  if ($('orden').value !== 'recientes') p.set('orden', $('orden').value);
  const no = portales.filter((x) => !$(`p-${x.id}`).checked).map((x) => x.id);
  if (no.length) p.set('sin', no.join('.'));
  history.replaceState(null, '', p.size ? `?${p}` : location.pathname);
}
async function leerUrl() {
  const p = new URLSearchParams(location.search);
  for (const k of [...CAMPOS, 'orden']) if (p.has(k)) $(k).value = p.get(k);
  if (!$('orden').value) $('orden').value = 'recientes';
  if (p.get('lugar')) {
    await cargarCiudades();
    const c = ciudades.find((x) => etiqueta(x) === p.get('lugar')) ?? sugerir(p.get('lugar'))[0];
    const i = RADIOS.indexOf(Number(p.get('radio') ?? 50));
    if (c) { ponerLugar.tocado = true; $('radio').value = i < 0 ? 3 : i; ponerLugar(c); }
  }
  for (const id of (p.get('sin') ?? '').split('.')) if ($(`p-${id}`)) $(`p-${id}`).checked = false;
  if (p.has('c_titulo') || p.has('c_texto') || p.has('c_url')) {
    const todo = ['c_url', 'c_texto', 'c_titulo'].map((k) => p.get(k) ?? '');
    abrirNuevo({ url: todo.join(' ').match(/https:\/\/\S+/)?.[0], titulo: todo[2].replace(/https:\/\/\S+/, '').trim() });
  }
}
$('compartir').addEventListener('click', async () => {
  const b = $('compartir');
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: 'Buscador de motos', url: location.href });
    await navigator.clipboard.writeText(location.href);
    b.textContent = 'Enlace copiado';
  } catch (e) {
    if (e.name === 'AbortError') return;
    b.textContent = 'Copia la dirección del navegador';
  }
  setTimeout(() => { b.textContent = 'Compartir búsqueda'; }, 2500);
});

/* ---------- Controles ---------- */
let reloj;
const pronto = (ms = 600) => { clearTimeout(reloj); reloj = setTimeout(buscar, ms); };
function pintarFichas() {
  [...$('fichas-cc').children].forEach((b, i) => b.setAttribute('aria-pressed', String(CILINDRADAS[i][1]) === $('ccMin').value && String(CILINDRADAS[i][2]) === $('ccMax').value));
}
$('fichas-cc').append(...CILINDRADAS.map(([t, a, b]) => h('button', { type: 'button', onclick: () => { $('ccMin').value = a; $('ccMax').value = b; pintarFichas(); pronto(0); } }, t)));
$('fichas-radio').append(...[10, 25, 50, 100, 200, 300, 500, 0].map((km) => h('button', { type: 'button', value: km, onclick: () => {
  if (!lugar && km) { aviso('Escribe tu localidad y vuelve a elegir los kilómetros.'); return campoLugar.focus(); }
  ponerLugar.tocado = true;
  $('radio').value = RADIOS.indexOf(km);
  pintarRadio();
  pronto(0);
} }, km ? `${km} km` : 'Toda España')));
$('marcas').append(...MARCAS.map((m) => h('option', { value: m })));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(reloj);
  buscar();
  if (matchMedia('(max-width: 960px)').matches) $('resultados').scrollIntoView();
});
for (const id of ['ccMin', 'ccMax', 'pMin', 'pMax', 'yMin', 'yMax']) $(id).addEventListener('input', () => { pintarFichas(); pronto(900); });
for (const id of ['kmMax', 'estado', 'vendedor', 'orden']) $(id).addEventListener('change', () => {
  // Estos dos órdenes solo reordenan lo ya leído.
  if (id === 'orden' && ['km', 'year'].includes($('orden').value)) { guardarUrl(); pintar(); } else pronto(0);
});
$('q').addEventListener('change', () => pronto(0));
$('radio').addEventListener('input', () => { ponerLugar.tocado = true; pintarRadio(); });
$('radio').addEventListener('change', () => pronto(200));
$('falta').lastElementChild.addEventListener('click', () => { verFaltan = !verFaltan; pintar(); });
$('mas').addEventListener('click', () => traer(TANDA));
$('limpiar').addEventListener('click', () => {
  for (const k of CAMPOS) $(k).value = '';
  for (const p of portales) $(`p-${p.id}`).checked = true;
  pintarFichas();
  pronto(0);
});

const hoja = $('filtros'), abrirHoja = $('abrir-filtros');
function verHoja(si) {
  hoja.classList.toggle('abierto', si);
  abrirHoja.setAttribute('aria-expanded', si);
  document.querySelector('.cartel').inert = $('resultados').inert = si;
  document.documentElement.style.overflow = si ? 'hidden' : '';
  (si ? $('cerrar-filtros') : abrirHoja).focus({ preventScroll: true });
}
abrirHoja.addEventListener('click', () => verHoja(true));
$('cerrar-filtros').addEventListener('click', () => verHoja(false));
$('ver-resultados').addEventListener('click', () => { verHoja(false); $('resultados').scrollIntoView(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && hoja.classList.contains('abierto')) verHoja(false); });
document.addEventListener('pointerdown', (e) => { if (hoja.classList.contains('abierto') && !hoja.contains(e.target)) { e.preventDefault(); verHoja(false); } });
matchMedia('(max-width: 960px)').addEventListener('change', () => { if (hoja.classList.contains('abierto')) verHoja(false); });

new IntersectionObserver((e) => abrirHoja.classList.toggle('fuera', !e[0].isIntersecting), { rootMargin: '0px 0px -25% 0px' }).observe($('resultados'));

/* ---------- Arranque ---------- */
if (INCRUSTADO) {
  $('incrustado').hidden = false;
  $('copiar-web').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Enlace copiado'; } catch { prompt('Copia este enlace:', location.href); }
  });
}
huesos();
try {
  portales = await (await fetch('api/portales')).json();
  $('portales').append(...portales.map((p) => h('label', {}, h('input', { type: 'checkbox', id: `p-${p.id}`, checked: true, onchange: () => pronto(200) }), p.nombre, h('small', { id: `n-${p.id}` }))));
  ponerLugar(null);
  await leerUrl();
  pintarFichas();
  buscar();
} catch (e) {
  console.error(e);
  $('cuenta').textContent = 'El buscador no responde';
  $('avisos').textContent = 'Recarga la página dentro de un momento.';
  $('lista').replaceChildren();
}
