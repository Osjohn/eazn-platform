import os
from playwright.sync_api import sync_playwright
import mimetypes,base64,json,time
def jwt():
 def enc(o):return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
 return enc({'alg':'HS256'})+'.'+enc({'exp':int(time.time())+3600,'sub':'fixture'})+'.YWJj'
user={'id':'fixture','email':'test@example.org','aud':'authenticated'}
def session():return dict(access_token=jwt(),refresh_token='simulated-refresh',expires_in=3600,token_type='bearer',user=user)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 for w,h in [(1360,860),(390,844)]:
  p=b.new_page(viewport={'width':w,'height':h})
  p.route_web_socket('**/*',lambda w:None)
  p.set_default_timeout(3100)
  calls=[];errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)[:110]))
  def route(r):
   u=r.request.url.split('?')[0]
   if u.startswith('https://example.org/'):
    f='frontend/'+(u[20:] or 'index.html')
    return r.fulfill(path=f,content_type=mimetypes.guess_type(f)[0])
   path=u.split('/')[-1];m=r.request.method;calls.append((m,path));data=[];status=200
   if path=='token':
    if r.request.post_data_json.get('password')=='bad-password':data={'message':'invalid credentials'};status=400
    else:data=session()
   if path=='user':
    assert r.request.headers['authorization'].startswith('Bearer ey')
    data=user
   if path in ('logout','recover','signup'):data={}
   r.fulfill(status=status,json=data,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*,authorization','Access-Control-Allow-Methods':'*'})
  p.route('**/*',route)
  origin='https://example.org/'
  def login(check):
   p.fill('#email',user['email']);p.fill('#pass','fake-password')
   if check:p.check('#rememberDevice')
   p.click('#enter');p.wait_for_selector('#desk')
  try:
   p.goto(origin)
   p.click('#forgot');p.fill('#recoveryEmail',user['email']);p.click('#requestLink');p.get_by_text('Check your inbox').wait_for()
   assert ('POST','recover') in calls
   p.click('#backLogin');login(False);p.reload();p.wait_for_selector('#enter')
   assert not p.evaluate("localStorage.getItem('eazn-device-v1')")
   login(True);p.reload();p.wait_for_selector('#desk')
   p.click('header .prefs');p.click('#passwordSettings summary')
   p.fill('#current','bad-password');p.fill('#nextPass','new-pass-test');p.fill('#repeatPass','new-pass-test');p.click('#change button');p.get_by_text('Couldn’t verify',exact=False).wait_for()
   assert ('PUT','user') not in calls
   p.fill('#current','fake-password');p.click('#change button');p.wait_for_selector('#enter');assert ('PUT','user') in calls
   p.reload();p.wait_for_selector('#enter');assert not p.evaluate("localStorage.getItem('eazn-device-v1')")
   p.goto('about:blank');p.goto(origin+'#type=recovery&access_token='+jwt()+'&refresh_token=fixture');p.wait_for_selector('#resetPass')
   assert p.url==origin and p.is_hidden('#desk')
   p.fill('#resetPass','reset-password');p.fill('#repeatReset','test-password');p.click('#reset button');p.get_by_text('don’t match',exact=False).wait_for()
   p.fill('#repeatReset','reset-password');p.click('#reset button');p.wait_for_selector('#enter');assert calls.count(('PUT','user'))==2
   login(True);p.click('header .prefs');p.click('#logout');p.wait_for_timeout(200);p.reload();p.wait_for_selector('#enter')
   p.goto('about:blank');p.goto(origin+'#type=recovery&error_code=otp_expired');p.get_by_text('Request a fresh link').wait_for()
   assert not errors
   print('PASS',w)
  except Exception as e:
   print(str(e)[:210],calls[-12:],errors,p.locator('#status').inner_text()[:140],flush=True);raise
  p.close()
 b.close()
