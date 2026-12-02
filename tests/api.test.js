const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Рабочая tickets.db не затрагивается: для тестов создаётся временная база.
const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lab7-test-'));
const testDatabasePath = path.join(testDirectory, 'tickets.db');
process.env.DB_PATH = testDatabasePath;

const { startServer } = require('../server');
const { db, closeDatabase, runQuery, openDatabase, getQuery } = require('../database/db');

let passed = 0;

function check(condition, message) {
  assert.ok(condition, message);
  passed += 1;
  console.log(`✓ ${message}`);
}

async function request(baseUrl, route, options = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    }
  });

  return {
    status: response.status,
    body: await response.json()
  };
}

async function createTicket(baseUrl, data) {
  return request(baseUrl, '/api/tickets', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

async function runTests() {
  const server = await startServer(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const general = await createTicket(baseUrl, {
      event_id: 7,
      type: 'general',
      price: 1500,
      remaining: 10
    });
    check(general.status === 201, 'создание билета general возвращает HTTP 201');

    const vip = await createTicket(baseUrl, {
      event_id: 7,
      type: 'vip',
      price: 2500,
      remaining: 10
    });
    check(vip.status === 201, 'создание билета vip возвращает HTTP 201');

    const anotherEvent = await createTicket(baseUrl, {
      event_id: 8,
      type: 'general',
      price: 900,
      remaining: 5
    });
    check(anotherEvent.status === 201, 'создание билета другого мероприятия возвращает HTTP 201');

    const allTickets = await request(baseUrl, '/api/tickets');
    check(
      allTickets.status === 200 && allTickets.body.tickets.length === 3,
      'GET /api/tickets возвращает все три билета'
    );

    const generalId = general.body.ticket.id;
    const byId = await request(baseUrl, `/api/tickets/${generalId}`);
    check(
      byId.status === 200 && byId.body.ticket.id === generalId,
      'получение билета по ID работает'
    );

    const filtered = await request(baseUrl, '/api/tickets?event_id=7');
    check(
      filtered.status === 200
        && filtered.body.tickets.length === 2
        && filtered.body.tickets.every((ticket) => ticket.event_id === 7),
      'фильтрация по event_id=7 возвращает два подходящих билета'
    );

    const updated = await request(baseUrl, `/api/tickets/${generalId}`, {
      method: 'PUT',
      body: JSON.stringify({
        event_id: 7,
        type: 'general',
        price: 1600,
        remaining: 10
      })
    });
    check(
      updated.status === 200 && updated.body.ticket.price === 1600,
      'PUT обновляет данные билета'
    );

    const successfulBuy = await request(baseUrl, `/api/tickets/${generalId}/buy`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 3 })
    });
    check(
      successfulBuy.status === 200 && successfulBuy.body.ticket.remaining === 7,
      'успешная покупка уменьшает остаток с 10 до 7'
    );

    const failedBuy = await request(baseUrl, `/api/tickets/${generalId}/buy`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 8 })
    });
    check(
      failedBuy.status === 400,
      'покупка при недостаточном остатке возвращает HTTP 400'
    );

    const afterRollback = await request(baseUrl, `/api/tickets/${generalId}`);
    check(
      afterRollback.body.ticket.remaining === 7,
      'после ROLLBACK остаток остаётся равным 7'
    );

    const lastTicket = await createTicket(baseUrl, {
      event_id: 9,
      type: 'vip',
      price: 3000,
      remaining: 1
    });
    const lastTicketId = lastTicket.body.ticket.id;
    const buyLast = await request(baseUrl, `/api/tickets/${lastTicketId}/buy`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 1 })
    });
    check(
      buyLast.status === 200 && buyLast.body.ticket.remaining === 0,
      'покупка последнего билета оставляет допустимый остаток 0'
    );

    const concurrentTicket = await createTicket(baseUrl, {
      event_id: 10,
      type: 'general',
      price: 1100,
      remaining: 5
    });
    const concurrentId = concurrentTicket.body.ticket.id;

    const concurrentResults = await Promise.all([
      request(baseUrl, `/api/tickets/${concurrentId}/buy`, {
        method: 'POST',
        body: JSON.stringify({ quantity: 4 })
      }),
      request(baseUrl, `/api/tickets/${concurrentId}/buy`, {
        method: 'POST',
        body: JSON.stringify({ quantity: 4 })
      })
    ]);

    const concurrentStatuses = concurrentResults
      .map((result) => result.status)
      .sort((left, right) => left - right);
    const concurrentFinal = await request(baseUrl, `/api/tickets/${concurrentId}`);
    check(
      concurrentStatuses[0] === 200
        && concurrentStatuses[1] === 400
        && concurrentFinal.body.ticket.remaining === 1,
      'при двух одновременных покупках одна проходит, вторая отклоняется, остаток равен 1'
    );

    const anotherEventId = anotherEvent.body.ticket.id;
    const deleted = await request(baseUrl, `/api/tickets/${anotherEventId}`, {
      method: 'DELETE'
    });
    check(deleted.status === 200, 'DELETE удаляет существующий билет');

    const deletedTicket = await request(baseUrl, `/api/tickets/${anotherEventId}`);
    check(deletedTicket.status === 404, 'удалённый билет больше не найден');

    const missingTicket = await request(baseUrl, '/api/tickets/999999');
    check(missingTicket.status === 404, 'несуществующий билет возвращает HTTP 404');

    const invalidType = await createTicket(baseUrl, {
      event_id: 7,
      type: 'student',
      price: 1000,
      remaining: 5
    });
    check(invalidType.status === 400, 'некорректный тип билета возвращает HTTP 400');

    const negativePrice = await createTicket(baseUrl, {
      event_id: 7,
      type: 'general',
      price: -1,
      remaining: 5
    });
    check(negativePrice.status === 400, 'отрицательная цена возвращает HTTP 400');

    const negativeRemaining = await createTicket(baseUrl, {
      event_id: 7,
      type: 'general',
      price: 1000,
      remaining: -1
    });
    check(negativeRemaining.status === 400, 'отрицательный остаток возвращает HTTP 400');

    const invalidQuantity = await request(baseUrl, `/api/tickets/${generalId}/buy`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 0 })
    });
    check(invalidQuantity.status === 400, 'quantity=0 возвращает HTTP 400');

    for (const id of ['abc', '0', '-1', '1.5', '9007199254740992', '1%20OR%201=1']) {
      const invalid = await request(baseUrl, `/api/tickets/${id}`);
      check(invalid.status === 400, `некорректный id=${id} отклонён`);
    }

    for (const value of ['', '-1', '1.5', '7&event_id=8']) {
      const invalid = await request(baseUrl, `/api/tickets?event_id=${value}`);
      check(invalid.status === 400, `некорректный фильтр event_id=${value} отклонён`);
    }

    for (const body of [{}, [], null, { type: 'vip' }]) {
      const invalid = await createTicket(baseUrl, body);
      check(invalid.status === 400, `некорректное тело ${JSON.stringify(body)} отклонено`);
    }

    for (const quantity of [-2, 1.5, '2', true, null]) {
      const invalid = await request(baseUrl, `/api/tickets/${generalId}/buy`, {
        method: 'POST', body: JSON.stringify({ quantity })
      });
      check(invalid.status === 400, `некорректное quantity=${JSON.stringify(quantity)} отклонено`);
    }

    const invalidUpdate = await request(baseUrl, `/api/tickets/${generalId}`, {
      method: 'PUT',
      body: JSON.stringify({ event_id: 7, type: 'general', price: 1600, remaining: -1 })
    });
    check(invalidUpdate.status === 400, 'PUT не допускает отрицательный остаток');

    for (const operation of ['PUT', 'DELETE', 'BUY']) {
      const missing = await request(baseUrl, `/api/tickets/999999${operation === 'BUY' ? '/buy' : ''}`, {
        method: operation === 'BUY' ? 'POST' : operation,
        body: operation === 'DELETE' ? undefined : JSON.stringify(operation === 'BUY'
          ? { quantity: 1 }
          : { event_id: 7, type: 'vip', price: 2000, remaining: 1 })
      });
      check(missing.status === 404, `${operation} для отсутствующего билета возвращает 404`);
    }

    const malformed = await request(baseUrl, '/api/tickets', { method: 'POST', body: '{broken' });
    check(malformed.status === 400, 'ошибочный JSON возвращает JSON-ошибку 400');
    const unknown = await request(baseUrl, '/missing-route');
    check(unknown.status === 404, 'неизвестный маршрут возвращает JSON-ошибку 404');

    for (const sql of [
      'UPDATE tickets SET remaining = -1 WHERE id = ?',
      'UPDATE tickets SET price = -1 WHERE id = ?',
      "UPDATE tickets SET type = 'invalid' WHERE id = ?",
      'UPDATE tickets SET remaining = 1.5 WHERE id = ?',
      'UPDATE tickets SET event_id = NULL WHERE id = ?'
    ]) {
      await assert.rejects(runQuery(db, sql, [generalId]), { code: 'SQLITE_CONSTRAINT' });
      check(true, `ограничение SQLite отклоняет: ${sql}`);
    }

    const secondConnection = openDatabase();
    const persisted = await getQuery(secondConnection, 'SELECT remaining FROM tickets WHERE id = ?', [generalId]);
    await closeDatabase(secondConnection);
    check(persisted.remaining === 7, 'другое соединение читает сохранённые данные из файла');

    // Искусственная ошибка SQL проверяет ветку 500 и откат начатой покупки.
    await runQuery(db, `CREATE TRIGGER test_failure BEFORE UPDATE ON tickets
      BEGIN SELECT * FROM missing_table_for_test; END`);
    const originalConsoleError = console.error;
    let internalFailure;
    try {
      console.error = () => {};
      internalFailure = await request(baseUrl, `/api/tickets/${generalId}/buy`, {
        method: 'POST', body: JSON.stringify({ quantity: 1 })
      });
    } finally {
      console.error = originalConsoleError;
      await runQuery(db, 'DROP TRIGGER test_failure');
    }
    check(internalFailure.status === 500, 'внутренняя ошибка SQLite возвращает JSON и HTTP 500');
    const afterFailure = await request(baseUrl, `/api/tickets/${generalId}/buy`, {
      method: 'POST', body: JSON.stringify({ quantity: 1 })
    });
    check(afterFailure.status === 200 && afterFailure.body.ticket.remaining === 6,
      'после внутренней ошибки транзакция завершена, следующая покупка работает');

    console.log(`\nВсе проверки пройдены: ${passed}.`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await closeDatabase(db);

    for (const suffix of ['', '-shm', '-wal']) {
      fs.rmSync(`${testDatabasePath}${suffix}`, { force: true });
    }
    fs.rmdirSync(testDirectory);
  }
}

runTests().catch((error) => {
  console.error('\nТестирование завершилось ошибкой:', error);
  process.exitCode = 1;
});
