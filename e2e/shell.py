"""Ways around the app that every browser script needs: the menu, the list of analyses, and the ready examples."""
import re

DATA, ANALYSIS, OUTPUT, THESIS = "data", "analyse", "outputs", "writing"


def go(page, menu):
    """An entry of the menu, in either language: home, plan, data, analyse, outputs, writing, scripts, study, checks or settings."""
    page.locator(f'[data-menu="{menu}"]').click()


def analyses(page):
    """The list of all analyses. A second press on Analysis leaves the one that is open."""
    go(page, ANALYSIS)
    back = page.locator(".an-back")
    page.locator(".cat, .an-back").first.wait_for()
    if back.count():
        back.click()
    page.locator(".cat").wait_for()


def pick(page, kind):
    """Opens one analysis by its id, such as compare_groups."""
    analyses(page)
    page.locator(f'.cat-entry[data-kind="{kind}"]').click()
    choices(page)


def choices(page):
    """The other choices of an analysis. Where the question stands as a sentence, they are folded until they are asked for."""
    page.locator(".an-form").wait_for(state="attached")
    fold = page.locator(".question-choices[aria-expanded=false]")
    if page.locator(".question-choices").count():
        # In a question that was just begun, the list of its first gap is open by itself, over the choices.
        page.wait_for_timeout(150)
        if page.locator(".qs-slot[aria-expanded=true]").count():
            page.keyboard.press("Escape")
    if fold.count():
        fold.click()
    page.locator(".an-form").wait_for()


def choose(page, name):
    """Opens one analysis by its full name, found with the box that searches everywhere."""
    page.locator(".find input").fill(name)
    page.locator(".find-list [role=option]", has_text=name).first.click()
    page.locator(".an-title", has_text=name).wait_for()
    choices(page)


def example(page, question):
    """Runs a question of the made-up questionnaire."""
    analyses(page)
    page.locator(".da-try > summary").click()
    page.locator(".da-examples").get_by_role("button", name=question, exact=True).click()


def tables(page):
    """Every table and note of the result. The app remembers it, so the next result opens here too."""
    page.locator(".an-answer").get_by_role("tab", name=re.compile("^(التفاصيل العلمية|Scientific details)$")).click()


def reads_tables(page):
    """The person of this script reads tables: results open with them, and the answer is one tab before."""
    page.add_init_script("localStorage.getItem('thesis-studio-result-view') || localStorage.setItem('thesis-studio-result-view', 'details')")


def answer(page):
    """The answer in words, with its main numbers and its drawing."""
    page.locator(".an-answer").get_by_role("tab", name=re.compile("^(الملخص|Summary)$")).click()


def about(page, tool):
    """Something to ask about the result: a tab beside it, or a check that opens among the evidence."""
    page.locator(".an-answer [role=tab]").first.wait_for()
    tab = page.locator(".an-answer").get_by_role("tab", name=tool)
    if tab.count():
        tab.click()
        return
    page.locator(".an-answer").get_by_role("tab", name=re.compile("^(الفحوص والأدلة|Checks and evidence)$")).click()
    row = page.locator(".tool-row > button", has_text=tool)
    if row.get_attribute("aria-expanded") == "false":
        row.click()


def thesis(page, tool):
    """A tool for writing, checking or defending the thesis."""
    go(page, THESIS)
    page.locator(".writing-group button", has_text=tool).click()


def alone(page, press, back):
    """The result, or the page of the chapter, without the menu and the choices: it takes the whole window, and Escape brings the rest back."""
    page.get_by_role("button", name=press, exact=True).click()
    box = page.locator(".pane-main").bounding_box()
    assert abs(box["width"] - page.viewport_size["width"]) < 2 and box["height"] > 400, box
    page.get_by_role("button", name=back, exact=True).wait_for()
    page.keyboard.press("Escape")
    page.locator(".pane-setup:visible, .pane-strip, .pane-top:visible").first.wait_for()


def part(page, which):
    """A part of the results chapter, open beside the page: a hypothesis by its place, counted from 0, or another part by the beginning of its name."""
    if isinstance(which, int):
        box = page.locator("article.cw-part").nth(which)
    else:
        box = page.locator(".cw-part").filter(has=page.get_by_role("button", name=re.compile("^" + re.escape(which))))
    head = box.locator("h2 > button")
    if head.get_attribute("aria-expanded") == "false":
        head.click()
    return box


def more(page, action):
    """An action of the More list on Output."""
    page.locator(".out-tools .menu > button").last.click()
    page.locator(f'.out-tools .act-list [data-name="{action}"]').click()


def file_menu(page, act):
    """An entry of the File menu: new, open, save, save-as, docx, xlsx, pdf or spss."""
    page.locator(".topbar .top-menu").click()
    page.locator(f'.topbar .act-list [data-act="{act}"]').click()


def result_menu(page, act):
    """An entry of the menu of the open result: rename, note, code, up, down or remove."""
    page.locator(".out-acts .menu-dots").click()
    page.locator(f'.out-acts .act-list [data-act="{act}"]').click()


def resume(page):
    """Continues the saved work from the start page."""
    go(page, "home")
    # Until the saved work is read, the same place holds the button that opens a new file.
    page.locator(".home-file:not(.home-first) .btn-primary").click()


def forget(page):
    """Leaves the saved work, so that another file can be opened."""
    go(page, DATA)
    page.get_by_role("button", name=re.compile("^(احذف الاختيارات المحفوظة|Delete the saved choices)$")).click()


def side(page, name):
    """A tab of My data: checking, preparing, or going back in time."""
    go(page, DATA)
    page.get_by_role("tab", name=name, exact=True).click()


def export_all(page, name):
    """Puts the whole list in Word or Excel. The first of the name is the whole; the short names under it are for the main tables only."""
    page.locator(".out-tools .menu > button").first.click()
    page.locator(f'.out-tools .act-list [data-name="{name}"]').first.click()


def all_act(page, act):
    """Another choice of the menu that saves the whole list, by its id, such as pdf-main."""
    page.locator(".out-tools .menu > button").first.click()
    page.locator(f'.out-tools .act-list [data-act="{act}"]').click()


def export_one(page, name):
    """Puts the open result alone in Word or Excel."""
    page.locator(".out-acts .menu > button").first.click()
    page.locator(f'.out-acts .act-list [data-name="{name}"]').click()
