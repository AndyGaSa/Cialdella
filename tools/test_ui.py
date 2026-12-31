"""Synthetic browser regressions. Run after bun run build; never accesses real accounts."""
import base64
import json
import math
import os
import threading
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory='_site'))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_port}/'
posts = [{'id': f'fake{i:011d}', 'title': f'Entrada {i}', 'body': '<p>Historia de prueba</p>',
          'status': 'published', 'owner': 'fakeUser', 'created': '2026-12-30 12:00:00.000Z'}
         for i in range(71)]
user = {'id': 'fakeUser', 'person_key': 'fiona', 'collectionId': 'users', 'collectionName':'users'}
enc = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
token = enc({'alg':'HS256'}) + '.' + enc({'exp': 2000000000, 'id':user['id']}) + '.fake'

def exercise(browser, width, height, reduced='no-preference'):
    context = browser.new_context(viewport={'width': width,'height':height}, reduced_motion=reduced)
    page = context.new_page()
    page.clock.set_fixed_time(datetime(2026,12,31,12,tzinfo=timezone.utc))
    errors=[]; requests=[]
    page.on('pageerror', lambda error: errors.append(str(error)))
    def mock(route):
        u=urlparse(route.request.url)
        if u.netloc=='127.0.0.1:'+str(server.server_port): return route.continue_()
        if u.netloc!='cialdella-api.andygarcia.dev': return route.abort()
        if route.request.method=='OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'})
        if 'auth-with-password' in u.path or 'auth-refresh' in u.path:
            data={'token':token, 'record':user}
        elif u.path.endswith('/posts/records'):
            q=parse_qs(u.query); p=int(q.get('page',['1'])[0]); n=int(q['perPage'][0]); requests.append((p,n))
            data={'page':p,'perPage':n,'totalItems':len(posts),'totalPages':math.ceil(len(posts)/n),'items':posts[(p-1)*n:p*n]}
        elif '/posts/records/' in u.path:
            data=next(post for post in posts if post['id']==u.path.split('/')[-1])
        elif 'files/token' in u.path: data={'token':token}
        else: data={'page':1,'perPage':100,'totalItems':0,'totalPages':0,'items':[]}
        route.fulfill(json=data,headers={'access-control-allow-origin':'*'})
    page.route('**/*',mock)
    page.goto(url)
    page.wait_for_selector('.winter-flurries',state='attached')
    is_desktop=width>960
    size=15 if is_desktop else 5
    total=math.ceil(len(posts)/size)
    def snapshot(selector):
        if is_desktop:
            return page.locator(selector+' i').first.evaluate('(e) => getComputedStyle(e).transform+getComputedStyle(e).opacity')
        return page.locator(selector).evaluate('(c) => c.toDataURL()')
    # Greeting must wait for actual dashboard, even if login takes longer.
    page.wait_for_timeout(500 if not is_desktop else 4800)
    expect(page.locator('.year-intro')).to_have_count(0)
    expect(page.locator('.year-sparks')).to_have_count(0)
    page.locator('.gate-form input[type=password]').fill('synthetic-password')
    page.get_by_role('button',name='entrar',exact=True).click()
    page.wait_for_selector('.year-sparks',state='attached')
    page.wait_for_timeout(180)
    first=snapshot('.winter-flurries'); fire=snapshot('.year-sparks')
    page.wait_for_timeout(550)
    assert first!=snapshot('.winter-flurries'), 'Snow animation did not move'
    assert fire!=snapshot('.year-sparks'), 'Confetti animation did not move'
    expect(page.locator('.year-intro')).to_have_count(0,timeout=6500)
    cards=page.locator('.post-grid article:not(.skeleton-card)')
    expect(cards).to_have_count(size)
    expect(page.locator('.post-pagination span')).to_have_text(f'1 de {total}')
    assert requests==[(1,size)]
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    links=page.locator('.likes-mobile .likes-mobile-card' if width<=960 else '.sidebar .likes-card, .sidebar .restaurants-card')
    expect(links).to_have_count(3)
    links.last.scroll_into_view_if_needed(); page.wait_for_timeout(500)
    assert requests==[(1,size)], 'Unexpected infinite load'
    for i in range(3):
        links.nth(i).scroll_into_view_if_needed()
        assert links.nth(i).is_visible()
    prev=page.get_by_role('button',name='Página anterior'); nxt=page.get_by_role('button',name='Página siguiente')
    assert not prev.is_enabled()
    for p in range(2,total+1):
        nxt.click(); expect(page.locator('.post-pagination span')).to_have_text(f'{p} de {total}')
        expect(cards).to_have_count(len(posts)-(p-1)*size if p==total else size)
        expect(cards.first.locator('h3')).to_have_text(f'Entrada {(p-1)*size}')
    assert not nxt.is_enabled()
    prev.click(); expect(page.locator('.post-pagination span')).to_have_text(f'{total-1} de {total}'); expect(cards).to_have_count(size)
    if is_desktop:
        page.set_viewport_size({'width':390,'height':844})
        mobile_page=((total-2)*size)//5+1
        expect(page.locator('.post-pagination span')).to_have_text(f'{mobile_page} de 15')
        expect(cards).to_have_count(5)
        expect(cards.first.locator('h3')).to_have_text(f'Entrada {(mobile_page-1)*5}')
        page.set_viewport_size({'width':width,'height':height})
        expect(page.locator('.post-pagination span')).to_have_text(f'{total-1} de {total}')
        expect(cards).to_have_count(size)
        page.reload(); page.wait_for_selector('.year-sparks',state='attached')
        expect(cards).to_have_count(size)
        first=snapshot('.winter-flurries');page.wait_for_timeout(300);assert first!=snapshot('.winter-flurries')
        expect(page.locator('.year-intro')).to_have_count(0,timeout=6500)
        page.get_by_role('button',name='Pausar animaciones').click()
        page.reload(); expect(cards).to_have_count(size)
        page.wait_for_selector('.winter-flurries',state='attached')
        expect(page.locator('.year-sparks')).to_have_count(0)
        first=snapshot('.winter-flurries'); page.wait_for_timeout(350); assert first==snapshot('.winter-flurries')
        page.get_by_role('button',name='Activar animaciones').click(force=True)
        page.wait_for_selector('.year-sparks',state='attached')
        first=snapshot('.winter-flurries'); page.wait_for_timeout(350); assert first!=snapshot('.winter-flurries')
    assert not errors, errors
    print(f'{width}x{height} {reduced}: paging, geometry, animation, footer passed',flush=True)
    context.close()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None, args=['--no-sandbox'])
    for params in [(390,844), (1366,768), (1280,720,'reduce')]: exercise(browser,*params)
    browser.close()
server.shutdown()
