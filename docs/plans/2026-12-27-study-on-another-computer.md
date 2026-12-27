# A study that goes on, on another computer

A thesis is one file (`.tsout`) with its results and the place of its data, never the rows of the data. That is right for
saving, and it was not enough for going on at another computer.

## Before, tried with a made-up study

Three data files in three folders, two of them with one name, and one result from each. The thesis was copied to a second
computer (a store of its own, and none of the folders of the first):

- the file named the folders of the first computer seven times, with the name of the person who owns it;
- only the data file that was open was reported missing. The other two were not mentioned;
- with all three files beside the thesis, only the open one was found again;
- nothing said which files to take along, that a file had changed since, or that R there has another version.

The archive under **Study in a folder** is for a study that has its own analysis files and a `manifest.json`. It knows
nothing of a thesis. The evidence pack is for a supervisor, and holds answers of people only when the person asks for that.
Both stay as they are.

## Now

**File → Take the study to another computer** makes one file with the ending `.tsmove`. **File → Open a file** opens it
there, and so does dropping it on the window.

**Making it.** The page lists every data file behind the thesis: the ones in its list, the ones behind each result and
behind the numbers from before, and the ones that measurements were put together from. Each has its number of people, its
number of results, and whether it changed or is gone. None is ticked. When one is, the page warns that people's answers go
along, and the button waits until the person says that they know. A file on another computer of the network is read only when
it is ticked. A file that was saved again between the look and the writing is not taken. A file that only gave numbers from
before is listed while it is there, and its absence is not reported, because nothing leans on it now.

What a script printed and what SPSS wrote are results, so they go along as they are. A script can print the rows of the
data, and a log of SPSS names folders. The page says this whenever the thesis holds such a result.

**Opening it.** The person chooses a folder. Everything is compared with the list in the file, the thesis is read and
checked like any other, and then all of it goes into a new folder, the thesis last. Nothing that is there is replaced: a
second opening makes "name (2)". What does not agree with its list leaves nothing behind. Nothing in the file is run. The
thesis that is open stays open until the new one is unpacked, and is saved after that, so what the person writes meanwhile
is in it.

**What the page says there.** Where the study is, which files stayed behind, and whether this computer has the R that the
results were calculated with. Then it offers to calculate the results again and compare, one data file after the other. It
says "the same" only after that. It offers nothing where R does not work, where no data came along, or where the results
follow rules of a newer version of the app.

**The place of a data file.** Whenever a thesis is opened, not only one from such a file, all its data files are looked for:
in their places, and then in the folder of the thesis, by name and by contents. The contents are the ones that the app read
last: an older copy beside the thesis is not taken for the file, although results from before came from it. The ones that
are found there are used from there. The page names every one that is gone. When the person shows where one of them is, the others are looked for in the
same folder. Two kinds are not named: a file on another computer of the network, which the app does not turn to unasked, and
one that only a measurement was taken from, because nothing is calculated from it.

## What is in the file

A ZIP with the thesis, the chosen data files, and `study.json`:

| Part | What it says |
|---|---|
| `format`, `v`, `id`, `app`, `engine` | The kind of the file and its version, an id of its own, the version of the app and of its calculation rules |
| `study` | The name, size and SHA-256 of the thesis |
| `data` | Each data file by name: size and SHA-256, or nothing for one that stayed behind; which data of the thesis it holds, the contents it was read with, and how many results lean on it |
| `results` | For each: its id, the analysis, the time, the versions of the app, the rules and R, the seeds, and the fingerprint of its data |
| `scripts` | For each script of the person: its id and fingerprint, the version of R, its libraries, and the fingerprint of its data |
| `plans` | The id and the fingerprint of each approved plan |

The places of all data files lose their folders, because a folder often carries the name of its owner. Text stays as it is:
what a script holds or printed, and what SPSS wrote. An approved plan is not touched, because its fingerprint is made from
its text; a plan names no place. The form of a saved thesis did not change.

## Checked

`study_pack_tests.rs`: arriving whole, names in Arabic and two files with one name, what stays behind, a second opening, a
file that changed or went, a pack that was changed, cut off or made to harm (names that lead out of the folder, names of
devices, links, sizes that are not true, too many files, a list or a register without end), and a newer version.
`e2e/another_computer.py` plays four computers with the real app: three results from three files are calculated again on the
second one and are the same to the last digit; the same pack once more; a damaged one; a thesis whose files are missing or
lie beside it; an older copy beside it; both languages. `useTheses.test.tsx` and `studyMove.test.ts` have the rest: writing
while a study is unpacked, opening another thesis while files are looked for, and results that this version cannot read.

## Limits

- Settings of the app, the key of the assistant and the steps under **Go back in time** stay on the first computer. The page
  says so.
- A place that stands inside a script of the person, in what it printed or in a log of SPSS stays as it is, and so do answers
  that a script printed.
- The file is not encrypted. The page says to keep it off shared computers and to delete it from the memory stick.
- 100 MB for each file, 1 GB together, 200 files. The list has at most 20 MB and 100,000 parts; a study that needs more is
  not written.
- The same numbers are promised for nobody: another R or another system can differ in the last digits. The page compares.
- The steps through the windows of Windows for choosing a file and a folder are NOT RUN by hand. The core is tested on
  Windows by GitHub.
- The person's own libraries of R are named in the list and not taken along.

## Left out on purpose

- **Quarto, R Markdown, Zotero.** Nobody showed a step of their work that needs them. The evidence pack already gives scripts
  that run without the app, and the chapter is saved in Word. To be taken up when such a step is shown.
- Copies that keep two computers alike by themselves: this is one move at a time, and the thesis stays the person's file.
