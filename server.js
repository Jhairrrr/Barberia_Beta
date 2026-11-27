require('dotenv').config();
const { crearApp } = require('./app');

const PORT = process.env.PORT || 3000;
crearApp('barberia.db').listen(PORT, () => {
  console.log(`Barbería beta lista en http://localhost:${PORT}`);
  console.log(process.env.OPENAI_API_KEY ? 'IA: OpenAI activa' : 'IA: modo local (sin OPENAI_API_KEY)');
});
