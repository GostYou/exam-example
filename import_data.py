"""Разовая сборка базы из исходных таблиц. Требуется openpyxl."""
from pathlib import Path
import sqlite3
import openpyxl

ROOT = Path(__file__).resolve().parent
def rows(table):
    book = openpyxl.load_workbook(ROOT/'source'/f'{table}_import.xlsx', data_only=True)
    return list(book.active.values)[1:]

def key(title, maker):
    return ' '.join(title.split()).split(' — база для деловых образов')[0], maker

def build(path):
    if path.exists():
        raise SystemExit('Файл уже существует. Выберите новое имя.')
    db = sqlite3.connect(path)
    sql = db.execute
    db.executescript((ROOT/'schema.sql').read_text(encoding='utf8'))
    def ref(table, title):
        sql(f'INSERT OR IGNORE INTO {table}(title) VALUES (?)', (title,))
        return sql(f'SELECT id FROM {table} WHERE title=?',(title,)).fetchone()[0]
    users, models, items = {}, {}, {}
    with db:
        for last, first, mid, login, role in rows('Users'):
            sql('INSERT INTO users VALUES (?,?,?,?,?)',(login,last,first,mid,role))
            users[' '.join([last,first,mid])] = login
        db.executemany('INSERT INTO sizes VALUES (?)',rows('Sizes'))
        for cat, kind, img, title, maker, desc, mat, price in rows('Products'):
            values = (ref('categories',cat),ref('types',kind),ref('makers',maker),
                      ' '.join(title.split()),img,desc,mat,round(price*100))
            models[key(title,maker)] = sql('INSERT INTO products VALUES(NULL,?,?,?,?,?,?,?,?)',values).lastrowid
        for title, maker, size, qty in rows('Stock_Items'):
            model = models[key(title,maker)]
            items[model,float(size)] = sql('INSERT INTO stock VALUES(NULL,?,?,?)',(model,size,qty)).lastrowid
        for number, day, client, cat, title, maker, size, qty, price in rows('Orders'):
            sql('INSERT OR IGNORE INTO orders VALUES(?,?,?)',(number,day.date().isoformat(),users[client]))
            item = items[models[key(title,maker)],float(size)]
            sql('INSERT INTO lines VALUES(?,?,?,?)',(number,item,qty,round(price*100)))
        assert not sql('PRAGMA foreign_key_check').fetchall()
    db.close()

if __name__ == '__main__':
    build(ROOT/'rebuilt.db')
