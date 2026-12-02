const { db, runQuery, getQuery, allQuery } = require('../database/db');

class TicketError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'TicketError';
    this.statusCode = statusCode;
  }
}

async function getAllTickets() {
  return allQuery(db, 'SELECT * FROM tickets ORDER BY id');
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

module.exports = {
  TicketError,
  getAllTickets,
  getTicketById,
  createTicket
};
