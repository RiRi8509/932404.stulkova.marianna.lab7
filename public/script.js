// Браузер обращается к тому же API, которое проверяется через Postman.
const state = { tickets: [], eventId: '', busy: false, deleteId: null };
const list = document.querySelector('#ticket-list');
const template = document.querySelector('#ticket-template');
const catalogMessage = document.querySelector('#catalog-message');
const ticketDialog = document.querySelector('#ticket-dialog');
const deleteDialog = document.querySelector('#delete-dialog');
const ticketForm = document.querySelector('#ticket-form');
const filterInput = document.querySelector('#event-filter');
const money = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', maximumFractionDigits: 2
});

function showMessage(message, isError = false) {
  catalogMessage.textContent = message;
  catalogMessage.classList.toggle('is-error', isError);
}

function updateBusy() {
  document.querySelectorAll('button').forEach((button) => {
    button.disabled = state.busy || button.dataset.soldOut === 'true';
  });
  list.setAttribute('aria-busy', String(state.busy));
}

async function withBusy(action) {
  if (state.busy) return;
  state.busy = true;
  updateBusy();
  try {
    await action();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    state.busy = false;
    updateBusy();
  }
}

function setConnection(connected) {
  const indicator = document.querySelector('#connection-status');
  indicator.textContent = connected ? 'Сервер подключён · SQLite' : 'Нет связи с сервером';
  indicator.classList.toggle('is-error', !connected);
}

// Данные ответа выводятся через textContent: ввод пользователя не становится HTML.
function addLog(method, path, status, data) {
  document.querySelector('#request-empty').hidden = true;
  const log = document.querySelector('#request-log');
  const item = document.createElement('li');
  const row = document.createElement('div');
  row.className = 'log-row';
  for (const [className, text] of [
    ['log-method', method], ['log-path', path],
    ['log-status', status ? `HTTP ${status}` : 'СЕТЬ НЕДОСТУПНА']
  ]) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    if (className === 'log-status' && (status >= 400 || !status)) span.classList.add('is-error');
    row.append(span);
  }
  const message = document.createElement('p');
  message.className = 'log-message';
  message.textContent = data.error || data.message || 'Данные получены';
  if (data.ticket) message.textContent += ` · Запись №${data.ticket.id}, остаток: ${data.ticket.remaining}`;
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Показать JSON-ответ';
  const code = document.createElement('pre');
  code.textContent = JSON.stringify(data, null, 2);
  details.append(summary, code);
  item.append(row, message, details);
  log.prepend(item);
  while (log.children.length > 8) log.lastElementChild.remove();
}

async function request(path, method = 'GET', body, record = true) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (error) {
    setConnection(false);
    const data = { error: 'Нет связи с сервером. Проверь, что npm start продолжает работать, и нажми «Обновить».' };
    if (record) addLog(method, path, 0, data);
    throw new Error(data.error);
  }
  setConnection(true);
  const data = await response.json();
  if (record) addLog(method, path, response.status, data);
  if (!response.ok) {
    const error = new Error(data.error || 'Не удалось выполнить запрос');
    error.status = response.status;
    throw error;
  }
  return { status: response.status, data };
}

