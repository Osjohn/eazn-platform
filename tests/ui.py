from playwright.sync_api import sync_playwright
from pathlib import Path
import mimetypes
import os
def shot(name):
 if os.getenv("CAPTURE")=="1" and name in ("login1360","hello1360"):
  page.evaluate("document.fonts.ready")
  target="signin" if name.startswith("login") else "conversation"
  page.screenshot(path="docs/screenshots/"+target+".png")
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
 for w,h in [(1360,860),(390,844)]:
  page=b.new_page(timezone_id='Africa/Lagos',viewport=dict(width=w,height=h),permissions=['clipboard-write','clipboard-read'])
  page.route_web_socket('**/*',lambda w:None)
  page.set_default_timeout(2600)
  errors=[];rows=[];facts=[];profile=[dict(display_name='Alex')]
  page.on('pageerror',lambda e:errors.append(str(e)[:130]))
  def handle(r):
   url=r.request.url.split('?')[0]
   if url.startswith('https://example.org/'):
    path='frontend/'+(url[20:] or 'index.html')
    return r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0])
   data=[]
   if 'token' in url:data=dict(access_token='simulated',refresh_token='fake',token_type='bearer',expires_in=3600,user=dict(id='fixture',email='test@example.org'))
   if 'profiles' in url:
    if r.request.method=='POST':profile[:]=[r.request.post_data_json]
    data=profile
   if 'memories' in url:
    if r.request.method=='POST':facts.append(r.request.post_data_json)
    if r.request.method=='DELETE':facts.clear()
    data=facts
   if 'eazn_turns' in url:
    if r.request.method=='POST':rows.insert(0,dict(**r.request.post_data_json,attempts=1,reply='## A plan for today\n\nStart with **one important task** before opening your inbox.\n\n- Review your calendar.\n- Block 45 minutes for deep work.\n\n<img src=x onerror=alert(1)>[unsafe](javascript:alert(1))'))
    data=rows
   r.fulfill(json=data,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*,authorization','Access-Control-Allow-Methods':'*'})
  page.route('**/*',handle)
  page.goto('https://example.org/')
  tag=str(w)
  for fragment,expected in [("#type=signup&access_token=synthetic","Email confirmed"),("#error_code=otp_expired","invalid or expired")]:
   page.goto("about:blank")
   page.goto("https://example.org/"+fragment)
   assert expected in page.inner_text("#status") and page.url=="https://example.org/"
  page.reload()
  shot('login' +tag);print('errors',errors,flush=True)
  page.click('#mode');assert page.is_visible('#signup');page.click('#mode')
  page.fill('#email','test@example.org');page.fill('#pass','synthetic-only')
  page.click('#reveal');page.click('#reveal');page.click('#enter')
  page.get_by_text('Hello, Alex.').wait_for()
  shot('hello'+tag)
  page.click('.ideas button:first-child');assert page.input_value('#message')
  page.fill('#message','How should I prioritize my work today?')
  page.click('#queue');page.wait_for_selector('.markdown strong')
  assert not page.locator('.markdown img,.markdown a[href]').count()
  page.click('header .theme');shot('chat'+tag)
  from draft_steps import check_drafts; check_drafts(page)
  page.click('[aria-label="Copy response"]');page.wait_for_selector('.lucide-check')
  page.click('[aria-label="Regenerate response"]');page.wait_for_selector('#feed article:nth-child(4)')
  page.click('.memory')
  from playwright.sync_api import expect
  expect(page.locator('#alias')).to_have_value('Alex');page.fill('#alias','Riley');page.click('#profile button');expect(page.locator('#status')).to_have_text('Name saved.')
  page.click('#connections summary')
  expect(page.locator('#googleState')).to_have_text('Unavailable')
  page_time=page.evaluate("Date.now()+3500000")
  fail_search=True
  empty_calendar=False
  calendar_saved=False
  persistent=False
  linked=False
  def mock_status(route):
   payload=route.request.post_data_json
   action=payload['action']
   if action in ('review','confirm'):assert payload["ticket"]=="one-time"
   if action in ('read','reuse','saved'):
    if action=='read':assert payload['ticket']=='one-time'
    elif action=='reuse':assert payload['pass']=='opaque-placeholder' and payload['service']=='gmail'
    service=payload['service']
    if payload.get('options',{}).get('sender')=='LinkedIn':
     assert payload['options']['count']==10 and payload['options']['filter']=='recent'
    items=[dict(title='<img src=x>Example',text='Private preview',date='1800000000000',**{'from':'Test'})] if service=='gmail' else [dict(title='Demo',start={'date':'2027-01-01'},end={'date':'2027-01-02'})]
    if payload.get('options',{}).get('sender')=='Netflix':
     assert payload['options']['filter']=='unread'
     if fail_search:
      route.fulfill(status=502,json={'error':'preview_unavailable'},headers={'Access-Control-Allow-Origin':'*'})
      return
     items=[]
    if service=='calendar':
     window=payload['options']
     assert window['to']>window['from']
     if empty_calendar:items=[]
     elif window['period'] in ['tomorrow','week']:
      import datetime
      def stamp(hour):return datetime.datetime.fromtimestamp(window['from']/1000+hour*3600,datetime.timezone.utc).isoformat()
      items.extend([dict(title='Standalone',start=dict(dateTime=stamp(14)),end=dict(dateTime=stamp(15))),dict(title='Planning',start=dict(dateTime=stamp(9)),end=dict(dateTime=stamp(11))),dict(title='Review',start=dict(dateTime=stamp(10)),end=dict(dateTime=stamp(12)))])
    data=dict(service=service,items=items)
    if service=='calendar':data['calendarSaved']=payload.get('keep') or calendar_saved
    if service=='gmail' and action=='read':
     assert payload['reuse']
     if payload.get('keep'):data['saved']=True
     else:data.update({'pass':'opaque-placeholder','until':page_time})
    route.fulfill(json=data,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*,authorization'})
    return
   data={'forget':dict(connected=True,email='fixture@example.org',saved=False),'status':dict(ready=True,connected=False),'start':dict(ticket='one-time',url='https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=https://project.example.invalid/functions/v1/google-oauth-callback'),'review':dict(review='fixture@example.org'),'confirm':dict(connected=True,email='fixture@example.org'),'disconnect':dict(ready=True,connected=False)}[action]
   if action=='status' and linked:data=dict(connected=True,email='fixture@example.org',saved=persistent,calendarSaved=calendar_saved)
   route.fulfill(json=data,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*,authorization'})
  page.route('**/functions/v1/google-connection',mock_status)
  page.click('#googleAction')
  expect(page.locator('#googleAction')).to_have_text('Connect Google')
  page.click('#googleAction')
  expect(page.locator('#googleLink')).to_be_visible()
  page.click('#googleAction')
  expect(page.locator('#googleInfo')).to_contain_text('fixture@example.org')
  expect(page.locator('#googleLink')).to_be_hidden()
  page.click('#googleAction')
  expect(page.locator('#googleState')).to_have_text('Connected')
  linked=True
  for service,expected in [('gmail','Private preview'),('calendar','All day')]:
   page.click('[data-preview="'+service+'"]')
   expect(page.locator('#googleLink')).to_be_visible()
   page.click('#googleAction')
   expect(page.locator('#readResults')).to_contain_text(expected)
   box=page.locator('#settings').bounding_box()
   if service=='gmail':mail_size=(box['width'],box['height'])
   else:
    assert (box['width'],box['height'])==mail_size
    expect(page.locator('#settings h2')).to_have_text('Upcoming events')
    assert box['width']>=w*.9 and box['height']>=h*.89
    assert page.locator('#connections').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
   assert not page.locator('#readResults img').count()
   assert 'Private preview' not in page.inner_text('#feed')
   page.click('#endPreview')
   expect(page.locator('#readResults')).to_be_empty()
   expect(page.locator('#googleAction')).to_have_text('Disconnect')
  page.once('dialog',lambda d:d.accept())
  page.click('#keepCalendar')
  expect(page.locator('#googleLink')).to_be_visible()
  page.click('#googleAction')
  expect(page.locator('#readResults')).to_contain_text('All day')
  expect(page.locator('#readNotice')).to_contain_text('fixture@example.org')
  calendar_saved=True
  page.click('#settings .close')
  for prompt in ['Show my upcoming events', "What's on my calendar?", 'Summarize my schedule tomorrow', 'Check for conflicts this week','Do I have any conflicting meetings tomorrow?', 'Any conflicts today?', 'When am I free tomorrow?', 'do i have any meeting after 12 noon tomorrow', 'Any meetings after 5 PM tomorrow?', 'What is my first meeting tomorrow?', 'What is my last meeting tomorrow?', 'How many meetings tomorrow?','Summarize my schedule tomorrow']:
   original=len(rows)
   empty_calendar=prompt.startswith("What’") or prompt.startswith("What's")
   page.fill('#message',prompt)
   page.click('#queue')
   conflict='conflict' in prompt
   if prompt.startswith(('do i have','Any meetings')):
    positive=prompt.startswith('do i have')
    expect(page.locator('.mailDigest')).to_contain_text('Yes, you have 1 meeting starting after noon tomorrow.' if positive else 'No, you have no meetings starting after 5 PM tomorrow.')
    expect(page.locator('#readResults .messageStack li')).to_have_count(1 if positive else 0)
    expect(page.locator('#readResults')).not_to_contain_text('Planning')
    if positive:expect(page.locator('.messageStack')).to_contain_text('Standalone')
   elif prompt.startswith('What is my'):
    first='first' in prompt
    expect(page.locator('#readResults .messageStack li')).to_have_count(1)
    expect(page.locator('#readResults .messageStack')).to_contain_text('Planning' if first else 'Standalone')
    expect(page.locator('.mailDigest')).to_contain_text('Your first meeting tomorrow starts at 9:00 AM.' if first else 'Your last meeting tomorrow starts at 2:00 PM.')
    expect(page.locator('.mailDigest')).not_to_contain_text('all-day')
   elif prompt.startswith('How many'):
    expect(page.locator('.mailDigest')).to_contain_text('3 meetings tomorrow')
    expect(page.locator('#readResults .messageStack li')).to_have_count(0)
   elif prompt.startswith('When'):
    expect(page.locator('#readResults')).to_contain_text('2 free windows')
    expect(page.locator('#readResults')).to_contain_text('12:00 PM – 2:00 PM')
    expect(page.locator('#readResults')).to_contain_text('3:00 PM – 5:00 PM')
    expect(page.locator('#readResults')).not_to_contain_text('Standalone')
   elif conflict:
    expect(page.locator('#readResults')).to_contain_text('No conflicting meetings' if prompt.startswith('Any') else 'Conflicting meetings')
    expect(page.locator('#readResults .messageStack li')).to_have_count(0 if prompt.startswith('Any') else 2)
    expect(page.locator('#readResults')).not_to_contain_text('Standalone')
   else:
    expect(page.locator('#readResults')).to_contain_text('No upcoming events' if empty_calendar else 'All day')
    if prompt.startswith('Summarize'):expect(page.locator('#readResults')).to_contain_text('Standalone')
   if prompt.startswith(('Summarize','Check','Do I')):
    expect(page.locator('#readResults .overlap')).to_have_count(2)
    expect(page.locator('.mailDigest')).to_contain_text('3h of scheduled time' if conflict else '4h of scheduled time')
    expect(page.locator('#settings h2')).to_have_text('This week' if prompt.startswith('Check') else 'Tomorrow')
   box=page.locator('#settings').bounding_box()
   assert (box['width'],box['height'])==mail_size
   print('Calendar dimensions',mail_size,flush=True)
   expect(page.locator('#googleLink')).to_be_hidden()
   assert original==len(rows)
   page.click('#settings .close')
  page.click('.memory')
  page.click('#connections summary')
  expect(page.locator('#keepCalendar')).to_have_text('Remove saved Calendar access')
  page.once('dialog',lambda d:d.accept())
  page.click('#keepCalendar')
  calendar_saved=False
  expect(page.locator('#keepCalendar')).to_have_text('Keep Calendar connected')
  page.click('#settings .close')
  for prompt,kind,num,sender in [('show my most recent 10 mails from linkedln','recent',10,'LinkedIn'),('Show me my latest 10 emails.','recent',10,''),('Summarize emails I received today.','today',25,''),('Find emails from David last week.','last',25,'David')]:
   original=len(rows)
   page.fill('#message',prompt)
   page.click('#queue')
   expect(page.locator('#readResults')).to_contain_text('Private preview')
   expect(page.locator('#googleLink')).to_be_hidden()
   assert page.input_value('#mailFilter')==kind and page.input_value('#mailCount')==str(num)
   assert page.input_value('#mailFrom')==sender
   assert not page.evaluate("JSON.stringify([localStorage,sessionStorage]).includes('opaque-placeholder')")
   assert len(rows)==original
   if kind=='today':
    expect(page.locator('.mailDigest')).to_contain_text('Inbox summary')
    assert page.locator('#settings').bounding_box()['width']>w*.85
    assert page.locator('#connections').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
    if w>950:assert page.locator('.mailDigest').bounding_box()['x'] < page.locator('.messageStack').bounding_box()['x']
    if os.getenv('PREVIEW_QA'):page.screenshot(path='/tmp/mail'+str(w)+'.png')
   page.click('#settings .close')
   expect(page.locator('#readResults')).to_be_empty()
  page.fill('#message','Show my unread mails from Netflix')
  page.click('#queue')
  expect(page.locator('#googleInfo')).to_contain_text('finish searching Gmail for emails from Netflix')
  expect(page.locator('#readResults')).to_be_empty()
  fail_search=False
  page.click('#googleAction')
  expect(page.locator('#readResults')).to_contain_text('No unread emails from Netflix in your inbox.')
  page.click('#settings .close')
  page.click('.memory')
  page.click('#connections summary')
  expect(page.locator('#googleAction')).to_have_text('Disconnect')
  page.once('dialog',lambda d:d.accept())
  page.click('#keepMail')
  expect(page.locator('#googleLink')).to_be_visible()
  page.click('#googleAction')
  expect(page.locator('#readResults')).to_contain_text('Private preview')
  persistent=True
  page.click('#settings .close')
  page.fill('#message','Show my recent emails')
  page.click('#queue')
  expect(page.locator('#readResults')).to_contain_text('Private preview')
  expect(page.locator('#googleLink')).to_be_hidden()
  page.click('#endPreview')
  expect(page.locator('#keepMail')).to_have_text('Remove saved Gmail access')
  page.once('dialog',lambda d:d.accept())
  page.click('#keepMail')
  persistent=False
  expect(page.locator('#keepMail')).to_have_text('Keep Gmail connected')
  page.click('[data-preview="gmail"]')
  expect(page.locator('#googleLink')).to_be_visible()
  page.click('#googleAction')
  expect(page.locator('#readResults')).to_contain_text('Private preview')
  page.click('#endPreview')
  page.click('#forgetMail')
  expect(page.locator('#forgetMail')).to_be_hidden()
  page.click('[data-preview="gmail"]')
  expect(page.locator('#googleLink')).to_be_visible()
  page.click('#endPreview')
  expect(page.locator('#googleAction')).to_have_text('Disconnect')
  page.once('dialog',lambda d:d.accept())
  page.click('#googleAction')
  expect(page.locator('#googleState')).to_have_text('Not connected')
  page.click('#connections summary')
  expect(page.locator('#googleState')).to_have_text('Not checked')
  page.fill('#topic','Style');page.fill('#fact','Simple');page.click('#memory button');page.wait_for_selector('#facts button')
  page.click('#facts button');assert page.input_value('#fact')=='Simple'
  page.on('dialog',lambda d:d.accept());page.click('#facts button:last-child')
  page.wait_for_selector('#facts button',state='hidden');page.click('#settings .close')
  if w<760:page.click('#expand')
  page.click('#fresh');page.get_by_text('Hello, Riley.').wait_for()
  if w<760:page.click('#expand')
  page.fill('#search','prioritize');page.click('#threads button:visible');page.wait_for_selector('.markdown')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('header .prefs');page.click('#logout');page.wait_for_selector('#login')
  assert not errors,errors
  print('passed',tag);page.close()
 b.close()
