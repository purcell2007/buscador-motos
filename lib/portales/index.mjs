// Para añadir un portal: crea un archivo con { id, nombre, buscar(filtros, cursor), detalle(ref) }
// y ponlo en esta lista. La web se adapta sola.
import wallapop from './wallapop.mjs';
import motosnet from './motosnet.mjs';
export const PORTALES = [wallapop, motosnet];
