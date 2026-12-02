const express = require('express');
const path = require('node:path');
const ticketsRouter = require('./routes/tickets');
const { TicketError } = require('./models/tickets');
const { initializeDatabase } = require('./database/db');

const app = express();

app.use(express.json()); // Разбирает JSON-тело запроса и заполняет req.body.

app.use('/api/tickets', ticketsRouter);
// Интерфейс и API работают на одном сервере и используют одну базу.
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res) => {
  res.status(404).json({ error: 'Маршрут не найден' });
});

// Четыре аргумента обозначают middleware обработки ошибок в Express.
app.use((error, req, res, next) => {
  if (error instanceof TicketError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  if (error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Некорректный JSON' });
    return;
  }

  if (error.type === 'entity.too.large') {
    res.status(400).json({ error: 'Слишком большое тело запроса' });
    return;
  }

  if (error.code === 'SQLITE_CONSTRAINT') {
    res.status(400).json({ error: 'Данные нарушают ограничения базы данных' });
    return;
  }

  console.error(error);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

async function startServer(port = process.env.PORT || 3007) {
  await initializeDatabase();

  return new Promise((resolve, reject) => {
    const server = app.listen(port, (error) => {
      if (error) {
        reject(error);
        return;
      }
      const actualPort = server.address().port;
      console.log(`Сервер запущен: http://localhost:${actualPort}`);
      resolve(server);
    });
    server.once('error', reject);
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Не удалось запустить сервер:', error);
    process.exitCode = 1;
  });
}

module.exports = { app, startServer };
