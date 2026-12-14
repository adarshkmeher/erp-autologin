"""Create deterministic, allowlisted store and unpacked builds. No upload."""
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
import zipfile


if sys.argv[1:] not in ([], ["--kit"]):
    raise SystemExit("Usage: tool/package.sh [--kit]")
manifest = json.loads(Path("manifest.json").read_text())
version = manifest["version"]
assert re.fullmatch(r"[0-9]+(\.[0-9]+){1,3}", version)
assert version == json.loads(Path("package.json").read_text())["version"]
files = {
    "service-worker.js", "content.js", "popup.html", "popup.css", "popup.js",
    "preferences.js", "otp.js", "vault.js", "keystore.js", "learn.js", "fonts/inter.woff2", "fonts/Inter-LICENSE.txt",
    "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png", "icons/campus.webp",
}
contents = {name: Path(name).read_bytes() for name in files}
output = Path("dist")
output.mkdir(exist_ok=True)


def write_archive(archive, members):
    with zipfile.ZipFile(archive, "w") as target:
        for name, data in sorted(members.items()):
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o100644 << 16
            target.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(archive) as target:
        assert target.testzip() is None
        assert sorted(target.namelist()) == sorted(members)
        assert all(target.read(name) == data for name, data in members.items())
    print(archive, sha256(archive.read_bytes()).hexdigest())


def build(dev):
    package = manifest.copy()
    if not dev:
        package.pop("key")
    archive = output / f"erp-auto-login-{version}{'-dev' if dev else ''}.zip"
    members = {**contents, "manifest.json": (json.dumps(package, indent=2) + "\n").encode()}
    write_archive(archive, members)
    with zipfile.ZipFile(archive) as target:
        assert set(target.namelist()) == files | {"manifest.json"}
        packed = json.loads(target.read("manifest.json"))
        assert packed == package and ("key" in packed) == dev
        assert packed["permissions"] == ["storage"]
        assert packed["host_permissions"] == ["https://mail.google.com/*"]
        paths = [packed["background"]["service_worker"], packed["action"]["default_popup"]]
        paths.extend(packed["icons"].values())
        paths.extend(packed["action"]["default_icon"].values())
        for script in packed["content_scripts"]:
            paths.extend(script["js"])
            paths.extend(script.get("css", []))
        assert set(paths) <= files
        for name in files:
            if name.endswith((".js", ".html", ".css")):
                source = target.read(name).decode()
                refs = re.findall(r"""(?:\bfrom\s+|\bimport\s+|\bsrc=|\bhref=|url\()["']([^"'#]+)["']""", source)
                for ref in refs:
                    assert str(Path(name).parent / ref) in files, (name, ref)
    if dev:
        hosted = Path("site/downloads") / archive.name
        hosted.parent.mkdir(exist_ok=True)
        hosted.write_bytes(archive.read_bytes())
        return hosted
    return archive


def kit(store, developer):
    # Explicit file list excludes local project settings, previous builds,
    # dependencies and test profiles. Only the inner store ZIP is for upload.
    paths = {
        str(store), str(developer), "store/LISTING.md", "store/RELEASE.md",
        "store/VERIFICATION.md", "store/ARTWORK.md", "store/LAUNCH.md", "store/launch.vtt",
        "store/store-icon-128.png", "store/promo-small-440x280.png", "store/promo-marquee-1400x560.png",
        "icons/brand.svg", "icons/campus.webp", "tool/icons.mjs", "tool/store.html", "tool/store.mjs",
        "site/index.html", "site/style.css", "site/site.js", "site/privacy/index.html", "site/terms/index.html",
        "site/logo.png", "site/favicon.png", "site/vercel.json", "site/assets/campus.webp",
        "site/assets/chrome.svg", "site/assets/icons.svg", "site/assets/fonts/inter.woff2",
        "site/assets/fonts/newsreader-italic.woff2", "site/assets/fonts/Inter-LICENSE.txt",
        "site/assets/fonts/Newsreader-LICENSE.txt",
    }
    for i, name in enumerate(["return", "setup", "verification", "dashboard", "settings"], 1):
        paths.add(f"store/screenshot-{i}-{name}.png")
    for name in ["confirm", "dashboard", "expired", "login", "otp", "saved", "settings",
                 "setup", "signed-in", "unsupported", "verification-page"]:
        paths.add(f"site/assets/screens/{name}.png")
    members = {name: Path(name).read_bytes() for name in paths}
    members["START-HERE.txt"] = (
        f"ERP Auto Login {version} release materials\n\n"
        "Start with store/RELEASE.md and store/VERIFICATION.md. Publication is separate.\n"
        f"After approval, upload only {store} to the existing item.\n"
        f"For local testing, unzip {developer} and use Load unpacked in Chrome.\n"
        "Use store/ for copy, artwork, launch script and captions.\n"
        "Serve site/ as the static website root. Run build and test commands from the source repository.\n"
        "To verify the extracted files, run sha256sum -c SHA256SUMS here.\n"
    ).encode()
    members["SHA256SUMS"] = "".join(
        f"{sha256(data).hexdigest()}  {name}\n" for name, data in sorted(members.items())
    ).encode()
    write_archive(output / f"erp-auto-login-{version}-kit.zip", members)


store = build(dev=False)
developer = build(dev=True)
if "--kit" in sys.argv:
    kit(store, developer)
