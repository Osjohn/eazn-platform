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
    page.click('#handoff')
    link=urlparse(page.evaluate('window.testLink'))
    assert link.hostname=='calendar.google.com'
    assert parse_qs(link.query)['dates']==['20270111T100000Z/20270111T103000Z']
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
    page.evaluate('window.testLink=null')
    page.fill('#message','Schedule a meeting with David tomorrow at noon for 45 minutes')
    page.click('#queue')
    expect(page.locator('#draftSubject')).to_have_value('Meeting with David')
    assert page.input_value('#draftStart').endswith('T12:00')
    assert page.input_value('#draftEnd').endswith('T12:45')
    page.click('#draftFields button')
    expect(page.locator('#previewTarget')).to_contain_text('12:00 PM – 12:45 PM')
    assert page.evaluate('window.testLink') is None
    page.click('#handoff')
    params=parse_qs(urlparse(page.evaluate('window.testLink')).query)
    assert params['text']==['Meeting with David'] and 'add' not in params
    page.keyboard.press('Escape')
