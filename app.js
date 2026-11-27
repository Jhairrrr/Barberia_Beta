// API REST de la barbería: CRUD de 4 entidades + horarios libres + módulo de IA
const express = require('express');
const path = require('path');
const { crearDB } = require('./db');
const { consultarIA } = require('./ia');
const { calcularLibres } = require('./horarios');
const V = require('./validaciones');

const texto = (v) => (typeof v === 'string' ? v.trim() : v);

// Definición de cada entidad: tabla, campos, normalización y validación
const ENTIDADES = {
  usuarios: {
    tabla: 'usuario', nombre: 'Cliente',
    campos: ['nombre', 'correo', 'telefono', 'rol'],
    normalizar: (b) => ({ nombre: texto(b.nombre), correo: texto(b.correo)?.toLowerCase?.() ?? b.correo, telefono: texto(b.telefono) ?? '', rol: b.rol ?? 'cliente' }),
    validar: V.validarUsuario,
  },
  barberos: {
    tabla: 'barbero', nombre: 'Barbero',
    campos: ['nombre', 'especialidad'],
    normalizar: (b) => ({ nombre: texto(b.nombre), especialidad: texto(b.especialidad) ?? '' }),
    validar: V.validarBarbero,
  },
  servicios: {
    tabla: 'servicio', nombre: 'Servicio',
    campos: ['nombre', 'duracion_min', 'precio'],
    normalizar: (b) => ({ nombre: texto(b.nombre), duracion_min: Number(b.duracion_min), precio: Number(b.precio) }),
    validar: V.validarServicio,
  },
  turnos: {
    tabla: 'turno', nombre: 'Turno',
    campos: ['fecha', 'hora', 'estado', 'id_usuario', 'id_barbero', 'id_servicio'],
    normalizar: (b) => ({
      fecha: texto(b.fecha), hora: texto(b.hora), estado: b.estado ?? 'pendiente',
      id_usuario: Number(b.id_usuario), id_barbero: Number(b.id_barbero), id_servicio: Number(b.id_servicio),
    }),
    validar: V.validarTurno,
    listar: `SELECT t.*, u.nombre AS cliente, b.nombre AS barbero, s.nombre AS servicio
             FROM turno t
             JOIN usuario u ON u.id = t.id_usuario
             JOIN barbero b ON b.id = t.id_barbero
             JOIN servicio s ON s.id = t.id_servicio
             ORDER BY t.fecha, t.hora`,
  },
};

