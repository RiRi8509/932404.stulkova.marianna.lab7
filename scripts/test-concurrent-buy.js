const BASE_URL = process.env.BASE_URL || 'http://localhost:3007';

async function request(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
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

async function run() {
  const created = await request('/api/tickets', {
    method: 'POST',
    body: JSON.stringify({
      event_id: 99,
      type: 'general',
      price: 1000,
      remaining: 5
    })
  });

  if (created.status !== 201) {
    throw new Error(`Не удалось создать тестовый билет: ${JSON.stringify(created.body)}`);
  }

  const id = created.body.ticket.id;

  console.log(`Создан билет №${id} с остатком 5.`);
  console.log('Одновременно отправляются две покупки по 4 билета...');

  const purchases = await Promise.all([
    request(`/api/tickets/${id}/buy`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 4 })
    }),
    request(`/api/tickets/${id}/buy`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 4 })
    })
  ]);

  purchases.forEach((purchase, index) => {
    console.log(`Запрос ${index + 1}: HTTP ${purchase.status}`, purchase.body);
  });

  const finalState = await request(`/api/tickets/${id}`);
  console.log('Итоговое состояние:', finalState.body.ticket);

  const statuses = purchases.map((purchase) => purchase.status).sort();
  const isCorrect = statuses[0] === 200
    && statuses[1] === 400
    && finalState.body.ticket.remaining === 1;

  if (!isCorrect) {
    throw new Error('Проверка конкурентной покупки не пройдена');
  }

  console.log('Проверка пройдена: одна покупка выполнена, вторая отклонена. Остаток равен 1.');
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
