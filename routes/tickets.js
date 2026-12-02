const express = require('express');
const {
  TicketError,
  getAllTickets,
  getTicketById,
  createTicket,
  updateTicket,
  deleteTicket,
  buyTicket
} = require('../models/tickets');

const router = express.Router();

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function parsePositiveInteger(value, fieldName) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new TicketError(`${fieldName} должен быть положительным целым числом`, 400);
  }
  const number = Number(value);

  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new TicketError(`${fieldName} должен быть положительным целым числом`, 400);
  }

  return number;
}

function validateTicketData(body) {
  // Проверяем значения до выполнения SQL; CHECK служит второй защитой в БД.
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TicketError('Тело запроса должно быть JSON-объектом', 400);
  }
  const requiredFields = ['event_id', 'type', 'price', 'remaining'];
  const missingFields = requiredFields.filter(
    (field) => !Object.prototype.hasOwnProperty.call(body, field)
  );

  if (missingFields.length > 0) {
    throw new TicketError(
      `Отсутствуют обязательные поля: ${missingFields.join(', ')}`,
      400
    );
  }

  if (!Number.isSafeInteger(body.event_id) || body.event_id <= 0) {
    throw new TicketError('event_id должен быть положительным целым числом', 400);
  }

  if (!['general', 'vip'].includes(body.type)) {
    throw new TicketError('type должен иметь значение general или vip', 400);
  }

  if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0) {
    throw new TicketError('price должен быть неотрицательным числом', 400);
  }

  if (!Number.isSafeInteger(body.remaining) || body.remaining < 0) {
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
    const eventId = req.query.event_id === undefined
      ? undefined
      : parsePositiveInteger(req.query.event_id, 'event_id');

    const tickets = await getAllTickets(eventId);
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

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInteger(req.params.id, 'id');
    const data = validateTicketData(req.body);
    const ticket = await updateTicket(id, data);

    if (!ticket) {
      throw new TicketError('Билет не найден', 404);
    }

    res.status(200).json({
      message: 'Билет обновлён',
      ticket
    });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInteger(req.params.id, 'id');
    const deleted = await deleteTicket(id);

    if (!deleted) {
      throw new TicketError('Билет не найден', 404);
    }

    res.status(200).json({
      message: 'Билет удалён',
      deletedId: id
    });
  })
);

router.post(
  '/:id/buy',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInteger(req.params.id, 'id');
    const quantity = req.body && req.body.quantity;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new TicketError('quantity должен быть положительным целым числом', 400);
    }
    const ticket = await buyTicket(id, quantity);

    res.status(200).json({
      message: 'Покупка выполнена',
      ticket
    });
  })
);

module.exports = router;
