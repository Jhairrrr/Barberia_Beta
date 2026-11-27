// PRUEBAS FUNCIONALES y DE INTEGRACIÓN (API + base de datos SQLite en memoria + IA)
const test = require('node:test');
const assert = require('node:assert');
const { crearApp } = require('../app');

let server, base;
const fetchOriginal = global.fetch;

test.before(async () => {
  delete process.env.OPENAI_API_KEY;
  const app = crearApp(':memory:');
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const http = async (metodo, ruta, cuerpo) => {
  const r = await fetchOriginal(base + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
};

let idCliente, idBarbero, idServicio, idTurno;
const turnoBase = () => ({ fecha: '2026-12-01', hora: '10:00', id_usuario: idCliente, id_barbero: idBarbero, id_servicio: idServicio });

// ---------- FUNCIONALES ----------
test('F1 registrar cliente válido -> 201', async () => {
  const r = await http('POST', '/api/usuarios', { nombre: 'Jhair Test', correo: 'jhair@correo.com', telefono: '999888777' });
  assert.strictEqual(r.status, 201); idCliente = r.data.id;
});
test('F2 registrar cliente con correo inválido -> 400', async () => {
  const r = await http('POST', '/api/usuarios', { nombre: 'Ana', correo: 'ana@' });
  assert.strictEqual(r.status, 400); assert.match(r.data.error, /Correo inválido/);
});
test('F3 registrar cliente con correo repetido -> 409', async () => {
  const r = await http('POST', '/api/usuarios', { nombre: 'Otro', correo: 'jhair@correo.com' });
  assert.strictEqual(r.status, 409);
});
test('F4 crear barbero y servicio -> 201', async () => {
  const b = await http('POST', '/api/barberos', { nombre: 'Barbero Test', especialidad: 'Fade' });
  const s = await http('POST', '/api/servicios', { nombre: 'Corte test', duracion_min: 30, precio: 15 });
  assert.strictEqual(b.status, 201); assert.strictEqual(s.status, 201);
  idBarbero = b.data.id; idServicio = s.data.id;
});
test('F5 registrar turno válido -> 201', async () => {
  const r = await http('POST', '/api/turnos', turnoBase());
  assert.strictEqual(r.status, 201); idTurno = r.data.id;
});
test('F6 registrar turno con campos vacíos -> 400', async () => {
  const r = await http('POST', '/api/turnos', { fecha: '', hora: '' });
  assert.strictEqual(r.status, 400);
});
test('F7 turno duplicado (mismo barbero, fecha y hora) -> 409', async () => {
  const r = await http('POST', '/api/turnos', turnoBase());
  assert.strictEqual(r.status, 409); assert.match(r.data.error, /ya tiene un turno/);
});
test('F8 turno con barbero inexistente -> 409', async () => {
  const r = await http('POST', '/api/turnos', { ...turnoBase(), id_barbero: 9999, hora: '11:00' });
  assert.ok([400, 409].includes(r.status));
});
test('F9 actualizar turno (cambio de hora) -> 200', async () => {
  const r = await http('PUT', `/api/turnos/${idTurno}`, { ...turnoBase(), hora: '11:00', estado: 'confirmado' });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.data.hora, '11:00');
});
test('F10 consultar turno inexistente -> 404', async () => {
  const r = await http('GET', '/api/turnos/99999');
  assert.strictEqual(r.status, 404);
});
test('F11 eliminar cliente con turnos -> 409 (integridad)', async () => {
  const r = await http('DELETE', `/api/usuarios/${idCliente}`);
  assert.strictEqual(r.status, 409);
});
test('F12 eliminar turno -> 200 y luego 404', async () => {
  const r1 = await http('DELETE', `/api/turnos/${idTurno}`);
  const r2 = await http('DELETE', `/api/turnos/${idTurno}`);
  assert.strictEqual(r1.status, 200); assert.strictEqual(r2.status, 404);
});
test('F13 JSON mal formado -> 400', async () => {
  const r = await fetchOriginal(base + '/api/turnos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{malo' });
  assert.strictEqual(r.status, 400);
});

// ---------- INTEGRACIÓN ----------
test('I1 POST turno y luego GET lista incluye el turno (API + BD)', async () => {
  const c = await http('POST', '/api/turnos', { ...turnoBase(), hora: '15:00' });
  const lista = await http('GET', '/api/turnos');
  assert.ok(lista.data.some((t) => t.id === c.data.id && t.cliente === 'Jhair Test'));
});
test('I2 horarios libres excluyen el turno registrado', async () => {
  const r = await http('GET', `/api/horarios-libres?fecha=2026-12-01&id_barbero=${idBarbero}&id_servicio=${idServicio}`);
  assert.strictEqual(r.status, 200);
  assert.ok(!r.data.libres.includes('15:00') && r.data.libres.includes('09:00'));
});
test('I3 un turno cancelado libera el horario', async () => {
  const lista = await http('GET', '/api/turnos');
  const t = lista.data.find((x) => x.hora === '15:00');
  await http('PUT', `/api/turnos/${t.id}`, { ...turnoBase(), hora: '15:00', estado: 'cancelado' });
  const r = await http('GET', `/api/horarios-libres?fecha=2026-12-01&id_barbero=${idBarbero}&id_servicio=${idServicio}`);
  assert.ok(r.data.libres.includes('15:00'));
});
test('I4 IA: recomendar horario (modo local) prioriza la tarde', async () => {
  const r = await http('POST', '/api/ia/recomendar-horario', { fecha: '2026-12-01', id_barbero: idBarbero, id_servicio: idServicio, preferencia: 'tarde' });
  assert.strictEqual(r.status, 200);
  assert.ok(r.data.recomendados.length > 0 && r.data.recomendados.every((h) => h >= '13:00'));
});
test('I5 IA: chatbot responde precios (modo local)', async () => {
  const r = await http('POST', '/api/ia/chat', { mensaje: '¿Cuáles son los precios?' });
  assert.strictEqual(r.status, 200); assert.match(r.data.respuesta, /S\/ /);
});
test('I6 IA: mensaje vacío -> 400', async () => {
  const r = await http('POST', '/api/ia/chat', { mensaje: '   ' });
  assert.strictEqual(r.status, 400);
});
test('I7 IA sin conexión: mensaje de error claro (503)', async () => {
  process.env.OPENAI_API_KEY = 'clave-falsa';
  global.fetch = (url, opts) => String(url).startsWith('https://api.openai.com') ? Promise.reject(new Error('sin red')) : fetchOriginal(url, opts);
  try {
    const r = await http('POST', '/api/ia/chat', { mensaje: 'Hola' });
    assert.strictEqual(r.status, 503); assert.match(r.data.error, /no está disponible/);
  } finally { global.fetch = fetchOriginal; delete process.env.OPENAI_API_KEY; }
});
