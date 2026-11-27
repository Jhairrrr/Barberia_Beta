// Validaciones de datos de entrada (pruebas unitarias en tests/unit.test.js)
const ESTADOS = ['pendiente', 'confirmado', 'cancelado'];
const reCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const reFecha = /^\d{4}-\d{2}-\d{2}$/;
const reHora = /^([01]\d|2[0-3]):[0-5]\d$/;

const vacio = (v) => v === undefined || v === null || String(v).trim() === '';

function fechaReal(f) {
  if (!reFecha.test(f)) return false;
  const d = new Date(f + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === f;
}

function validarUsuario(u) {
  if (vacio(u.nombre) || vacio(u.correo)) return 'Nombre y correo son obligatorios';
  if (!reCorreo.test(u.correo)) return 'Correo inválido (ejemplo: nombre@correo.com)';
  if (!vacio(u.telefono) && !/^\d{9}$/.test(u.telefono)) return 'El teléfono debe tener 9 dígitos';
  if (!['cliente', 'admin'].includes(u.rol)) return 'Rol inválido (cliente o admin)';
  return null;
}

function validarBarbero(b) {
  if (vacio(b.nombre)) return 'El nombre del barbero es obligatorio';
  return null;
}

function validarServicio(s) {
  if (vacio(s.nombre)) return 'El nombre del servicio es obligatorio';
  if (!Number.isInteger(s.duracion_min) || s.duracion_min <= 0) return 'La duración debe ser un número entero de minutos mayor a 0';
  if (typeof s.precio !== 'number' || isNaN(s.precio) || s.precio < 0) return 'El precio debe ser un número mayor o igual a 0';
  return null;
}

function validarTurno(t) {
  if (vacio(t.fecha) || vacio(t.hora) || !t.id_usuario || !t.id_barbero || !t.id_servicio)
    return 'Todos los campos son obligatorios';
  if (!fechaReal(t.fecha)) return 'Fecha inválida (use AAAA-MM-DD)';
  if (!reHora.test(t.hora)) return 'Hora inválida (use HH:MM)';
  if (!ESTADOS.includes(t.estado)) return 'Estado inválido (pendiente, confirmado o cancelado)';
  return null;
}

module.exports = { ESTADOS, validarUsuario, validarBarbero, validarServicio, validarTurno, fechaReal, reHora };
