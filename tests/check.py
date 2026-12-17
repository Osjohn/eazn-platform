"""Offline checks for the public templates and repository hygiene."""
import json
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
files = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().strip("\0").split("\0")
sensitive = re.compile(
    r"sb_(?:publishable|secret)_[\w-]{16,}|AIza[\w-]{30,}|gh[pousr]_[\w-]{25,}|"
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(?:ql)?://[^\s]+@|"
    r"eyJ[\w-]{16,}\.[\w-]{12,}\.|[\w-]+\.app\.n8n\.cloud|"
    r"[a-z0-9]{20}\.supabase\.co|[\w.+-]+@(?:gmail|yahoo|outlook)\.com",
    re.I,
)
for path in files:
    file = root / path
    assert not file.name.startswith(".env") or file.name == ".env.example", path
    if file.suffix in (".png", ".woff2", ".webp"):
        continue
    data = file.read_text()
    assert not sensitive.search(data), path
    if file.suffix == ".md":
        for link in re.findall(r"\]\(([^):# ]+)\)", data):
            assert (file.parent / link).exists(), (path, link)

def workflow(filename):
    data = json.loads((root / "workflows" / filename).read_text())
    assert data["active"] is False and not data.get("pinData")
    nodes = {n["name"]: n for n in data["nodes"]}
    assert len(nodes) == len(data["nodes"])
    for node in nodes.values():
        assert not {"credentials", "webhookId", "disabled"} & node.keys()
    for name, ports in data["connections"].items():
        assert name in nodes
        for kind, groups in ports.items():
            for group in groups:
                for edge in group:
                    assert edge["node"] in nodes and edge["type"] == kind
    return nodes, data["connections"]

a, edges = workflow("eazn-central-ai.json")
assert a["When chat message received"]["parameters"]["public"] is False
assert a["Postgres Chat Memory"]["parameters"]["contextWindowLength"] == 20
assert "ai_memory" in edges["Postgres Chat Memory"]
b, edges = workflow("eazn-multi-user.json")
sql = (root / "database/001_private_prototype.sql").read_text()
trigger = b["Postgres Trigger"]["parameters"]
assert trigger["triggerMode"] == "listenTrigger"
assert "pg_notify('" + trigger["channelName"] + "'" in sql
chain = ["Postgres Trigger", "Claim private turn", "EazN Assistant", "Save private reply"]
for source, target in zip(chain, chain[1:]):
    assert edges[source]["main"][0][0]["node"] == target
assert edges["Google Gemini Chat Model"]["ai_languageModel"][0][0]["node"] == chain[2]
save = b[chain[-1]]["parameters"]
assert "finish_turn($1::uuid, $2::text)" in save["query"]
assert "$json.output" in save["options"]["queryReplacement"]
assert "YOUR_PUBLISHABLE_KEY" in (root / "frontend/index.html").read_text()
print("Passed file, link, workflow and secret-pattern checks")
