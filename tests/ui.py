"""Offline UI smoke test. Only synthetic values reach the DOM."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
rows, facts, errors, profile = [], [], [], []


def fake_api(route):
    request = route.request
    path = request.url.split("?")[0]
    assert path.startswith("https://project.example.invalid/")
    if path.endswith("/realtime.js"):
        return route.fulfill(path=root / "frontend/realtime.js", content_type="application/javascript")
    data = []
    if "token" in path:
        data = {"access_token": "simulated"}
    elif "profiles" in path:
        if request.method == "POST":
            profile[:] = [request.post_data_json]
        data = profile
    elif "memories" in path:
        if request.method == "POST":
            facts.append(request.post_data_json)
        if request.method == "DELETE":
            facts.clear()
        data = facts
    elif "turns" in path:
        if request.method == "POST":
            rows.append(dict(**request.post_data_json, reply="An API lets two programs exchange information using agreed rules. A calendar app can ask a weather service for tomorrow’s forecast."))
        data = rows
    route.fulfill(json=data, headers={"Access-Control-Allow-Origin": "*",
                                      "Access-Control-Allow-Headers": "authorization,apikey,content-type,prefer",
                                      "Access-Control-Allow-Methods": "*"})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(viewport={"width": 1160, "height": 860})
    page.set_default_timeout(5000)
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("**/*", fake_api)
    origin = "https://project.example.invalid/"
    page.route(origin, lambda route: route.fulfill(path=root / "frontend/index.html", content_type="text/html"))
    for suffix, expected in [
        ("#type=signup&access_token=synthetic-test", "Email confirmed"),
        ("?error_code=otp_expired", "invalid or expired"),
    ]:
        callback = browser.new_page()
        callback.route("**/*", lambda route: route.fulfill(path=root / "frontend/index.html", content_type="text/html"))
        callback.goto(origin + suffix)
        assert expected in callback.inner_text("#status")
        assert callback.url == origin
        assert callback.is_visible("#login") and callback.is_hidden("#desk")
        callback.close()
    page.goto(origin)

    def snapshot(name):
        if os.getenv("CAPTURE") == "1":
            page.screenshot(path=root / f"docs/screenshots/{name}.png", full_page=True)

    snapshot("signin")
    page.fill("#email", "demo@example.org")
    page.fill("#pass", "simulated-only")
    page.click("#auth button.primary")
    page.wait_for_selector("#feed article")
    page.fill("#alias", "Alex")
    page.click("#profile button")
    page.fill("#topic", "Communication style")
    page.fill("#fact", "Short answers with an example")
    page.click("#memory button")
    page.wait_for_selector("#facts button")
    page.fill("#message", "What is an API?")
    page.click("#queue")
    page.get_by_text("An API lets").wait_for()
    snapshot("conversation")
    page.click("#fresh")
    page.get_by_text("Start a conversation.", exact=False).wait_for()
    assert "weather service" not in page.inner_text("#feed")
    assert "Short answers" in page.inner_text("#facts")
    page.click("#facts button")
    page.wait_for_selector("#facts button", state="hidden")
    page.set_viewport_size({"width": 375, "height": 812})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.click("#logout")
    assert not page.inner_text("#feed") and not errors, errors
    browser.close()
    print("Offline UI checks passed")
