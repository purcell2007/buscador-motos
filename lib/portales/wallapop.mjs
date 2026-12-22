import { pedir, ErrorPortal } from '../http.mjs';
import { kmEscritos, anoEscrito } from '../../public/comun.js';

const API = 'https://api.wallapop.com/api/v3';
const CATEGORIA_MOTOS = 14000;
const CABECERAS = { 'X-DeviceOS': '0', Accept: 'application/json' };

function convertir(x, verificados) {
  const texto = `${x.title}\n${x.description ?? ''}`;
  return {
    id: `wallapop-${x.id}`, ref: x.id, portal: 'wallapop',
    titulo: x.title, descripcion: x.description ?? '',
    precio: x.price?.amount || null,
    imagenes: (x.images ?? []).map((i) => i.urls?.big ?? i.urls?.medium).filter(Boolean),
    miniatura: x.images?.[0]?.urls?.medium ?? null,
    url: `https://es.wallapop.com/item/${encodeURIComponent(x.web_slug)}`,
    ciudad: x.location?.city ?? null, provincia: x.location?.region2 ?? null,
    lat: x.location?.latitude ?? null, lng: x.location?.longitude ?? null,
    year: anoEscrito(texto), km: kmEscritos(texto), cc: null, marca: null, modelo: null,
    estado: null, vendedor: null, reservado: !!x.reserved?.flag,
    fecha: x.modified_at ?? x.created_at ?? null, verificados,
  };
}

export default {
  id: 'wallapop', nombre: 'Wallapop',

  async buscar(f, cursor) {
    const p = new URLSearchParams();
    if (cursor) p.set('next_page', cursor);
    else {
      const local = f.lat != null && f.lng != null;
      // Wallapop no filtra por cilindrada: para 50 y 125 se busca también el número.
      const cc = f.ccMax === 125 ? '125' : f.ccMax === 50 ? '50' : '';
      const palabras = [f.q, f.q.includes(cc) ? '' : cc].filter(Boolean).join(' ');
      const pon = (k, v) => v && p.set(k, v);
      p.set('source', 'search_box');
      p.set('category_id', CATEGORIA_MOTOS);
      p.set('latitude', local ? f.lat : 40.4165);
      p.set('longitude', local ? f.lng : -3.7026);
      p.set('order_by', f.orden === 'precio' ? 'price_low_to_high' : f.orden === 'cerca' && local ? 'closest' : 'newest');
      pon('keywords', palabras);
      if (local) pon('distance_in_km', f.radio);
      // Por precio, los anuncios a 0 € (sin precio real) llenarían las primeras páginas.
      pon('min_sale_price', f.pMin || (f.orden === 'precio' ? 100 : 0));
      pon('max_sale_price', f.pMax);
      pon('min_year', f.yMin); pon('max_year', f.yMax); pon('max_km', f.kmMax);
      pon('seller_type', { particular: 'private', profesional: 'professional' }[f.vendedor]);
    }
    const d = await (await pedir(`${API}/search?${p}`, { headers: CABECERAS })).json();
    const items = d?.data?.section?.payload?.items;
    if (!Array.isArray(items)) throw new ErrorPortal('El portal ha cambiado su formato de respuesta.');
    // Filtros que ya ha aplicado el portal con la ficha del vendedor.
    const verificados = [f.yMin || f.yMax ? 'year' : 0, f.kmMax ? 'km' : 0, f.vendedor ? 'vendedor' : 0].filter(Boolean);
    return {
      items: items.filter((x) => (x.location?.country_code ?? 'ES') === 'ES').map((x) => convertir(x, verificados)),
      next: items.length ? d.meta?.next_page ?? null : null,
    };
  },

  async detalle(ref) {
    if (!/^[a-z0-9]{4,40}$/i.test(ref)) throw new ErrorPortal('Anuncio no válido.');
    const d = await (await pedir(`${API}/items/${ref}`, { headers: CABECERAS, pausa: 100 })).json();
    const a = d.type_attributes ?? {};
    const n = (k) => Number(a[k]?.value) || null;
    return { marca: a.brand?.value ?? null, modelo: a.model?.value ?? null, year: n('year'), km: a.km ? Number(a.km.value) : null,
      cc: n('engine_displacement') ?? n('cubic_capacity'), color: a.color?.text ?? null, tipo: a.motorbike_style?.text ?? null };
  },
};
