// Los anuncios de este archivo son datos de prueba; la web nunca los usa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ccEscrita, ccDelNombre, kmEscritos, anoEscrito, pareceMoto, contiene, sinRepetir, cumple, distanciaKm } from '../public/comun.js';

const base = { id: 'a1', portal: 'a', titulo: 'Yamaha MT-07 2019', year: 2019, km: 21500, precio: 5200, lat: 39.47, lng: -0.37, imagenes: [],
  descripcion: 'Vendo mi Yamaha MT-07 por falta de uso, siempre en garaje, revisiones al día y ruedas nuevas, dos llaves.' };

test('lee solo la cilindrada escrita', () => {
  assert.equal(ccEscrita('Honda PCX 125cc'), 125);
  assert.equal(ccEscrita('motor de 1.250 cc'), 1250);
  assert.equal(ccEscrita('Yamaha con 14000 km y 125 euros'), null);
});
test('número del nombre comercial, sin confundir años, km ni CV', () => {
  assert.equal(ccDelNombre('Honda CBR600RR 2007'), 600);
  assert.equal(ccDelNombre('BMW R1250GS'), 1250);
  assert.equal(ccDelNombre('Yamaha MT-07 2019'), null);
  assert.equal(ccDelNombre('Kawasaki 100 CV 12.500 km'), null);
});
test('el mismo anuncio en dos portales queda una vez, al precio más bajo', () => {
  const r = sinRepetir([base, { ...base, id: 'b1', portal: 'b', precio: 4950, titulo: 'YAMAHA MT 07' }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].precio, 4950);
  assert.equal(r[0].repetidos[0].precio, 5200);
});
test('motos parecidas pero distintas no se juntan', () => {
  const otra = { ...base, id: 'b2', portal: 'b', km: 40100 };
  const lejos = { ...base, id: 'b3', portal: 'b', lat: 43.36, lng: -8.41 };
  const modelo = { ...base, id: 'b5', portal: 'b', titulo: 'Yamaha MT-09', km: null };
  assert.equal(sinRepetir([base, otra, lejos, modelo]).length, 4);
});
test('un concesionario con el mismo texto en motos distintas conserva todas', () => {
  const sinKm = { ...base, km: null };
  assert.equal(sinRepetir([sinKm, { ...sinKm, id: 'a2', precio: 5400 }, { ...sinKm, id: 'a3', year: 2020 }]).length, 3);
  assert.equal(sinRepetir([base, { ...base, id: 'a4' }]).length, 1);
});
test('un reservado barato no tapa al disponible', () => {
  const r = sinRepetir([base, { ...base, id: 'b4', portal: 'b', precio: 4000, reservado: true }]);
  assert.equal(r[0].precio, 5200);
});
test('filtros: sí, no y dato que falta', () => {
  assert.equal(cumple({ cc: 125 }, { ccMin: 100, ccMax: 130 }), 'si');
  assert.equal(cumple({ cc: 600 }, { ccMin: 100, ccMax: 130 }), 'no');
  assert.equal(cumple({}, { ccMin: 100 }), 'falta');
  assert.ok(Math.abs(distanciaKm({ lat: 40.4165, lng: -3.7026 }, { lat: 39.4739, lng: -0.3797 }) - 302) < 5);
});

test('kilómetros y año solo cuando están claros', () => {
  assert.equal(kmEscritos('Yamaha\ncon sólo 15.200km y en buen estado'), 15200);
  assert.equal(kmEscritos('Tiene 20000 km, aceite cambiado hace 500 km'), 20000);
  assert.equal(kmEscritos('Tiene 20000 km o 30000 km'), null);
  assert.equal(anoEscrito('Yamaha MT03 2020\nrevisada en 2024'), 2020);
  assert.equal(anoEscrito('Yamaha MT03\nvendo en 2024'), null);
});
test('descarta recambios y busca sin importar guiones', () => {
  assert.equal(pareceMoto({ titulo: 'Casco Moto MT Helmets' }), false);
  assert.equal(pareceMoto({ titulo: 'Moto Beta Supermoto' }), true);
  assert.ok(contiene({ titulo: 'Yamaha MT-07' }, 'yamaha mt07'));
});
test('sitúa los nombres tal como los escriben los portales', async () => {
  const { situar } = await import('../lib/completar.mjs');
  for (const [c, p] of [['Arona', 'Sta. C. Tenerife'], ['Paso', 'Sta. C. Tenerife'], ['Alicante / Alacant', 'Alicante'], ['Villajoyosa / La Vila Joiosa', 'Alicante'], ['Barcelona', 'Barcelona']])
    assert.ok(situar(c, p), `${c}, ${p}`);
  assert.equal(situar('Pueblo Inexistente', 'Madrid'), null);
});
