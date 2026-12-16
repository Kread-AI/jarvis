"""Writes AgentTown.rbxlx, the game file Roblox Studio opens, from the scripts in src/.

    python build.py

Edit the scripts, not the .rbxlx: anything changed only inside Studio is lost on the next build.
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
PLACE = HERE / "AgentTown.rbxlx"

# (class, name, source file or None, children)
TREE = [
    ("ReplicatedStorage", "ReplicatedStorage", None, [
        ("Folder", "AgentTown", None, [
            ("ModuleScript", "Config", "Config.luau", []),
            ("ModuleScript", "Economy", "Economy.luau", []),
        ]),
    ]),
    ("ServerScriptService", "ServerScriptService", None, [
        ("ModuleScript", "Builder", "Builder.luau", []),
        ("ModuleScript", "Saves", "Saves.luau", []),
        ("Script", "Main", "Main.server.luau", []),
    ]),
    ("StarterPlayer", "StarterPlayer", None, [
        ("StarterPlayerScripts", "StarterPlayerScripts", None, [
            ("LocalScript", "Hud", "Hud.client.luau", []),
        ]),
    ]),
]


def source(name):
    text = (HERE / "src" / name).read_text(encoding="utf-8").replace("\r\n", "\n")
    return "<![CDATA[" + text.replace("]]>", "]]]]><![CDATA[>") + "]]>"


def render():
    count = 0

    def item(kind, name, file, children, indent):
        nonlocal count
        count += 1
        pad = "\t" * indent
        lines = [f'{pad}<Item class="{kind}" referent="RBX{count}">', f"{pad}\t<Properties>",
                 f'{pad}\t\t<string name="Name">{name}</string>']
        if file:
            lines.append(f'{pad}\t\t<ProtectedString name="Source">{source(file)}</ProtectedString>')
        lines.append(f"{pad}\t</Properties>")
        for child in children:
            lines += item(*child, indent + 1)
        lines.append(f"{pad}</Item>")
        return lines

    lines = ['<roblox version="4">']
    for entry in TREE:
        lines += item(*entry, 1)
    return "\n".join(lines + ["</roblox>"]) + "\n"


if __name__ == "__main__":
    PLACE.write_text(render(), encoding="utf-8", newline="\n")
    print(f"Wrote {PLACE.name}")
