#!/usr/bin/env python3
"""Writes the fictional sample questionnaire, in Arabic and in English, with the same numbers.

Nobody answered it: every value comes from a random number generator with a fixed seed.
Usage: python3 scripts/make_sample_questionnaire.py
"""
import csv
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src-tauri" / "resources" / "sample"
PEOPLE = 120
# Items per axis: ease of use, interaction with the teacher, satisfaction. The fourth ease item is
# worded in reverse, so that the app's warning about such items can be seen.
AXES = [5, 4, 4]
REVERSED = (0, 3)

AR = [
    "النوع", "العمر", "المستوى الدراسي",
    "سهولة 1: المنصة سهلة الاستخدام", "سهولة 2: أصل إلى الدروس بسرعة", "سهولة 3: التعليمات واضحة",
    "سهولة 4: أجد المنصة مربكة", "سهولة 5: تعمل جيدًا على هاتفي",
    "تفاعل 1: يرد المعلم على أسئلتي", "تفاعل 2: أشارك في المناقشات", "تفاعل 3: يشجعنا المعلم على الحوار",
    "تفاعل 4: أحصل على ملاحظات مفيدة",
    "رضا 1: أنا راضٍ عن التجربة", "رضا 2: أنصح زملائي بها", "رضا 3: حققت ما توقعته", "رضا 4: أريد تكرارها",
    "متوسط السهولة", "متوسط التفاعل", "متوسط الرضا",
]
EN = [
    "Gender", "Age", "Study year",
    "Ease 1: The platform is easy to use", "Ease 2: I reach the lessons quickly", "Ease 3: The instructions are clear",
    "Ease 4: I find the platform confusing", "Ease 5: It works well on my phone",
    "Interaction 1: The teacher answers my questions", "Interaction 2: I take part in discussions",
    "Interaction 3: The teacher encourages dialogue", "Interaction 4: I get useful feedback",
    "Satisfaction 1: I am satisfied with the experience", "Satisfaction 2: I recommend it to colleagues",
    "Satisfaction 3: It met my expectations", "Satisfaction 4: I want to repeat it",
    "Mean ease", "Mean interaction", "Mean satisfaction",
]
WORDS = {"f": ("أنثى", "Female"), "m": ("ذكر", "Male"), 1: ("الأول", "First"), 2: ("الثاني", "Second"), 3: ("الثالث", "Third")}


def people():
    rnd = random.Random(2026)
    for i in range(PEOPLE):
        gender = "f" if rnd.random() < 0.56 else "m"
        year = i % 3 + 1
        ease = rnd.gauss(0, 1)
        interaction = 0.35 * ease + rnd.gauss(0, 0.95)
        satisfaction = 0.55 * ease + 0.3 * interaction + 0.4 * (year - 2) + rnd.gauss(0, 0.65)
        items = []
        for axis, (level, count) in enumerate(zip((ease, interaction, satisfaction), AXES)):
            answers = []
            for j in range(count):
                answer = min(5, max(1, round(3.4 + 0.8 * level + rnd.gauss(0, 0.75))))
                answers.append(6 - answer if (axis, j) == REVERSED else answer)
            items.append(answers)
        means = []
        for axis, answers in enumerate(items):
            straight = [6 - a if (axis, j) == REVERSED else a for j, a in enumerate(answers)]
            means.append(round(sum(straight) / len(straight), 2))
        # Two people skipped the age question; one typed 99 instead.
        age = {17: "", 63: "", 88: 99}.get(i, rnd.randint(18, 24))
        yield [gender, age, year, *(a for answers in items for a in answers), *means]


def main():
    rows = list(people())
    OUT.mkdir(parents=True, exist_ok=True)
    for language, (name, headings) in enumerate((("questionnaire_ar.csv", AR), ("questionnaire_en.csv", EN))):
        # The mark at the start lets Excel show the Arabic text correctly.
        with (OUT / name).open("w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(headings)
            for gender, age, year, *rest in rows:
                w.writerow([WORDS[gender][language], age, WORDS[year][language], *rest])


if __name__ == "__main__":
    main()
