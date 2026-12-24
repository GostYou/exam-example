"""Чудо Обувь. Локальный учебный сервер."""
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from contextlib import closing
import json
import mimetypes
import secrets
import sqlite3
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent
DB = ROOT/'shop.db'
ADMIN, MANAGER, CLIENT = 'Администратор', 'Менеджер', 'Авторизованный пользователь'
sessions = {}
FIO = "surname||' '||name||' '||patronymic AS fio"

def require(ok, message='Недостаточно прав'):
    if not ok:
        raise ValueError(message)

def catalog(db, today):
    end = today.replace(day=1)
    start = (end-timedelta(days=1)).replace(day=1)
    products = {}
    for row in db.execute('''SELECT p.id,p.title,p.image,p.description,p.material,p.price,
        c.title AS category,t.title AS kind,m.title AS maker,
        NOT EXISTS(SELECT 1 FROM stock s JOIN lines l ON l.item=s.id
          JOIN orders o ON o.id=l.sale WHERE s.product=p.id AND o.day>=? AND o.day<?) AS discount
        FROM products p JOIN categories c ON p.category=c.id JOIN types t ON p.kind=t.id
        JOIN makers m ON p.maker=m.id ORDER BY p.id''',(start.isoformat(),end.isoformat())):
        p = dict(row)
        p['cost'] = (p['price']*75+50)//100 if p['discount'] else p['price']
        products[p['id']] = dict(p, sizes=[], qty=0)
    for row in db.execute('SELECT * FROM stock ORDER BY size'):
        p = products[row['product']]
        p['sizes'].append(dict(row))
        p['qty'] += row['qty']
    return list(products.values())

def process(db, action, data, token):
    db.row_factory = sqlite3.Row
    sql = db.execute
    sql('PRAGMA foreign_keys=ON')
    sql('BEGIN IMMEDIATE' if action in ('create','delete','edit') else 'BEGIN')
    today = date.today()
    if action == 'logout':
        sessions.pop(token,None)
        return {}
    if action == 'login':
        login = data['login'].strip().lower()
        row = sql(f'SELECT login,role,{FIO} FROM users WHERE login=?',(login,)).fetchone()
        require(row or not login,'Логин не найден. Проверьте раскладку и имя.')
        token = secrets.token_urlsafe(24)
        sessions[token] = dict(row) if row else dict(role='Гость',fio='Гость')
    user = sessions.get(token)
    require(user,'Войдите заново')
    staff = user['role'] in (ADMIN,MANAGER)
    if action in ('login','catalog'):
        clients = [dict(r) for r in sql(f'SELECT login,{FIO} FROM users WHERE role=? ORDER BY surname',(CLIENT,))] if staff else []
        return dict(token=token,user=user,products=catalog(db,today),clients=clients,today=str(today))
    if action == 'create':
        require(staff or user['role']==CLIENT)
        client = data.get('client') if staff else user['login']
        require(sql('SELECT 1 FROM users WHERE login=? AND role=?',(client,CLIENT)).fetchone(),'Выберите клиента')
        require(isinstance(data['items'],list) and data['items'],'Заказ пуст')
        ids = [line['id'] for line in data['items']]
        require(all(type(i) is int for i in ids) and len(ids)==len(set(ids)),
                'Проверьте позиции заказа')
        prices = {s['id']:p['cost'] for p in catalog(db,today) for s in p['sizes']}
        number = sql('INSERT INTO orders(day,client) VALUES(?,?)',(str(today),client)).lastrowid
        for line in data['items']:
            item, qty = line['id'],line['qty']
            require(type(qty) is int and 0<qty<100000 and item in prices,'Проверьте размер и количество')
            require(prices[item]==line['cost'],'Цена изменилась. Проверьте корзину.')
            require(sql('UPDATE stock SET qty=qty-? WHERE id=? AND qty>=?',(qty,item,qty)).rowcount,
                    'Остатки изменились. Проверьте корзину.')
            sql('INSERT INTO lines VALUES(?,?,?,?)',(number,item,qty,prices[item]))
        return dict(id=number,total=sql('SELECT total FROM totals WHERE sale=?',(number,)).fetchone()[0])
    if action in ('orders','mine'):
        personal = action == 'mine'
        require(user['role']==CLIENT if personal else staff)
        condition = 'WHERE client=?' if personal else ''
        params = (user['login'],) if personal else ()
        sales = [dict(r) for r in sql(f'''SELECT id,day,{FIO},total FROM orders
            JOIN users ON login=client JOIN totals ON sale=id {condition} ORDER BY day DESC,id DESC''',params)]
        for sale in sales:
            sale['items'] = [dict(r) for r in sql('''SELECT l.item,l.qty,l.price,p.title,m.title AS maker,s.size
              FROM lines l JOIN stock s ON s.id=l.item JOIN products p ON p.id=s.product
              JOIN makers m ON m.id=p.maker WHERE sale=?''',(sale['id'],))]
        return sales
    require(staff)
    require(action in ('delete','edit'),'Неизвестный метод')
    number = data['id']
    lines = dict(sql('SELECT item,qty FROM lines WHERE sale=?',(number,)).fetchall())
    require(lines,'Заказ уже удалён')
    if action == 'edit':
        require(user['role']==ADMIN)
        day = date.fromisoformat(data['day'])
        require(day<=today,'Дата позже сегодняшней')
        remove = set(data['remove'])
        require(remove < set(lines),'В заказе должна остаться хотя бы одна позиция')
        sql('UPDATE orders SET day=? WHERE id=?',(str(day),number))
    else:
        remove = set(lines)
    for item in remove:
        sql('UPDATE stock SET qty=qty+? WHERE id=?',(lines[item],item))
        sql('DELETE FROM lines WHERE sale=? AND item=?',(number,item))
    if action=='delete':
        sql('DELETE FROM orders WHERE id=?',(number,))
    return {}