function renderTickets() {
  list.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const ticket of state.tickets) {
    const card = template.content.firstElementChild.cloneNode(true);
    card.dataset.id = ticket.id;
    card.classList.toggle('is-vip', ticket.type === 'vip');
    card.classList.toggle('is-sold-out', ticket.remaining === 0);
    card.querySelector('.event-tag').textContent = `Мероприятие №${ticket.event_id}`;
    card.querySelector('.category-badge').textContent = ticket.type.toUpperCase();
    card.querySelector('.ticket-title').textContent = ticket.type === 'vip' ? 'Особое место' : 'Обычный билет';
    card.querySelector('.ticket-subtitle').textContent = ticket.type === 'vip' ? 'Категория VIP' : 'Категория General';
    card.querySelector('.ticket-price strong').textContent = money.format(ticket.price);
    card.querySelector('.availability-text').textContent = ticket.remaining > 0
      ? `Свободных мест: ${ticket.remaining}` : 'Все билеты проданы';
    card.querySelector('.record-id').textContent = `ID ${String(ticket.id).padStart(3, '0')}`;
    const buyButton = card.querySelector('.buy-button');
    buyButton.dataset.soldOut = String(ticket.remaining === 0);
    buyButton.disabled = ticket.remaining === 0 || state.busy;
    if (ticket.remaining === 0) buyButton.textContent = 'Мест нет';
    const label = `${ticket.type.toUpperCase()}, мероприятие №${ticket.event_id}, запись №${ticket.id}`;
    card.querySelector('.quantity-input').setAttribute('aria-label', `Количество билетов: ${label}`);
    card.querySelector('.edit-button').setAttribute('aria-label', `Изменить: ${label}`);
    card.querySelector('.delete-button').setAttribute('aria-label', `Удалить: ${label}`);
    fragment.append(card);
  }
  list.append(fragment);
  document.querySelector('#record-count').textContent = state.tickets.length;
  document.querySelector('#event-count').textContent = new Set(state.tickets.map((ticket) => ticket.event_id)).size;
  document.querySelector('#remaining-count').textContent = state.tickets.reduce((sum, ticket) => sum + ticket.remaining, 0);
  document.querySelector('#filter-description').textContent = state.eventId
    ? `Мероприятие №${state.eventId}` : 'По всем мероприятиям';
  document.querySelector('#reset-filter').hidden = !state.eventId;
  document.querySelector('#empty-state').hidden = state.tickets.length > 0;
  document.querySelector('#empty-description').textContent = state.eventId
    ? `Для мероприятия №${state.eventId} пока нет билетов. Сбрось фильтр или добавь запись.`
    : 'Добавь первую категорию билетов, чтобы начать.';
}

async function loadTickets() {
  try {
    const path = '/api/tickets' + (state.eventId ? `?event_id=${encodeURIComponent(state.eventId)}` : '');
    const { data } = await request(path, 'GET', undefined, false);
    state.tickets = data.tickets;
    renderTickets();
    showMessage('');
    return true;
  } catch (error) {
    showMessage(error.message, true);
    return false;
  }
}

function openTicketDialog(ticket) {
  ticketForm.reset();
  document.querySelector('#ticket-id').value = ticket ? ticket.id : '';
  document.querySelector('#ticket-event').value = ticket ? ticket.event_id : (state.eventId || 7);
  document.querySelector('#ticket-type').value = ticket ? ticket.type : 'general';
  document.querySelector('#ticket-price').value = ticket ? ticket.price : 1500;
  document.querySelector('#ticket-remaining').value = ticket ? ticket.remaining : 10;
  document.querySelector('#dialog-title').textContent = ticket ? `Изменить билет №${ticket.id}` : 'Новая категория';
  document.querySelector('#save-ticket').textContent = ticket ? 'Сохранить изменения' : 'Создать билет';
  document.querySelector('#form-error').hidden = true;
  ticketDialog.showModal();
}

document.querySelector('#create-button').addEventListener('click', () => openTicketDialog());
document.querySelector('#empty-create-button').addEventListener('click', () => openTicketDialog());

document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => document.getElementById(button.dataset.close).close());
});
document.querySelectorAll('dialog').forEach((dialog) => {
  dialog.addEventListener('cancel', (event) => { if (state.busy) event.preventDefault(); });
});

ticketForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!ticketForm.reportValidity()) return;
  withBusy(async () => {
    const id = document.querySelector('#ticket-id').value;
    const data = {
      event_id: Number(document.querySelector('#ticket-event').value),
      type: document.querySelector('#ticket-type').value,
      price: Number(document.querySelector('#ticket-price').value),
      remaining: Number(document.querySelector('#ticket-remaining').value)
    };
    const errorMessage = document.querySelector('#form-error');
    errorMessage.hidden = true;
    try {
      const result = await request(id ? `/api/tickets/${id}` : '/api/tickets', id ? 'PUT' : 'POST', data);
      ticketDialog.close();
      if (await loadTickets()) {
        showMessage(`${result.data.message}. ID: ${result.data.ticket.id}.` +
          (state.eventId && Number(state.eventId) !== data.event_id ? ' Запись не показана из-за выбранного фильтра.' : ''));
      }
    } catch (error) {
      errorMessage.textContent = error.message;
      errorMessage.hidden = false;
    }
  });
});

