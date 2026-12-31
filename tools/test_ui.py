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
posts = [{'id': f'fake{i:011d}', 'title': f'Entrada {i}', 'body': '<p>Historia de prueba</p>'*70 + ('<p> A</p>' if i%2 else ''),
          'status': 'published', 'owner': 'fakeUser', 'expand':{'owner':{'person_key':'andy' if i%2 else 'fiona'}}, 'created': '2026-12-30 12:00:00.000Z'}
         for i in range(71)]
user = {'id': 'fakeUser', 'person_key': 'fiona', 'collectionId': 'users', 'collectionName':'users'}
enc = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
token = enc({'alg':'HS256'}) + '.' + enc({'exp': 2000000000, 'id':user['id']}) + '.fake'

def exercise(browser, width, height, reduced='no-preference'):
    context = browser.new_context(viewport={'width': width,'height':height}, reduced_motion=reduced, timezone_id='America/Los_Angeles')
    page = context.new_page()
    before_midnight=width==1366
    page.clock.set_fixed_time(datetime(2026,12,31,22,59,59,tzinfo=timezone.utc) if before_midnight else datetime(2026,12,31,23,0,1,tzinfo=timezone.utc))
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
        elif u.path.endswith('/posts/records/vv9ynwdp9rl22at'): data=dict(posts[0],media=[],media_files=[])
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
    if before_midnight:
        expect(page.locator('.page')).to_be_visible()
        page.wait_for_timeout(1200)
        expect(page.locator('.year-intro')).to_have_count(0)
        expect(page.locator('.year-sparks')).to_have_count(0)
        assert not page.locator('html').get_attribute('data-newyear-revealed')
        expect(page.locator('.yr-annual')).to_have_count(0)
        assert 'Feliz Año Nuevo' not in page.locator('body').inner_text()
        assert 'Feliz Año Nuevo' not in page.locator('.brand-text').evaluate('(e)=>getComputedStyle(e,"::after").content')
        assert 'Sorpresa a medianoche' in page.locator('.brand-text').evaluate('(e)=>getComputedStyle(e,"::after").content')
        snow=snapshot('.winter-flurries'); page.wait_for_timeout(300)
        assert snow!=snapshot('.winter-flurries'), 'Winter snow must stay active before midnight'
        page.clock.set_fixed_time(datetime(2026,12,31,23,0,0,tzinfo=timezone.utc))
    page.wait_for_selector('.year-sparks',state='attached')
    page.wait_for_timeout(180)
    first=snapshot('.winter-flurries'); fire=snapshot('.year-sparks')
    page.wait_for_timeout(550)
    assert first!=snapshot('.winter-flurries'), 'Snow animation did not move'
    assert fire!=snapshot('.year-sparks'), 'Confetti animation did not move'
    expect(page.locator('.year-bloom')).to_be_visible(timeout=6000)
    expect(page.locator('.year-sparks')).to_have_count(0)
    expect(page.locator('.year-bloom')).to_contain_text('me quedo contigo.')
    expect(page.locator('dialog.yr')).not_to_be_visible()
    expect(page.locator('.year-intro')).to_have_count(0,timeout=9500)
    expect(page.locator('dialog.yr')).to_be_visible()
    page.get_by_role('button', name='Cerrar resumen').click()
    expect(page.locator('.yr-annual')).to_be_visible()
    expect(page.locator('.yr-annual')).to_contain_text('Volver a ver nuestro año')
    cards=page.locator('.post-grid article:not(.skeleton-card,.yr-annual)')
    expect(cards).to_have_count(size)
    expect(page.locator('.post-pagination span')).to_have_text(f'1 de {total}')
    assert requests==[(1,size)]
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    links=page.locator('.likes-mobile .likes-mobile-card' if width<=960 else '.sidebar .likes-card, .sidebar .restaurants-card')
    expect(links).to_have_count(3)
    brand=page.get_by_role('link', name='Cialdella, volver al inicio')
    expect(brand).to_be_visible()
    if is_desktop:
        # All three links must fit before scrolling, including at 1280x720.
        assert links.evaluate_all('(cards) => cards.every(c => {const r=c.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})')
        shell=page.evaluate('''() => {let a=document.querySelector('.sidebar'),b=document.querySelector('.content'),photo=document.querySelector('.brand-photo');
            return {a:a.getBoundingClientRect().toJSON(),b:b.getBoundingClientRect().toJSON(),height:innerHeight,
            photo:photo.getBoundingClientRect().height,overflow:b.scrollHeight>b.clientHeight,sideOverflow:a.scrollHeight>a.clientHeight+1}}''')
        assert abs(shell['a']['top']-shell['b']['top'])<1 and abs(shell['a']['bottom']-shell['b']['bottom'])<1, shell
        assert shell['a']['bottom']<=height and shell['a']['top']>=0, shell
        assert not shell['sideOverflow'], shell
        # A large desktop may fit all cards without scrolling; short ones must scroll.
        if height <= 768: assert shell['overflow'], shell
        assert page.evaluate('document.documentElement.scrollHeight <= innerHeight+1')
        assert shell['photo']>80 if height<=768 else shell['photo']>250, shell
        print(f'{width}x{height} aligned shell, photo {shell["photo"]:.0f}px, bottom {shell["a"]["bottom"]:.0f}px',flush=True)
        bounds=links.evaluate_all('(cards) => cards.map(c=>({top:c.getBoundingClientRect().top,bottom:c.getBoundingClientRect().bottom}))')
        print(f'{width}x{height} sidebar initial card bounds: {bounds}',flush=True)
        page.mouse.move(width-10,height/2)
        style=lambda: brand.evaluate('(e) => {const s=getComputedStyle(e);return [s.transform,s.boxShadow,s.backgroundColor,s.filter,s.opacity]}')
        before=style(); brand.hover(); page.wait_for_timeout(300)
        assert before==style(), 'Brand card changes appearance on hover'
        assert brand.evaluate('(e) => getComputedStyle(e).cursor')=='pointer'
    links.last.scroll_into_view_if_needed(); page.wait_for_timeout(500)
    assert requests==[(1,size)], 'Unexpected infinite load'
    for i in range(3):
        links.nth(i).scroll_into_view_if_needed()
        assert links.nth(i).is_visible()
    prev=page.get_by_role('button',name='Página anterior'); nxt=page.get_by_role('button',name='Página siguiente')
    assert not prev.is_enabled()
    # Open a long post after scrolling the list; detail must scroll internally
    # on desktop, with the left panel present. Mobile omits the sidebar.
    cards.last.scroll_into_view_if_needed()
    if is_desktop and page.locator('.content').evaluate('(e)=>e.scrollHeight>e.clientHeight'):
        page.locator('.content').evaluate('(e)=>e.scrollTop=e.scrollHeight')
        assert page.locator('.content').evaluate('(e)=>e.scrollTop')>0
    cards.last.click()
    expect(page.locator('.post-detail')).to_be_visible()
    if is_desktop:
        expect(page.locator('.sidebar')).to_be_visible()
        expect(page.locator('.sidebar .likes-card,.sidebar .restaurants-card')).to_have_count(3)
        assert page.locator('.content').evaluate('(e)=>e.scrollTop')<4
        assert page.locator('.content').evaluate('(e)=>e.scrollHeight>e.clientHeight')
        page.locator('.content').evaluate('(e)=>e.scrollTop=e.scrollHeight')
        assert page.locator('.content').evaluate('(e)=>e.scrollTop')>0
        assert page.evaluate("Math.abs(document.querySelector('.sidebar').getBoundingClientRect().bottom-document.querySelector('.content').getBoundingClientRect().bottom)<1")
    else:
        expect(page.locator('.sidebar')).to_have_count(0)
    page.get_by_role('button',name='← volver').click()
    expect(cards).to_have_count(size)
    expect(brand).to_be_visible()
    # Click the bouquet and card whitespace independently from page two.
    nxt.click(); expect(page.locator('.post-pagination span')).to_have_text(f'2 de {total}')
    brand.locator('img.brand-photo').click()
    expect(page.locator('.post-pagination span')).to_have_text(f'1 de {total}')
    nxt.click(); expect(page.locator('.post-pagination span')).to_have_text(f'2 de {total}')
    brand.click(position={'x':6,'y':brand.bounding_box()['height']/2})
    expect(page.locator('.post-pagination span')).to_have_text(f'1 de {total}')
    nxt.click(); expect(page.locator('.post-pagination span')).to_have_text(f'2 de {total}')
    brand.focus(); brand.press('Enter')
    expect(page.locator('.post-pagination span')).to_have_text(f'1 de {total}')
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
        expect(page.locator('.year-intro')).to_have_count(0,timeout=9500)
        # No animation switch, and stale stored pause does not freeze desktop.
        page.evaluate("localStorage.setItem('cialdella:festive-motion','off')")
        page.reload(); page.wait_for_selector('.year-sparks',state='attached')
        expect(page.locator('.festive-motion-toggle')).to_have_count(0)
        first=snapshot('.winter-flurries'); page.wait_for_timeout(350); assert first!=snapshot('.winter-flurries')
    if width==390:
        brand.click()
        page.locator('.yr-annual').click()
        page.locator('.yr-primary').click()
        expect(page.locator('.yr-page h2')).to_have_text(str(len(posts)))
        page.get_by_role('button',name='Pausar historias').click()
        page.locator('.yr-primary').click()
        expect(page.locator('.yr[data-kind="first"]')).to_be_visible()
        page.get_by_role('button',name='leer tu primer post ↗').click()
        expect(page.locator('.yr-reader article h2')).to_have_text('Entrada 0')
        page.get_by_role('button',name='volver al Wrapped').click()
        expect(page.locator('.yr[data-kind="first"]')).to_be_visible()
        expect(page.get_by_role('button',name='Reanudar historias')).to_be_visible()
        page.locator('.yr-primary').click()
        expect(page.locator('.yr-bars div')).to_have_count(12)
        page.locator('.yr-primary').click()
        expect(page.locator('.yr-authors .yr-pair').last).to_contain_text('Fio 36')
        expect(page.locator('.yr-authors .yr-pair').last).to_contain_text('Andy 35')
        for _ in range(12):
            if page.locator('.yr-wish-btn').count(): break
            page.locator('.yr-primary').click()
        step=page.locator('.yr footer span').inner_text()
        page.locator('.yr-wish-btn').click()
        expect(page.locator('.wish-plus')).to_be_visible()
        expect(page.locator('.wishlist-form')).to_have_count(0)
        page.locator('.wish-return').click()
        expect(page.locator('.yr-wish-btn')).to_be_visible()
        expect(page.locator('.yr footer span')).to_have_text(step)
        page.locator('.yr-wish-btn').click()
        page.go_back()
        expect(page.locator('.yr-wish-btn')).to_be_visible()
        expect(page.locator('.yr footer span')).to_have_text(step)
        page.clock.set_fixed_time(datetime(2027,1,2,22,59,59,tzinfo=timezone.utc))
        expect(page.locator('.yr')).to_be_visible()
        page.clock.set_fixed_time(datetime(2027,1,2,23,0,0,tzinfo=timezone.utc))
        expect(page.locator('.yr')).to_be_visible()
        page.get_by_role('button', name='Cerrar resumen').click()
        expect(page.locator('.yr-annual')).to_be_visible()
    assert not errors, errors
    print(f'{width}x{height} {reduced}: paging, geometry, animation, footer passed',flush=True)
    context.close()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None, args=['--no-sandbox'])
    for params in [(390,844), (1366,768), (1280,720,'reduce'), (1920,1080)]: exercise(browser,*params)
    browser.close()
server.shutdown()