function crearApp(rutaDB) {
  const db = crearDB(rutaDB);
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  // ---- Manejo de errores de base de datos ----
  function errorDB(e, res, nombre) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE' || e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      const msg = String(e.message).includes('usuario.correo')
        ? 'Ya existe un cliente con ese correo'
        : 'El barbero ya tiene un turno en ese horario';
      return res.status(409).json({ error: msg });
    }
    if (e.code === 'SQLITE_CONSTRAINT_FOREIGNKEY')
      return res.status(409).json({ error: `No se puede completar: ${nombre} está relacionado con otros registros o no existe` });
    console.error(e);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }

  const idValido = (v) => Number.isInteger(Number(v)) && Number(v) > 0;

  // ¿El horario está libre? (excluye el propio turno al editar)
  function horarioDisponible(t, excluirId = 0) {
    const s = db.prepare('SELECT duracion_min FROM servicio WHERE id=?').get(t.id_servicio);
    if (!s) return true; // la FK reportará el error
    const libres = libresDe(t.fecha, t.id_barbero, s.duracion_min, excluirId);
    return libres.includes(t.hora);
  }
  function libresDe(fecha, idBarbero, duracion, excluirId = 0) {
    const ocupados = db.prepare(
      `SELECT t.hora, s.duracion_min FROM turno t JOIN servicio s ON s.id = t.id_servicio
       WHERE t.fecha=? AND t.id_barbero=? AND t.estado!='cancelado' AND t.id!=?`
    ).all(fecha, idBarbero, excluirId);
    return calcularLibres(ocupados, duracion);
  }

  // ---- CRUD genérico ----
  for (const [ruta, e] of Object.entries(ENTIDADES)) {
    const base = `/api/${ruta}`;

    // READ (todos)
    app.get(base, (req, res) => {
      const filas = e.listar ? db.prepare(e.listar).all() : db.prepare(`SELECT * FROM ${e.tabla} ORDER BY id`).all();
      res.json(filas);
    });

    // READ (uno)
    app.get(`${base}/:id`, (req, res) => {
      if (!idValido(req.params.id)) return res.status(400).json({ error: 'Id inválido' });
      const fila = db.prepare(`SELECT * FROM ${e.tabla} WHERE id=?`).get(req.params.id);
      fila ? res.json(fila) : res.status(404).json({ error: `${e.nombre} no encontrado` });
    });

    // CREATE
    app.post(base, (req, res) => {
      const datos = e.normalizar(req.body || {});
      const error = e.validar(datos);
      if (error) return res.status(400).json({ error });
      if (ruta === 'turnos' && !horarioDisponible(datos))
        return res.status(409).json({ error: 'El barbero ya tiene un turno en ese horario o está fuera del horario de atención (09:00 a 19:00)' });
      try {
        const cols = e.campos;
        const r = db.prepare(`INSERT INTO ${e.tabla} (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`).run(datos);
        res.status(201).json({ id: Number(r.lastInsertRowid), ...datos });
      } catch (err) { errorDB(err, res, e.nombre); }
    });

    // UPDATE
    app.put(`${base}/:id`, (req, res) => {
      if (!idValido(req.params.id)) return res.status(400).json({ error: 'Id inválido' });
      const datos = e.normalizar(req.body || {});
      const error = e.validar(datos);
      if (error) return res.status(400).json({ error });
      if (ruta === 'turnos' && datos.estado !== 'cancelado' && !horarioDisponible(datos, Number(req.params.id)))
        return res.status(409).json({ error: 'El barbero ya tiene un turno en ese horario o está fuera del horario de atención (09:00 a 19:00)' });
      try {
        const set = e.campos.map((c) => `${c}=@${c}`).join(',');
        const r = db.prepare(`UPDATE ${e.tabla} SET ${set} WHERE id=@id`).run({ ...datos, id: Number(req.params.id) });
        r.changes ? res.json({ id: Number(req.params.id), ...datos }) : res.status(404).json({ error: `${e.nombre} no encontrado` });
      } catch (err) { errorDB(err, res, e.nombre); }
    });

    // DELETE
    app.delete(`${base}/:id`, (req, res) => {
      if (!idValido(req.params.id)) return res.status(400).json({ error: 'Id inválido' });
      try {
        const r = db.prepare(`DELETE FROM ${e.tabla} WHERE id=?`).run(req.params.id);
        r.changes ? res.json({ ok: true }) : res.status(404).json({ error: `${e.nombre} no encontrado` });
      } catch (err) { errorDB(err, res, e.nombre); }
    });
  }

  // ---- Horarios libres ----
  function leerConsultaHorarios(q) {
    if (!V.fechaReal(q.fecha || '')) return { error: 'Fecha inválida (use AAAA-MM-DD)' };
    if (!idValido(q.id_barbero) || !idValido(q.id_servicio)) return { error: 'Seleccione barbero y servicio' };
    const s = db.prepare('SELECT * FROM servicio WHERE id=?').get(q.id_servicio);
    if (!s) return { error: 'Servicio no encontrado' };
    if (!db.prepare('SELECT 1 FROM barbero WHERE id=?').get(q.id_barbero)) return { error: 'Barbero no encontrado' };
    return { libres: libresDe(q.fecha, Number(q.id_barbero), s.duracion_min), servicio: s };
  }

  app.get('/api/horarios-libres', (req, res) => {
    const r = leerConsultaHorarios(req.query);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ fecha: req.query.fecha, libres: r.libres });
  });

  // ---- IA 1: recomendar horario (usa OpenAI; si no hay clave o falla, usa regla local) ----
  app.post('/api/ia/recomendar-horario', async (req, res) => {
    const r = leerConsultaHorarios(req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    const pref = ['manana', 'tarde'].includes(req.body.preferencia) ? req.body.preferencia : 'cualquiera';
    const { libres } = r;

    const local = () => {
      const filtrados = libres.filter((h) => pref === 'manana' ? h < '13:00' : pref === 'tarde' ? h >= '13:00' : true);
      return (filtrados.length ? filtrados : libres).slice(0, 3);
    };

    if (!libres.length) return res.json({ libres, recomendados: [], fuente: 'local', mensaje: 'No hay horarios libres ese día' });

    try {
      const texto = await consultarIA([
        { role: 'system', content: 'Eres un asistente de una barbería. Responde SOLO con un arreglo JSON de hasta 3 horas (formato "HH:MM") elegidas de la lista dada, según la preferencia del cliente.' },
        { role: 'user', content: `Horarios libres: ${JSON.stringify(libres)}. Preferencia: ${pref}.` },
      ]);
      const elegidos = JSON.parse(texto.replace(/```json|```/g, '').trim());
      const validos = Array.isArray(elegidos) ? elegidos.filter((h) => libres.includes(h)).slice(0, 3) : [];
      if (!validos.length) throw new Error('Respuesta de IA no válida');
      res.json({ libres, recomendados: validos, fuente: 'ia' });
    } catch (e) {
      const aviso = e.code === 'NO_KEY' ? undefined : 'La IA no está disponible; se usó la recomendación local';
      res.json({ libres, recomendados: local(), fuente: 'local', aviso });
    }
  });

  // ---- IA 2: chatbot de atención ----
  function respuestaLocal(mensaje) {
    const m = mensaje.toLowerCase();
    const servicios = db.prepare('SELECT * FROM servicio ORDER BY id').all();
    const lista = servicios.map((s) => `${s.nombre} (${s.duracion_min} min, S/ ${s.precio.toFixed(2)})`).join('; ');
    if (/precio|cu[aá]nto|cuesta|costo/.test(m)) return `Nuestros precios: ${lista}.`;
    if (/servicio|ofrecen|tienen|corte|barba/.test(m)) return `Ofrecemos: ${lista}.`;
    if (/horario|hora|atienden|abren|cierran/.test(m)) return 'Atendemos de 09:00 a 19:00. Usa la pestaña Turnos para ver los horarios libres de cada barbero.';
    if (/reserv|turno|cita|agendar/.test(m)) return 'Para reservar: ve a Turnos, elige cliente, barbero, servicio y fecha, pulsa "Ver horarios libres" y guarda el turno.';
    return 'Puedo ayudarte con servicios, precios, horarios y cómo reservar un turno. ¿Qué necesitas?';
  }

  app.post('/api/ia/chat', async (req, res) => {
    const mensaje = typeof req.body?.mensaje === 'string' ? req.body.mensaje.trim() : '';
    if (!mensaje) return res.status(400).json({ error: 'Escribe un mensaje' });
    if (mensaje.length > 500) return res.status(400).json({ error: 'El mensaje no puede superar los 500 caracteres' });
    try {
      const servicios = db.prepare('SELECT nombre, duracion_min, precio FROM servicio').all();
      const respuesta = await consultarIA([
        { role: 'system', content: `Eres el asistente de una barbería. Atendemos de 09:00 a 19:00. Servicios (precio en soles): ${JSON.stringify(servicios)}. Responde breve y en español. Si preguntan algo ajeno a la barbería, indica amablemente que solo puedes ayudar con la barbería.` },
        { role: 'user', content: mensaje },
      ]);
      res.json({ respuesta, fuente: 'ia' });
    } catch (e) {
      if (e.code === 'NO_KEY') return res.json({ respuesta: respuestaLocal(mensaje), fuente: 'local' });
      console.error('Error de IA:', e.message);
      res.status(503).json({ error: 'El asistente no está disponible por ahora. Intenta más tarde.' });
    }
  });

  // ---- Errores generales ----
  app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido' });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  app.locals.db = db;
  return app;
}

module.exports = { crearApp };
