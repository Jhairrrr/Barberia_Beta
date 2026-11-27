# Barbería beta – RA3 (Taller de Programación de Aplicaciones)

Versión beta con **CRUD completo**, **API REST**, **módulo de IA** y **reporte de pruebas**.

## Cómo ejecutarlo
Requisitos: Node.js 18 o superior.

```bash
npm install
npm start          # abre http://localhost:3000
npm test           # ejecuta las 30 pruebas
```

### IA (opcional)
Copia `.env.example` como `.env` y escribe tu `OPENAI_API_KEY`.
Sin clave, el asistente y las recomendaciones funcionan en **modo local** (reglas + base de datos).

## Estructura
| Archivo | Función |
|---|---|
| `server.js` | Arranque del servidor |
| `app.js` | API REST (CRUD de 4 entidades, horarios libres, IA) |
| `db.js` | Persistencia SQLite y datos iniciales |
| `validaciones.js` | Validación de datos de entrada |
| `horarios.js` | Cálculo de horarios libres |
| `ia.js` | Conexión con OpenAI |
| `public/index.html` | Interfaz web (consume la API con fetch) |
| `tests/` | Pruebas unitarias, funcionales y de integración |

## Endpoints
| Método | Ruta | Acción |
|---|---|---|
| GET | /api/{usuarios,barberos,servicios,turnos} | Listar |
| GET | /api/{entidad}/:id | Obtener uno |
| POST | /api/{entidad} | Crear |
| PUT | /api/{entidad}/:id | Actualizar |
| DELETE | /api/{entidad}/:id | Eliminar |
| GET | /api/horarios-libres?fecha=&id_barbero=&id_servicio= | Horarios libres |
| POST | /api/ia/recomendar-horario | Recomendación de horario (IA) |
| POST | /api/ia/chat | Chatbot de atención (IA) |

## Prueba rápida con Postman
`POST http://localhost:3000/api/turnos` con body JSON:
```json
{ "fecha": "2026-12-01", "hora": "10:00", "id_usuario": 1, "id_barbero": 1, "id_servicio": 1 }
```
Repite el mismo POST y obtendrás **409** (horario ocupado).
