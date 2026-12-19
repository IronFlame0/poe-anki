"""Resolve OPUS Global Voices story credits via the public WordPress API."""
import time
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlencode

root = Path(sys.argv[1])
verified = json.loads((root/'verified.json').read_text())
links = {url for group in verified.values() for pool in group.values() for row in pool[:3]
         if row[3].startswith('Global Voices ') for url in row[3].split()[2:]}
cache = root/'authors.json'
authors = json.loads(cache.read_text()) if cache.exists() else {}


def fetch(job):
    host, key, batch = job
    query = urlencode({key:','.join(batch),'per_page':100,'_embed':'author','_fields':'link,_links,_embedded'})
    url = 'https://'+host+'/wp-json/wp/v2/posts?'+query
    response = subprocess.run(['curl','-fsSL','--max-time','40','--retry','1',url],capture_output=True)
    if response.returncode:
        raise RuntimeError(response.stderr.decode())
    rows = json.loads(response.stdout)
    return {r['link']:r['_embedded']['author'][0]['name'] for r in rows
            if r.get('_embedded',{}).get('author',[{}])[0].get('name')}


jobs = []
for host,key,n in [('globalvoices.org','slug',42),('ru.globalvoices.org','include',80)]:
    ids = sorted({u.split('/')[-2] for u in links-authors.keys() if urlsplit(u).hostname==host
                  and (key=='slug' or u.split('/')[-2].isdigit())})
    jobs.extend((host,key,ids[i:i+n]) for i in range(0,len(ids),n))
for job in jobs:
    authors.update(fetch(job))
    cache.write_text(json.dumps(authors, ensure_ascii=False))
    time.sleep(2)
print(len(authors),len(links))
