PRAGMA foreign_keys=ON;
CREATE TABLE users(
 login TEXT PRIMARY KEY NOT NULL, surname TEXT NOT NULL, name TEXT NOT NULL,
 patronymic TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('Администратор','Менеджер','Авторизованный пользователь')));
CREATE TABLE categories(id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE);
CREATE TABLE types(id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE);
CREATE TABLE makers(id INTEGER PRIMARY KEY, title TEXT NOT NULL UNIQUE);
CREATE TABLE products(
 id INTEGER PRIMARY KEY, category INTEGER NOT NULL REFERENCES categories,
 kind INTEGER NOT NULL REFERENCES types, maker INTEGER NOT NULL REFERENCES makers,
 title TEXT NOT NULL, image TEXT NOT NULL, description TEXT NOT NULL, material TEXT NOT NULL,
 price INTEGER NOT NULL CHECK(price>0), UNIQUE(maker,title));
CREATE TABLE sizes(size REAL PRIMARY KEY NOT NULL CHECK(size>0));
CREATE TABLE stock(
 id INTEGER PRIMARY KEY, product INTEGER NOT NULL REFERENCES products,
 size REAL NOT NULL REFERENCES sizes, qty INTEGER NOT NULL CHECK(qty>=0 AND typeof(qty)='integer'),
 UNIQUE(product,size));
CREATE TABLE orders(
 id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL CHECK(date(day) IS NOT NULL AND day=date(day)),
 client TEXT NOT NULL REFERENCES users);
CREATE TABLE lines(
 sale INTEGER NOT NULL REFERENCES orders ON DELETE CASCADE,
 item INTEGER NOT NULL REFERENCES stock, qty INTEGER NOT NULL CHECK(qty>0 AND typeof(qty)='integer'),
 price INTEGER NOT NULL CHECK(price>0), PRIMARY KEY(sale,item));
CREATE VIEW totals AS
 SELECT sale,sum(qty*price) AS total FROM lines GROUP BY sale;
