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
    page.locator(".an-form").wait_for()


def choose(page, name):
    """Opens one analysis by its full name, found with the box that searches everywhere."""
    page.locator(".find input").fill(name)
    page.locator(".find-list [role=option]", has_text=name).first.click()
    page.locator(".an-title", has_text=name).wait_for()


def example(page, question):
    """Runs a question of the made-up questionnaire."""
    analyses(page)
    page.locator(".da-try > summary").click()
    page.locator(".da-examples").get_by_role("button", name=question, exact=True).click()


def about(page, tab):
    """Another side of the result on the page: a tab beside it."""
    page.locator(".an-answer").get_by_role("tab", name=tab).click()


def thesis(page, tool):
    """A tool for writing, checking or defending the thesis."""
    go(page, THESIS)
    page.locator(".writing-group button", has_text=tool).click()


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
    page.locator(".home-file .btn-primary").click()


def forget(page):
    """Leaves the saved work, so that another file can be opened."""
    go(page, DATA)
    page.get_by_role("button", name=re.compile("^(احذف الاختيارات المحفوظة|Delete the saved choices)$")).click()


def side(page, name):
    """A tab of My data: checking, preparing, or going back in time."""
    go(page, DATA)
    page.get_by_role("tab", name=name, exact=True).click()


def export_all(page, name):
    """Puts the whole list in Word or Excel."""
    page.locator(".out-tools .menu > button").first.click()
    page.locator(f'.out-tools .act-list [data-name="{name}"]').click()


def export_one(page, name):
    """Puts the open result alone in Word or Excel."""
    page.locator(".out-acts .menu > button").first.click()
    page.locator(f'.out-acts .act-list [data-name="{name}"]').click()
