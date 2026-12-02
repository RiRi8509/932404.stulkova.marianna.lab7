const ticketDialog = document.querySelector('#ticket-dialog');
const ticketForm = document.querySelector('#ticket-form');

document.querySelectorAll('#create-button, #empty-create-button').forEach((button) => {
  button.addEventListener('click', () => {
    ticketForm.reset();
    document.querySelector('#ticket-event').value = 7;
    document.querySelector('#ticket-price').value = 1500;
    document.querySelector('#ticket-remaining').value = 10;
    ticketDialog.showModal();
  });
});
document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => document.getElementById(button.dataset.close).close());
});
document.querySelectorAll('form').forEach((form) => {
  form.addEventListener('submit', (event) => event.preventDefault());
});
