-- Состав заказа №1. Цены хранятся в копейках.
SELECT o.id, o.day, u.surname, p.title, s.size, l.qty,
       l.price/100.0 AS price_rub, l.qty*l.price/100.0 AS line_rub,
       t.total/100.0 AS total_rub
FROM orders o JOIN users u ON u.login=o.client JOIN lines l ON l.sale=o.id
JOIN stock s ON s.id=l.item JOIN products p ON p.id=s.product
JOIN totals t ON t.sale=o.id WHERE o.id=1;

-- Модели для красной подсветки
SELECT p.id,p.title,SUM(s.qty) AS remaining
FROM products p JOIN stock s ON s.product=p.id
GROUP BY p.id,p.title HAVING SUM(s.qty)<=3;

-- Цена модели в рублях на текущую дату
SELECT p.title, CASE WHEN EXISTS (
  SELECT 1 FROM stock s JOIN lines l ON s.id=l.item JOIN orders o ON o.id=l.sale
  WHERE s.product=p.id AND o.day>=date('now','localtime','start of month','-1 month')
    AND o.day<date('now','localtime','start of month')
) THEN p.price ELSE CAST((75*p.price+50)/100 AS INTEGER) END /100.0 AS price_rub
FROM products p;
