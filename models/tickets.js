const { db, runQuery, getQuery, allQuery } = require('../database/db');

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

module.exports = {
  TicketError,
  getAllTickets,
  getTicketById,
  createTicket,
  updateTicket,
  deleteTicket
};