class Handler(BaseHTTPRequestHandler):
    def send(self, body, mime, status=200):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path=='/':
            path='/web/index.html'
        file=(ROOT/path.lstrip('/')).resolve()
        if file.parent not in (ROOT/'web',ROOT/'img') or not file.is_file():
            return self.send_error(404)
        self.send(file.read_bytes(),mimetypes.guess_type(str(file))[0] or 'application/octet-stream')

    def do_POST(self):
        status=200
        try:
            require(self.headers.get_content_type()=='application/json','Нужен JSON')
            size=int(self.headers.get('Content-Length',0))
            require(0<size<=65536,'Неверный размер запроса')
            data=json.loads(self.rfile.read(size))
            with closing(sqlite3.connect(DB.as_uri()+'?mode=rw',uri=True)) as db, db:
                result=process(db,self.path.removeprefix('/api/'),data,self.headers.get('X-Session'))
        except (ValueError,TypeError,KeyError,AttributeError,OverflowError,sqlite3.IntegrityError) as err:
            status=400
            result={'error':str(err) if type(err)==ValueError else 'Проверьте данные запроса'}
        except sqlite3.Error:
            status,result=503,{'error':'База недоступна. Проверьте shop.db и право записи.'}
        self.send(json.dumps(result,ensure_ascii=False).encode(),'application/json; charset=utf-8',status)

if __name__=='__main__':
    if not DB.exists():
        sys.exit('Не найден shop.db. Распакуйте архив полностью.')
    for port in range(8002,8012):
        try:
            server=ThreadingHTTPServer(('127.0.0.1',port),Handler)
            break
        except OSError:
            continue
    else:
        sys.exit('Порты 8002–8011 заняты.')
    url=f'http://127.0.0.1:{port}/'
    print('Чудо Обувь •',url,'• Остановка Ctrl+C',flush=True)
    if '--no-browser' not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
