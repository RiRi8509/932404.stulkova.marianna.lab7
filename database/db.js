const fs = require('node:fs');
const path = require('node:path');
const sqlite3 = require('sqlite3').verbose();

const defaultDatabasePath = path.join(__dirname, 'tickets.db');
const databasePath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : defaultDatabasePath;

fs.mkdirSync(path.dirname(databasePath), { recursive: true });

function openDatabase() {
  const connection = new sqlite3.Database(databasePath);
  // При занятой базе драйвер ждёт до пяти секунд вместо немедленной ошибки.
  connection.configure('busyTimeout', 5000);
  return connection;
}

const db = openDatabase();

function runQuery(connection, sql, params = []) {
  // Обычная function нужна, чтобы прочитать this.lastID и this.changes драйвера.
  return new Promise((resolve, reject) => {
    connection.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }

      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function getQuery(connection, sql, params = []) {
  return new Promise((resolve, reject) => {
    connection.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(row);
    });
  });
}

function allQuery(connection, sql, params = []) {
  return new Promise((resolve, reject) => {
    connection.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows);
    });
  });
}

function closeDatabase(connection) {
  return new Promise((resolve, reject) => {
    connection.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

async function initializeDatabase() {
  // WAL позволяет читателям работать во время транзакции записи.
  await runQuery(db, 'PRAGMA journal_mode = WAL');
  await runQuery(
    db,
    `
      CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER NOT NULL CHECK (
          event_id > 0 AND event_id = CAST(event_id AS INTEGER)
        ),
        type TEXT NOT NULL CHECK (type IN ('general', 'vip')),
        price REAL NOT NULL CHECK (price >= 0),
        remaining INTEGER NOT NULL CHECK (
          remaining >= 0 AND remaining = CAST(remaining AS INTEGER)
        )
      )
    `
  );
}

module.exports = {
  db,
  databasePath,
  openDatabase,
  runQuery,
  getQuery,
  allQuery,
  closeDatabase,
  initializeDatabase
};
