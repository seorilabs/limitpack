"""Exercise the rendered Expo web development build with synthetic local documents."""

import argparse
from pathlib import Path
import subprocess
import time
from urllib.parse import urlsplit, unquote

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright


def fixtures(folder):
    files = []
    for index, title in enumerate(("CERTIFICATE", "COURSE SUMMARY", "SIGNED RECORD", "TRANSCRIPT")):
        canvas = Image.new("RGB", (1080, 1440), "#f7f4e8")
        draw = ImageDraw.Draw(canvas)
        draw.rounded_rectangle((55, 63, 1020, 1374), 28, fill="white", outline="#405b71", width=5)
        draw.rectangle((86, 92, 991, 252), fill="#16394d")
        draw.text((124, 127), title, fill="white", font_size=58)
        draw.text((126, 200), "SAMPLE FOR LIMITPACK QA", fill="#dbedeb", font_size=28)
        for row in range(18):
            y = 300 + row * 51
            draw.text((124, y), f"{row + 1:02d}   Sample course and supporting details", fill="#264350", font_size=26)
            draw.line((117, y + 35, 948, y + 35), fill="#c2d2cc", width=2)
        path = folder / f"synthetic-{index + 1}.{('png' if index == 2 else 'jpg')}"
        canvas.save(path)
        files.append(path)
    return files


def verify_pdf(download, target, pages, limit):
    download.save_as(target)
    assert target.read_bytes().startswith(b"%PDF-")
    assert 0 < target.stat().st_size < limit
    info = subprocess.check_output(["pdfinfo", "-f", "1", "-l", str(pages), target], text=True)
    assert any(line.split()[1] == str(pages) for line in info.splitlines() if line.startswith("Pages:"))
    return info


