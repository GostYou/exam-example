"""Проверки на временной копии в памяти."""
import unittest
import sqlite3
from datetime import date
import main

class TestShop(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:')
        src=sqlite3.connect(main.DB.as_uri()+'?mode=ro',uri=True)
        src.backup(self.db)
        src.close()
        self.addCleanup(self.db.close)
        self.tokens={}
        for login in ('','asidorova','isivanov','papetrov'):
            self.tokens[login]=self.call('', 'login',login=login)['token']

    def call(self, who, action, **data):
        with self.db:
            return main.process(self.db,action,data,self.tokens.get(who))

    def qty(self):
        return self.db.execute('SELECT qty FROM stock WHERE id=1').fetchone()[0]

    def test_personal_history(self):
        own=self.call('asidorova','mine',client='dsmirnov')
        self.assertTrue(own)
        self.assertTrue(all(o['fio']=='Сидорова Анна Дмитриевна' for o in own))
        self.assertRaises(ValueError,self.call,'','mine')
        self.assertRaises(ValueError,self.call,'papetrov','mine')

    def test_manager(self):
        price=self.call('','catalog')['products'][0]['cost']
        line=dict(id=1,qty=1,cost=price)
        self.assertRaises(ValueError,self.call,'papetrov','create',items=[line,line],client='asidorova')
        self.assertRaises(ValueError,self.call,'papetrov','create',items=[line],client='isivanov')
        result=self.call('papetrov','create',items=[line],client='asidorova')
        self.assertIn(result['id'],[s['id'] for s in self.call('asidorova','mine')])

    def test_import(self):
        self.assertFalse(self.db.execute('pragma foreign_key_check').fetchall())
        self.assertEqual(self.db.execute('pragma integrity_check').fetchone()[0],'ok')
        self.assertEqual(self.db.execute('select total from totals where sale=1').fetchone()[0],498000)
        self.assertEqual(len(self.call('','catalog')['products']),31)

    def test_permissions(self):
        for who in ('','asidorova'):
            for action in ('orders','delete','edit'):
                self.assertRaises(ValueError,self.call,who,action,id=1)
        self.assertRaises(ValueError,self.call,'','create')
        self.assertRaises(ValueError,self.call,'papetrov','edit',id=1)
        self.assertRaises(ValueError,self.call,'','login',login='invalid')

    def test_discount(self):
        for day, expected in [(date(2026,5,1),219000),(date(2027,1,1),164250)]:
            self.assertEqual(main.catalog(self.db,day)[0]['cost'],expected)

    def test_order(self):
        price=self.call('','catalog')['products'][0]['cost']
        line=dict(id=1,qty=2,cost=price)
        before=self.qty()
        self.assertRaises(ValueError,self.call,'asidorova','create',items=[line,dict(line,qty=9999)])
        self.assertEqual(self.qty(),before)
        result=self.call('asidorova','create',items=[line],client='dsmirnov')
        self.assertEqual(result['total'],price*2)
        self.assertEqual(self.qty(),before-2)
        self.assertEqual(self.db.execute('select client from orders where id=?',(result['id'],)).fetchone()[0],'asidorova')
        self.call('papetrov','delete',id=result['id'])
        self.assertEqual(self.qty(),before)

    def test_edit(self):
        before=self.qty()
        self.call('isivanov','edit',id=1,day='2026-04-04',remove=[1])
        self.assertEqual(self.qty(),before+1)
        sale=next(s for s in self.call('papetrov','orders') if s['id']==1)
        self.assertEqual((sale['day'],sale['total']),('2026-04-04',279000))
        self.assertRaises(ValueError,self.call,'isivanov','edit',id=1,day='2026-04-04',remove=[sale['items'][0]['item']])

if __name__=='__main__':
    unittest.main(verbosity=2)