list.addEventListener('submit', (event) => {
  if (!event.target.matches('.buy-form')) return;
  event.preventDefault();
  const form = event.target;
  if (!form.reportValidity()) return;
  const id = Number(form.closest('.ticket-card').dataset.id);
  const quantity = Number(form.querySelector('.quantity-input').value);
  withBusy(async () => {
    try {
      const { data } = await request(`/api/tickets/${id}/buy`, 'POST', { quantity });
      if (await loadTickets()) showMessage(`Покупка выполнена. Запись №${id}: осталось ${data.ticket.remaining}.`);
    } catch (error) {
      if (await loadTickets()) showMessage(`Покупка не выполнена: ${error.message}. Остаток обновлён по данным сервера.`, true);
    }
  });
});

list.addEventListener('click', (event) => {
  const edit = event.target.closest('.edit-button');
  const remove = event.target.closest('.delete-button');
  if (!edit && !remove) return;
  const id = Number((edit || remove).closest('.ticket-card').dataset.id);
  const ticket = state.tickets.find((item) => item.id === id);
  if (edit) {
    openTicketDialog(ticket);
    return;
  }
  state.deleteId = id;
  document.querySelector('#delete-description').textContent =
    `Будет удалена запись №${id}: ${ticket.type.toUpperCase()}, мероприятие №${ticket.event_id}. Восстановить её можно только созданием новой записи.`;
  document.querySelector('#delete-error').hidden = true;
  deleteDialog.showModal();
});

document.querySelector('#confirm-delete').addEventListener('click', () => withBusy(async () => {
  try {
    const id = state.deleteId;
    await request(`/api/tickets/${id}`, 'DELETE');
    deleteDialog.close();
    state.deleteId = null;
    if (await loadTickets()) showMessage(`Запись №${id} удалена.`);
  } catch (error) {
    document.querySelector('#delete-error').textContent = error.message;
    document.querySelector('#delete-error').hidden = false;
  }
}));

document.querySelector('#filter-form').addEventListener('submit', (event) => {
  event.preventDefault();
  withBusy(async () => {
    state.eventId = filterInput.value;
    await loadTickets();
  });
});
document.querySelector('#reset-filter').addEventListener('click', () => withBusy(async () => {
  state.eventId = '';
  filterInput.value = '';
  await loadTickets();
}));
document.querySelector('#refresh-button').addEventListener('click', () => withBusy(loadTickets));

document.querySelector('#concurrent-button').addEventListener('click', () => withBusy(async () => {
  const result = document.querySelector('#demo-result');
  result.hidden = false;
  result.textContent = 'Создаём отдельную запись и отправляем два запроса…';
  try {
    const created = await request('/api/tickets', 'POST', {
      event_id: 99, type: 'general', price: 1000, remaining: 5
    });
    const id = created.data.ticket.id;
    // У каждого запроса свой Promise; обе покупки отправляются одновременно.
    const purchases = await Promise.allSettled([
      request(`/api/tickets/${id}/buy`, 'POST', { quantity: 4 }),
      request(`/api/tickets/${id}/buy`, 'POST', { quantity: 4 })
    ]);
    const statuses = purchases.map((purchase) => purchase.status === 'fulfilled'
      ? purchase.value.status : (purchase.reason.status || 0));
    const final = await request(`/api/tickets/${id}`, 'GET', undefined, false);
    const remaining = final.data.ticket.remaining;
    const passed = statuses.includes(200) && statuses.includes(400) && remaining === 1;
    result.textContent = `${passed ? 'Проверка пройдена' : 'Результат отличается от ожидаемого'}. ` +
      `Запись №${id} · Запрос 1: HTTP ${statuses[0]} · Запрос 2: HTTP ${statuses[1]} · Остаток: ${remaining}.`;
    await loadTickets();
  } catch (error) {
    result.textContent = `Не удалось завершить проверку: ${error.message}`;
    await loadTickets();
  }
}));

withBusy(loadTickets);
