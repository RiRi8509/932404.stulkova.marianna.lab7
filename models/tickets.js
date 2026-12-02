const {
  db,
  openDatabase,
  runQuery,
  getQuery,
  allQuery,
  closeDatabase
} = require('../database/db');

class TicketError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'TicketError';
    this.statusCode = statusCode;
  }
}

async function getAllTickets(eventId) {
  if (eventId === undefined) {
    return allQuery(db, 'SELECT * FROM tickets ORDER BY id');
  }

  return allQuery(
    db,
    'SELECT * FROM tickets WHERE event_id = ? ORDER BY id',
    [eventId]
  );
}

async function getTicketById(id) {
  return getQuery(db, 'SELECT * FROM tickets WHERE id = ?', [id]);
}

async function createTicket(data) {
  const result = await runQuery(
    db,
    `
      INSERT INTO tickets (event_id, type, price, remaining)
      VALUES (?, ?, ?, ?)
    `,
    [data.event_id, data.type, data.price, data.remaining]
  );

  return getTicketById(result.lastID);
}

async function updateTicket(id, data) {
  const result = await runQuery(
    db,
    `
      UPDATE tickets
      SET event_id = ?, type = ?, price = ?, remaining = ?
      WHERE id = ?
    `,
    [data.event_id, data.type, data.price, data.remaining, id]
  );

  if (result.changes === 0) {
    return undefined;
  }

  return getTicketById(id);
}

async function deleteTicket(id) {
  const result = await runQuery(
    db,
    'DELETE FROM tickets WHERE id = ?',
    [id]
  );

  return result.changes > 0;
}

async function rollbackQuietly(connection) {
  try {
    await runQuery(connection, 'ROLLBACK');
  } catch (rollbackError) {
    // Если SQLite уже завершил транзакцию, повторный ROLLBACK не требуется.
  }
}

async function buyTicket(id, quantity) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new TicketError('quantity должен быть положительным целым числом', 400);
  }
  // Для каждой покупки используется отдельное соединение. Благодаря этому
  // команды разных транзакций не могут перемешаться на одном соединении.
  const connection = openDatabase();
  let transactionStarted = false;

  try {
    await runQuery(connection, 'BEGIN IMMEDIATE');
    transactionStarted = true;

    const ticket = await getQuery(
      connection,
      'SELECT * FROM tickets WHERE id = ?',
      [id]
    );

    if (!ticket) {
      throw new TicketError('Билет не найден', 404);
    }

    try {
      // CHECK (remaining >= 0) отклонит UPDATE, если билетов недостаточно.
      const result = await runQuery(
        connection,
        'UPDATE tickets SET remaining = remaining - ? WHERE id = ?',
        [quantity, id]
      );
      if (result.changes !== 1) {
        throw new Error('Не удалось обновить остаток билета');
      }
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT') {
        throw new TicketError('Недостаточно билетов для покупки', 400);
      }

      throw error;
    }

    const updatedTicket = await getQuery(
      connection,
      'SELECT * FROM tickets WHERE id = ?',
      [id]
    );

    if (updatedTicket.remaining < 0) {
      throw new TicketError('Остаток билетов не может быть отрицательным', 400);
    }

    await runQuery(connection, 'COMMIT');
    transactionStarted = false;

    return updatedTicket;
  } catch (error) {
    if (transactionStarted) {
      await rollbackQuietly(connection);
    }

    throw error;
  } finally {
    await closeDatabase(connection);
  }
}

module.exports = {
  TicketError,
  getAllTickets,
  getTicketById,
  createTicket,
  updateTicket,
  deleteTicket,
  buyTicket
};
