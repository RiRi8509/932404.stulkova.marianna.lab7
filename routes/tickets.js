const express = require('express');
const {
  TicketError,
  getAllTickets,
  getTicketById,
  createTicket
} = require('../models/tickets');

const router = express.Router();

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function parsePositiveInteger(value, fieldName) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new TicketError(`${fieldName} должен быть положительным целым числом`, 400);
  }
  return number;
}

function validateTicketData(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TicketError('Тело запроса должно быть JSON-объектом', 400);
  }
  if (!Number.isInteger(body.event_id) || body.event_id <= 0) {
    throw new TicketError('event_id должен быть положительным целым числом', 400);
  }
  if (!['general', 'vip'].includes(body.type)) {
    throw new TicketError('type должен иметь значение general или vip', 400);
  }
  if (typeof body.price !== 'number' || body.price < 0) {
    throw new TicketError('price должен быть неотрицательным числом', 400);
  }
  if (!Number.isInteger(body.remaining) || body.remaining < 0) {
    throw new TicketError('remaining должен быть неотрицательным целым числом', 400);
  }
  return {
    event_id: body.event_id,
    type: body.type,
    price: body.price,
    remaining: body.remaining
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tickets = await getAllTickets();
    res.status(200).json({ tickets });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInteger(req.params.id, 'id');
    const ticket = await getTicketById(id);

    if (!ticket) {
      throw new TicketError('Билет не найден', 404);
    }

    res.status(200).json({ ticket });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = validateTicketData(req.body);
    const ticket = await createTicket(data);

    res.status(201).json({
      message: 'Билет создан',
      ticket
    });
  })
);

module.exports = router;
