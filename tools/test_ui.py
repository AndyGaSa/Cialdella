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
    snapshot=lambda selector: page.locator(selector).evaluate('(c) => c.toDataURL()')
    if reduced=='reduce':
        assert page.locator('.year-sparks').count()==0
        start=snapshot('.winter-flurries'); page.wait_for_timeout(350); assert start==snapshot('.winter-flurries')
        page.get_by_role('button',name='Activar animaciones').click(force=True)
    page.wait_for_selector('.year-sparks',state='attached')
    first=snapshot('.winter-flurries'); fire=snapshot('.year-sparks')
    page.wait_for_timeout(550)
    assert first!=snapshot('.winter-flurries'), 'Snow animation did not move'
    assert fire!=snapshot('.year-sparks'), 'Confetti animation did not move'
    expect(page.locator('.year-intro')).to_have_count(0,timeout=6500)
    page.locator('.gate-form input[type=password]').fill('synthetic-password')
    page.get_by_role('button',name='entrar',exact=True).click()
    cards=page.locator('.post-grid article:not(.skeleton-card)')
    expect(cards).to_have_count(5)
    assert page.locator('.post-pagination').inner_text().strip().replace('\n',' ').find('1 de 15')>=0
    assert requests==[(1,5)]
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    # The footer is reachable immediately, not perpetually extended by infinite load.
    links=page.locator('.likes-mobile .likes-mobile-card' if width<=960 else '.sidebar .likes-card, .sidebar .restaurants-card')
    expect(links).to_have_count(3)
    links.last.scroll_into_view_if_needed(); page.wait_for_timeout(500)
    assert requests==[(1,5)], 'Unexpected infinite load'
    for i in range(3):
        links.nth(i).scroll_into_view_if_needed()
        assert links.nth(i).is_visible()
    prev=page.get_by_role('button',name='Página anterior'); nxt=page.get_by_role('button',name='Página siguiente')
    assert not prev.is_enabled()
    for p in range(2,16):
        nxt.click(); expect(page.locator('.post-pagination span')).to_have_text(f'{p} de 15')
        expect(cards).to_have_count(1 if p==15 else 5)
        expect(cards.first.locator('h3')).to_have_text(f'Entrada {(p-1)*5}')
    assert not nxt.is_enabled()
    prev.click(); expect(page.locator('.post-pagination span')).to_have_text('14 de 15'); expect(cards).to_have_count(5)
    assert not errors, errors
    print(f'{width}x{height} {reduced}: paging, geometry, animation, footer passed',flush=True)
    context.close()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None, args=['--no-sandbox'])
    for params in [(390,844), (1366,768), (1280,720,'reduce')]: exercise(browser,*params)
    browser.close()
server.shutdown()
