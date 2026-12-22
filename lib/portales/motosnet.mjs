import { pedir, ErrorPortal } from '../http.mjs';
import { provinciasCerca } from '../completar.mjs';

const WEB = 'https://motos.coches.net';
const PAGINAS = 2; // de 20 anuncios, por petición

// La web de Motos.net lleva los datos de la página en un bloque JSON.
function datos(html) {
  const m = html.match(/window\.__staticRouterHydrationData\s*=\s*JSON\.parse\(("(?:[^"\\]|\\.)*")\)/);
  if (!m) throw new ErrorPortal('El portal ha cambiado su formato de respuesta.');
  return Object.values(JSON.parse(JSON.parse(m[1])).loaderData ?? {}).filter(Boolean);
}

function convertir(x, verificados) {
  const l = x.location ?? {};
  const fotos = (x.photos?.length ? x.photos : [x.img]).filter(Boolean);
  return {
    id: `motosnet-${x.id}`, ref: x.url, portal: 'motosnet',
    titulo: x.title.replace(/\s+\.$/, ''), descripcion: '',
    precio: x.price || null, imagenes: fotos, miniatura: x.imgUrl ?? fotos[0] ?? null,
    url: WEB + x.url,
    ciudad: l.cityLiteral?.replace(/\s+Capital$/, '').replace(/\s*\(.*\)$/, '') ?? null, provincia: l.mainProvince?.replace(/^Sta\. C\. /, 'Santa Cruz de ') ?? null,
    lat: null, lng: null, year: x.year || null, km: x.km ?? null, cc: null, cv: x.hp || null, combustible: x.fuelType ?? null,
    marca: x.make ?? null, modelo: null,
    estado: /nuev/i.test(x.offerType?.literal ?? '') ? 'nueva' : x.offerType?.literal ? 'usada' : null,
    vendedor: x.isProfessional ? 'profesional' : 'particular', garantia: !!x.hasWarranty, reservado: false,
    fecha: Date.parse(x.publicationDate) || null, verificados,
  };
}

function parametros(f, prov, tipo) {
  const p = new URLSearchParams();
  const pon = (k, v) => v && p.set(k, v);
  // Motos.net no encuentra "mt07", pero sí "mt 07".
  pon('SearchText', f.q.replace(/([a-z])(\d)/gi, '$1 $2').replace(/(\d)([a-z])/gi, '$1 $2'));
  pon('arrProvince', prov); pon('OfferType', tipo);
  pon('MinLitres', f.ccMin); pon('MaxLitres', f.ccMax);
  pon('MinPrice', f.pMin); pon('MaxPrice', f.pMax);
  pon('MinYear', f.yMin); pon('MaxYear', f.yMax); pon('MaxKms', f.kmMax);
  pon('SellerType', { profesional: 1, particular: 2 }[f.vendedor]);
  if (f.orden === 'precio') { p.set('fi', 'Price'); p.set('or', '1'); }
  return p;
}

export default {
  id: 'motosnet', nombre: 'Motos.net',

  // La misma búsqueda en su web (admite una provincia: la de la localidad elegida).
  enlace(f) {
    const prov = f.lat != null && f.lng != null && f.radio > 0 ? provinciasCerca(f, f.radio)[0] : 0;
    return `${WEB}/segunda-mano/?${parametros(f, prov, f.estado === 'nueva' ? 1 : 0)}`;
  },

  async buscar(f, cursor) {
    // Motos.net filtra por provincia: se recorren las que toca el radio, de la más cercana
    // a la más lejana, y luego cada anuncio se ajusta por la distancia de su municipio.
    const local = f.lat != null && f.lng != null && f.radio > 0;
    const provincias = local ? provinciasCerca(f, f.radio) : [0];
    const tipos = f.estado === 'nueva' ? [1] : f.estado === 'usada' ? [0] : [0, 1];
    const tramos = provincias.flatMap((pr) => tipos.map((t) => [pr, t]));
    const [tramo, pagina] = /^\d{1,3}:\d{1,4}$/.test(cursor ?? '') ? cursor.split(':').map(Number) : [0, 1];
    if (!tramos[tramo]) return { items: [], next: null };
    const [prov, tipo] = tramos[tramo];

    const p = parametros(f, prov, tipo);

    const leer = async (pg) => {
      const q = new URLSearchParams(p);
      if (pg > 1) q.set('pg', pg);
      const html = await (await pedir(`${WEB}/segunda-mano/?${q}`)).text();
      const r = datos(html).find((v) => v.initialResults)?.initialResults;
      if (!Array.isArray(r?.items)) throw new ErrorPortal('El portal ha cambiado su formato de respuesta.');
      return r;
    };
    const primera = await leer(pagina);
    const total = primera.totalPages ?? 1;
    const resto = [];
    for (let i = 1; i < PAGINAS && pagina + i <= total; i++) resto.push(leer(pagina + i));
    const paginas = [primera, ...await Promise.all(resto)];

    const verificados = f.ccMin || f.ccMax ? ['cc'] : [];
    // Sin localidad se alternan usadas y nuevas; el resto de tramos va en orden.
    const next = pagina + PAGINAS <= total ? `${tramo}:${pagina + PAGINAS}` : tramo + 1 < tramos.length ? `${tramo + 1}:1` : null;
    return { items: paginas.flatMap((r) => r.items).filter((x) => x?.id && x.url).map((x) => convertir(x, verificados)), next };
  },

  async detalle(ref) {
    if (!/^\/[\w\-./%]{5,300}\.htm$/.test(ref) || ref.includes('..')) throw new ErrorPortal('Anuncio no válido.');
    const v = datos(await (await pedir(WEB + ref, { pausa: 100 })).text()).find((x) => x.ad);
    if (!v) throw new ErrorPortal('Este anuncio ya no está disponible en el portal.');
    return { descripcion: v.ad.description ?? '', modelo: v.ad.model ?? null, cc: v.vehicleInfo?.specifications?.cubicCapacity || null };
  },
};