def run(browser, build, destination, photos):
    url = "http://limitpack.test/"
    context = browser.new_context(viewport={"width": 360, "height": 640}, device_scale_factor=3, accept_downloads=True)

    def serve_build(route):
        address = urlsplit(route.request.url)
        path = (build / (unquote(address.path).lstrip("/") or "index.html")).resolve()
        if address.netloc == "limitpack.test" and path.is_relative_to(build) and path.is_file():
            route.fulfill(path=path)
        else:
            route.abort()

    context.route("**/*", serve_build)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def choose(name, files):
        with page.expect_file_chooser() as selection:
            button(name).click()
        selection.value.set_files(files)

    first_started = time.monotonic()
    page.goto(url)
    expect(button("Choose photos")).to_be_visible()
    page.screenshot(path=destination / "start.png")
    choose("Choose photos", [])
    expect(button("Choose photos")).to_be_visible()
    choose("Choose photos", photos[:3])
    expect(page.get_by_role("textbox", name="Custom limit in KB")).to_have_value("1000")
    page.get_by_role("textbox", name="File name").fill("Certificate")
    button("500 KB").click()
    button("Move page 3 up").click()
    button("Edit photo").nth(1).click()
    button("Rotate 90°").click()
    button("Trim more at Left").click()
    expect(page.get_by_text("5%", exact=True)).to_be_visible()
    button("Back").click()
    button("Build PDF").click()
    expect(page.get_by_text("Under limit", exact=True)).to_be_visible(timeout=30_000)
    page.screenshot(path=destination / "editor.png")
    button("Preview").nth(1).click()
    button("Zoom in").click()
    expect(page.get_by_role("img", name="Page 2")).to_be_visible()
    page.screenshot(path=destination / "preview.png")
    button("Back").click()
    button("Preview").first.click()
    expect(page.get_by_role("img", name="Page 1")).to_be_visible()
    page.screenshot(path=destination / "preview-store.png")
    button("Back").click()
    button("Done").click()
    with page.expect_download() as saved:
        button("Save PDFs to folder").click()
    first_info = verify_pdf(saved.value, destination / "certificate.pdf", 3, 500_000)
    assert "841.89 x 595.28" in first_info or "841.89 x 595.279" in first_info, first_info
    elapsed = time.monotonic() - first_started
    assert elapsed < 60, elapsed

    choose("Add another PDF", photos[3:])
    page.get_by_role("textbox", name="File name").fill("Transcript")
    page.get_by_role("textbox", name="Custom limit in KB").fill("1")
    button("Build PDF").click()
    expect(page.get_by_text("Over limit", exact=True)).to_be_visible(timeout=30_000)
    page.screenshot(path=destination / "over-limit.png")
    button("1 MB").click()
    button("Build PDF").click()
    expect(page.get_by_text("Under limit", exact=True)).to_be_visible(timeout=30_000)
    button("Done").click()
    expect(page.get_by_text("2 of 2 ready")).to_be_visible()
    page.screenshot(path=destination / "submission.png")

    # The development bundle is supplied from disk and external network requests are blocked.
    page.reload()
    expect(page.get_by_text("2 of 2 ready")).to_be_visible()
    with page.expect_download() as shared:
        button("Share Transcript.pdf").click()
    verify_pdf(shared.value, destination / "transcript.pdf", 1, 1_000_000)
    page.evaluate("""() => {
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download === "Transcript.pdf") {
          HTMLAnchorElement.prototype.click = click;
          throw new Error("Test destination refused the second file");
        }
        return click.call(this);
      };
    }""")
    with page.expect_download() as partial:
        button("Save PDFs to folder").click()
    assert partial.value.suggested_filename == "Certificate.pdf"
    expect(page.get_by_text("Save failed", exact=True)).to_be_visible()
    with page.expect_download() as retried:
        button("Retry failed files").click()
    assert retried.value.suggested_filename == "Transcript.pdf"
    expect(page.get_by_text("PDFs saved", exact=True)).to_be_visible()
    button("Edit Transcript.pdf").click()
    page.get_by_role("textbox", name="File name").fill("Certificate")
    button("Done").click()
    with page.expect_download() as duplicate:
        button("Share Certificate (2).pdf").click()
    assert duplicate.value.suggested_filename == "Certificate (2).pdf"
    button("Edit Certificate (2).pdf").click()
    page.get_by_role("textbox", name="File name").fill("Transcript")
    button("Done").click()

    page.add_init_script("""(() => {
      if (sessionStorage.getItem('simulate-draft-read-error') !== 'yes') return;
      sessionStorage.removeItem('simulate-draft-read-error');
      const getItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key === 'limitpack:draft') {
          Storage.prototype.getItem = getItem;
          throw new Error('Test draft storage outage');
        }
        return getItem.call(this, key);
      };
    })()""")
    page.evaluate("sessionStorage.setItem('simulate-draft-read-error', 'yes')")
    page.reload()
    expect(button("Choose photos")).to_be_disabled()
    button("Retry").click()
    expect(page.get_by_text("2 of 2 ready")).to_be_visible()

    page.set_viewport_size({"width": 320, "height": 640})
    page.evaluate("document.body.style.zoom = '1.35'")
    expect(button("Save PDFs to folder")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    assert "Edit Certificate.pdf" in page.locator("body").aria_snapshot()
    page.screenshot(path=destination / "large-text.png")
    page.evaluate("document.body.style.zoom = '1'")
    page.goto(url + "?lang=ko")
    expect(page.get_by_role("button", name="폴더에 PDF 저장")).to_be_visible()
    page.screenshot(path=destination / "korean.png")
    page.goto(url)
    page.evaluate("localStorage.setItem('limitpack:draft', '{broken')")
    page.reload()
    expect(button("Choose photos")).to_be_disabled()
    button("Settings").click()
    button("Clear draft").click()
    button("Remove").click()
    expect(button("Choose photos")).to_be_enabled()
    assert not errors, errors
    print(f"First 3-page PDF {elapsed:.1f}s. Output sizes: "
          f"{(destination / 'certificate.pdf').stat().st_size}, "
          f"{(destination / 'transcript.pdf').stat().st_size} bytes.")
    print("PASS: picker cancel, edit, reorder, rotate, crop, preview, size rejection, recovery, reload, "
          "per-file share, duplicate-name share, partial-save retry, draft read retry, compact layout, "
          "visible accessible controls, Korean, confirmed corrupt-draft cleanup.")
    context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--build", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    images = fixtures(args.out)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            run(browser, args.build.resolve(), args.out, images)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
