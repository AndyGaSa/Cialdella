"""Synthetic two-profile restaurant regression. Never accesses real API/data."""
import base64
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory='_site'))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/'
origins = {'access-control-allow-origin':'*'}
users = {p: {'id': p+'0000000000', 'person_key': p, 'collectionId':'users', 'collectionName':'users'} for p in ('andy','fiona')}
wish = []
visits = [{'id':'visit1','name':'Visited','place':'BCN','description':'<p>Test</p>','score':4,'created':'2026-12-30 12:00:00.000Z'}]
requests = []
enc = lambda v: base64.urlsafe_b64encode(json.dumps(v).encode()).decode().rstrip('=')
def page_for(browser, person, width, unavailable=False):
    context = browser.new_context(viewport={'width':width,'height':768})
    page = context.new_page()
    # This suite tests restaurants independently of the New Year's greeting.
    page.clock.set_fixed_time(1798628400000)
    user = users[person]
    token = enc({'alg':'HS256'})+'.'+enc({'exp':2000000000,'id':user['id']})+'.fake'
    def mock(route):
        u=urlparse(route.request.url); method=route.request.method
        if u.netloc=='127.0.0.1:'+str(server.server_port): return route.continue_()
        if u.netloc!='cialdella-api.andygarcia.dev': return route.abort()
        if method=='OPTIONS': return route.fulfill(status=204,headers={**origins,'access-control-allow-methods':'GET,POST,DELETE,OPTIONS','access-control-allow-headers':'*'})
        def fail(status): return route.fulfill(status=status,json={'message':'not found'},headers=origins)
        def result(items): return {'page':1,'perPage':100,'totalItems':len(items),'totalPages':1 if items else 0,'items':items}
        if 'auth-with-password' in u.path or 'auth-refresh' in u.path: data={'token':token,'record':user}
        elif '/restaurant_wishlist/records' in u.path:
            if unavailable: return fail(404)
            if method=='POST':
                payload=route.request.post_data_json
                assert payload['owner']==user['id']
                item={**payload,'id':f'wish{len(wish)+1}','expand':{'owner':{'person_key':person}}}
                wish.append(item); data=item
            elif method=='DELETE':
                item=next(i for i in wish if i['id']==u.path.split('/')[-1]); assert item['owner']==user['id']
                wish.remove(item)
                return route.fulfill(status=204,headers=origins)
            else: data=result(wish)
        elif u.path.endswith('/restaurants/records'):
            requests.append((person,u.query))
            data=result(visits)
            if 'fields=id' in u.query: data['items']=[{'id':i['id']} for i in visits[:1]]
        elif 'files/token' in u.path: data={'token':token}
        else: data=result([])
        return route.fulfill(json=data,headers=origins)
    page.route('**/*',mock)
    page.goto(url)
    page.locator('.gate-form input[type=password]').fill('synthetic-password')
    page.get_by_role('button',name='entrar',exact=True).click()
    selector = '.restaurants-mobile-card' if width<=960 else '.sidebar .restaurants-card'
    expect(page.locator(selector+' .restaurants-card-badge')).to_have_text('📍 1')
    assert any(p==person and 'fields=id' in q for p,q in requests), requests
    page.locator(selector).click()
    expect(page.locator('.restaurant-score-badge')).to_have_text('★ 4.0')
    page.get_by_role('button',name='Wishlist ♡').click()
    return context,page

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
    a,pa=page_for(browser,'andy',1366)
    expect(pa.locator('.wishlist-form')).to_have_count(0)
    pa.get_by_role('button',name='Añadir un sitio').click()
    expect(pa.locator('.wishlist-form')).to_be_visible(timeout=8000)
    pa.get_by_label('Restaurante',exact=True).fill('Ramen')
    pa.get_by_role('button',name='Añadir a wishlist').click()
    expect(pa.locator('.wishlist-card')).to_have_count(1)
    expect(pa.locator('.wishlist-owner')).to_have_text('🤘 Andy')
    b,pb=page_for(browser,'fiona',390)
    expect(pb.locator('.wishlist-card')).to_have_count(1)
    expect(pb.get_by_role('button',name='Quitar')).to_have_count(0)
    pb.get_by_role('button',name='Añadir un sitio').click()
    pb.get_by_label('Restaurante',exact=True).fill('Pizza')
    pb.get_by_role('button',name='Añadir a wishlist').click()
    expect(pb.locator('.wishlist-card')).to_have_count(2)
    expect(pb.locator('.wishlist-owner')).to_have_text(['🤘 Andy','🌸 Fiona'])
    assert pb.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    pb.get_by_role('button',name='Ya hemos ido').click()
    expect(pb.locator('.restaurant-editor input[type=text]').first).to_have_value('Pizza')
    pb.locator('.restaurant-editor .back-btn').click()
    pb.get_by_role('button',name='Wishlist ♡').click()
    expect(pb.locator('.wishlist-card')).to_have_count(2)
    pb.on('dialog',lambda dialog:dialog.accept())
    pb.get_by_role('button',name='Quitar').click()
    expect(pb.locator('.wishlist-card')).to_have_count(1)
    expect(pb.locator('.wishlist-owner')).to_have_text('🤘 Andy')
    c,pc=page_for(browser,'andy',1366,True)
    expect(pc.get_by_text('La wishlist estará disponible cuando se active su almacenamiento.')).to_be_visible()
    expect(pc.locator('.wishlist-form')).to_have_count(0)
    pc.get_by_role('button',name='Visitados').click()
    expect(pc.locator('.restaurant-score-badge')).to_have_text('★ 4.0')
    for ctx in (a,b,c):ctx.close()
    browser.close()
server.shutdown()
