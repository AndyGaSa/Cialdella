import argparse
import asyncio
import base64
import functools
import json
import threading
import time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.async_api import async_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

def start(directory):
    server = ThreadingHTTPServer(('127.0.0.1',0), functools.partial(Quiet, directory=str(directory)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return 'http://127.0.0.1:'+str(server.server_port)

def encode(data): return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip('=')
record={'id':'userandy0000001','person_key':'andy','collectionName':'users','collectionId':'users','verified':True}
token=encode({'alg':'HS256','typ':'JWT'})+'.'+encode({'exp':int(time.time()+3600),'id':record['id'],'type':'auth'})+'.fake'
posts=[{'id':f'post{i:011d}','collectionName':'posts','collectionId':'posts','title':f'Test post {i}','body':'<p>Text</p><p>A</p>','status':'published','created':'2026-12-29 12:00:00.000Z','updated':'2026-12-29 12:00:00.000Z','owner':record['id'],'media':[],'media_files':[]} for i in range(71)]

async def sample(browser, url, latency):
    ctx=await browser.new_context(viewport={'width':390,'height':844}, reduced_motion='reduce')
    await ctx.add_init_script('localStorage.setItem("pocketbase_auth", '+json.dumps(json.dumps({'token':token,'record':record}))+')')
    calls=[]
    async def api(route):
        request=route.request
        path=request.url.split('/api/',1)[-1].split('?')[0]
        if request.method=='OPTIONS':
            await route.fulfill(status=204, headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*'})
            return
        calls.append(path)
        await asyncio.sleep(latency)
        if path.endswith('auth-refresh'):
            data={'token':token,'record':record}
        elif path=='files/token': data={'token':'file-token'}
        else:
            rows=posts if path=='collections/posts/records' else []
            data={'page':1,'perPage':500,'totalItems':len(rows),'totalPages':1,'items':rows}
        await route.fulfill(status=200,headers={'access-control-allow-origin':'*','content-type':'application/json'},body=json.dumps(data))
    await ctx.route('https://cialdella-api.andygarcia.dev/**',api)
    await ctx.route('https://fonts.googleapis.com/**',lambda r:r.abort())
    await ctx.route('https://fonts.gstatic.com/**',lambda r:r.abort())
    page=await ctx.new_page()
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    t=time.perf_counter()
    await page.goto(url,wait_until='domcontentloaded')
    await page.locator('.post-card h3').filter(has_text='Test post 0').first.wait_for(timeout=15000)
    ms=round((time.perf_counter()-t)*1000)
    await asyncio.sleep(.2)
    assert len(await page.locator('.post-card h3').all())==71
    assert not errors, errors
    await ctx.close()
    return ms, calls

async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--chromium")
    parser.add_argument("--latency", type=float, default=0.30)
    parser.add_argument("--pairs", type=int, default=5)
    args = parser.parse_args()
    urls = [start(root) for root in (args.before, args.after)]
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=args.chromium, args=["--no-sandbox"])
        for _ in range(args.pairs):
            for i,url in enumerate(urls):
                ms,calls=await sample(browser,url,args.latency)
                print(i,ms,len(calls),','.join(calls),flush=True)
        await browser.close()

asyncio.run(main())
