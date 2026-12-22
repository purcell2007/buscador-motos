// Peticiones a los portales: educadas (se identifican, con pausa entre ellas) y con
// límite de tiempo. Si un portal dice que no, se avisa al visitante; no se esquiva.
export class ErrorPortal extends Error {}
export class PortalCerrado extends ErrorPortal {} // el portal ha dicho que no
const turno = new Map();

export async function pedir(url, { headers = {}, method = 'GET', body, pausa = 400 } = {}) {
  const host = new URL(url).host;
  const espera = Math.max(0, (turno.get(host) ?? 0) - Date.now());
  turno.set(host, Date.now() + espera + pausa);
  if (espera) await new Promise((r) => setTimeout(r, espera));
  let r;
  try {
    r = await fetch(url, { method, body, signal: AbortSignal.timeout(15_000),
      headers: { 'User-Agent': 'BuscadorMotos/1.0', 'Accept-Language': 'es-ES,es;q=0.9', ...headers } });
  } catch (e) {
    throw new ErrorPortal(e.name === 'TimeoutError' ? 'El portal tarda demasiado en responder.' : 'No se ha podido conectar con el portal.');
  }
  if ([401, 403, 429].includes(r.status)) throw new PortalCerrado(`El portal no permite la consulta ahora mismo (código ${r.status}).`);
  if (!r.ok) throw new ErrorPortal(`El portal ha respondido con un error (código ${r.status}).`);
  return r;
}
