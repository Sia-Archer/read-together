"""Isolated text extraction. No network, no paths supplied by the reader."""
import base64,io,json,posixpath,re,sys,zipfile
from urllib.parse import unquote
from xml.etree import ElementTree as XML
from html.parser import HTMLParser
try:
 import resource
 resource.setrlimit(resource.RLIMIT_CPU,(20,20))
 if sys.platform.startswith('linux'):
  resource.setrlimit(resource.RLIMIT_AS,(768<<20,768<<20))
except (ImportError,ValueError,OSError):
 pass
class Content(HTMLParser):
 blocks=('h1','h2','h3','p','li','div','tr','section')
 def __init__(self):
  super().__init__()
  self.skip=0;self.text=[]
 def handle_data(self,data):
  if not self.skip:self.text.append(data)
 def handle_starttag(self,t,a):
  if t in ('head','style','script','svg'):self.skip+=1
  # Keep whitespace inside a paragraph, not the indentation of its HTML tag.
  if not self.skip and (t=='br' or t in self.blocks):self.text.append('\n')
 def handle_endtag(self,t):
  if t in ('head','style','script','svg'):self.skip=max(0,self.skip-1)
  if not self.skip and t in self.blocks:self.text.append('\n')
def extract(stream,kind):
 out={'chapters':[]}
 total=0
 def add(text,title=''):
  nonlocal total
  text='\n'.join(s.rstrip() for s in text.splitlines() if s.strip())
  total+=len(text)
  if total>52428800:raise ValueError()
  if text:out['chapters'].append([title or text.split('\n',1)[0][:70],text])
 if kind=='pdf':
  from pypdf import PdfReader
  for i,page in enumerate(PdfReader(stream).pages):
   add(page.extract_text(),'第 %s 页'%(i+1))
  return out
 z=zipfile.ZipFile(stream)
 if len(z.infolist())>10000 or sum(x.file_size for x in z.infolist())>140*1024**2:raise ValueError()
 budget=140*1024**2
 def take(name):
  nonlocal budget
  item=z.getinfo(name)
  budget-=item.file_size
  if item.file_size>20*1024**2 or budget<0:raise ValueError()
  return z.read(item)
 def xml(name,root=None):
  data=take(name).decode('utf-8-sig')
  if re.search(r'<!ENTITY|\x00',data,re.I):raise ValueError()
  # EPUB only: allow one bare root declaration, never a DTD subset or external ID.
  if '<!DOCTYPE' in data:
   if not root or data.count('<!DOCTYPE')!=1:raise ValueError()
   if not re.search(r'<!DOCTYPE\s+(?:[\w.-]+:)?'+root+r'\s*>',data):raise ValueError()
  return XML.fromstring(data)
 if kind=='docx':
  doc=xml('word/document.xml')
  add('\n'.join(''.join(t.text or '' for t in p.findall('.//{*}t')) for p in doc.findall('.//{*}p')),'正文')
  return out
 opf=xml('META-INF/container.xml','container').find('.//{*}rootfile').get('full-path')
 package=xml(opf,'package')
 def path(it):return posixpath.normpath(posixpath.join(posixpath.dirname(opf),unquote(it.get('href').split('#')[0])))
 for prop,tag in [('title','title'),('author','creator')]:
  out[prop]=package.findtext('.//{*}metadata/{*}'+tag,'') or ''
 items={t.get('id'):t for t in package.findall('.//{*}manifest/{*}item')}
 cover=package.find('.//{*}meta[@name="cover"]')
 for key,it in items.items():
  if 'cover-image' in it.get('properties','').split() or (cover is not None and key==cover.get('content')):
   mime=it.get('media-type')
   if mime in ('image/png','image/jpeg','image/webp'):
    img=take(path(it))
    if len(img)<2900000:out['cover']='data:'+mime+';base64,'+base64.b64encode(img).decode()
   break
 for ref in package.findall('.//{*}spine/{*}itemref'):
  it=items[ref.get('idref')]
  if it.get('media-type') not in ('application/xhtml+xml','text/html'):continue
  parser=Content();parser.feed(take(path(it)).decode('utf-8-sig'));parser.close()
  add(''.join(parser.text))
 return out
try:
 result=extract(io.BytesIO(sys.stdin.buffer.read()),sys.argv[1])
 sys.stdout.buffer.write(json.dumps(result,ensure_ascii=False).encode('utf-8'))
except ImportError:sys.exit(3)
except Exception:sys.exit(2)
