from urllib.parse import urlparse, parse_qs
def check_drafts(page):
    page.evaluate("window.open=(url)=>{window.testLink=url}; window.testLink=null")
    page.click('[aria-label="Draft email"]')
    assert 'important task' in page.input_value('#draftBody')
    page.fill('#draftTo','alex+demo@example.org')
    page.fill('#draftSubject','A & B')
    page.fill('#draftBody','Review & confirm? #1')
    page.click('#draftFields button')
    assert page.evaluate('window.testLink') is None
    page.click('#editDraft')
    page.fill('#draftSubject','Updated & reviewed')
    page.click('#draftFields button')
    page.click('#handoff')
    link=urlparse(page.evaluate('window.testLink'))
    assert link.hostname=='mail.google.com'
    args=parse_qs(link.query)
    assert args['to']==['alex+demo@example.org'] and args['su']==['Updated & reviewed'] and args['body']==['Review & confirm? #1']
    page.click("#editDraft")
    page.select_option("#draftProvider","office")
    page.click("#draftFields button")
    page.click("#handoff")
    office=urlparse(page.evaluate("window.testLink"))
    assert office.hostname=="outlook.office.com"
    params=parse_qs(office.query)
    if "mail" in office.path:
        assert params["subject"]==["Updated & reviewed"]
    else:
        assert params["startdt"]==["2027-01-11T10:00:00.000Z"]
    page.keyboard.press('Escape')
    from playwright.sync_api import expect
    expect(page.locator("#draftTo")).to_have_value("")
    page.evaluate('window.testLink=null')
    page.click('[aria-label="Plan event"]')
    page.fill('#draftSubject','Team sync')
    page.fill('#draftStart','2027-01-11T11:00')
    page.fill('#draftEnd','2027-01-11T10:00')
    page.click('#draftFields button')
    assert not page.is_visible('#draftPreview')
    page.fill('#draftEnd','2027-01-11T11:30')
    page.click('#draftFields button')
    assert page.evaluate('window.testLink') is None
    calls=[]
    def save(route):
        payload=route.request.post_data_json
        calls.append(payload)
        if payload['service']=='outlook-create': result={'unavailable':True}
        else:
            result={'start':{'url':'https://accounts.google.com/test','ticket':'test'},
             'authorize':{'pass':'sealed','until':page_time,'email':'john@example.org'},
             'prepare':{'proof':'approved','email':'john@example.org'},
             'create':{'created':True,'email':'john@example.org'}}[payload['action']]
        route.fulfill(json=result,headers={'Access-Control-Allow-Origin':'*'})
    page_time=page.evaluate("Date.now()+3600000")
    page.route('**/functions/v1/google-connection',save)
    page.click('#editDraft')
    page.select_option('#draftProvider','office')
    page.click('#draftFields button')
    page.click('#saveMeeting')
    expect(page.locator('#saveNotice')).to_contain_text('not configured')
    page.click('#handoff')
    assert urlparse(page.evaluate('window.testLink')).hostname=='outlook.office.com'
    page.keyboard.press('Escape')
    page.evaluate('window.testLink=null')
    page.fill('#message','Schedule a meeting with David tomorrow at noon for 45 minutes')
    page.click('#queue')
    expect(page.locator('#draftSubject')).to_have_value('Meeting with David')
    assert page.input_value('#draftStart').endswith('T12:00')
    assert page.input_value('#draftEnd').endswith('T12:45')
    page.click('#draftFields button')
    expect(page.locator('#previewTarget')).to_contain_text('12:00 PM – 12:45 PM')
    assert page.evaluate('window.testLink') is None
    page.click('#saveMeeting')
    expect(page.locator('#authorizeMeeting')).to_be_visible()
    page.click('#saveMeeting')
    expect(page.locator('#saveMeeting')).to_have_text('Confirm & Save')
    expect(page.locator('#saveNotice')).to_contain_text('john@example.org')
    assert all(x['action']!='create' for x in calls)
    page.click('#saveMeeting')
    expect(page.locator('#draftHeading')).to_have_text('Event saved')
    assert sum(x['action']=='create' for x in calls)==1
    assert calls[-1]['options']['title']=='Meeting with David' and calls[-1]['confirmed']
    assert page.evaluate('window.testLink') is None
    page.click('#saveDone')
    page.unroute('**/functions/v1/google-connection',save)
