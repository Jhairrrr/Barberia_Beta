// Persistencia: SQLite (archivo local). Usa ':memory:' para pruebas.
const Database = require('better-sqlite3');

function crearDB(ruta = 'barberia.db') {
  const db = new Database(ruta);
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS usuario (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      correo TEXT NOT NULL UNIQUE,
      telefono TEXT DEFAULT '',
      rol TEXT NOT NULL DEFAULT 'cliente'
    );
    CREATE TABLE IF NOT EXISTS barbero (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      especialidad TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS servicio (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      duracion_min INTEGER NOT NULL,
      precio REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS turno (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'pendiente',
      id_usuario INTEGER NOT NULL REFERENCES usuario(id),
      id_barbero INTEGER NOT NULL REFERENCES barbero(id),
      id_servicio INTEGER NOT NULL REFERENCES servicio(id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_turno_activo
      ON turno (fecha, hora, id_barbero) WHERE estado != 'cancelado';
  `);

  // Datos iniciales para poder probar de inmediato
  if (db.prepare('SELECT COUNT(*) n FROM servicio').get().n === 0) {
    const s = db.prepare('INSERT INTO servicio (nombre, duracion_min, precio) VALUES (?,?,?)');
    s.run('Corte clásico', 30, 15); s.run('Barba', 30, 10); s.run('Corte + barba', 60, 22);
    const b = db.prepare('INSERT INTO barbero (nombre, especialidad) VALUES (?,?)');
    b.run('Carlos Ruiz', 'Fade y degradados'); b.run('Luis Paredes', 'Barba y perfilado');
    db.prepare('INSERT INTO usuario (nombre, correo, telefono, rol) VALUES (?,?,?,?)')
      .run('Cliente de prueba', 'cliente@correo.com', '987654321', 'cliente');
  }
  return db;
}

module.exports = { crearDB };
