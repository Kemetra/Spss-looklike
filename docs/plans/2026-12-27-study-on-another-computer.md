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
second opening makes "name (2)". What does not agree with its list leaves nothing behind. Nothing in the file is run. A
window in front of the page says what is going on until the study is there, so nothing can be written into the open thesis
and lost. What was still being typed is saved with that thesis before the new one opens. While a study is written or
unpacked, the first press on the X of the app does nothing, because it would leave half a file behind.

**What the page says there.** Where the study is, which files stayed behind, and whether this computer has the R that the
results were calculated with. Then it offers to calculate the results again and compare, one data file after the other. It
says "the same" only after that. It offers nothing where R does not work, where no data came along, or where the results
follow rules of a newer version of the app.

**The place of a data file.** Whenever a thesis is opened, not only one from such a file, all its data files are looked for:
in their places, and then in the folder of the thesis, by name and by contents. The contents are the ones that the app read
last: an older copy beside the thesis is not taken for the file, although results from before came from it. A file that was
only saved again, as Excel does, has other bytes and the same tables, and it is the same file. The ones that are found are
used from there. When the person shows where one of them is, the others are looked for in the same folder. Of an Excel file
with several tables, the one that is open is compared first. When it is the same, the file is used, and the page says of
the results from another table that changed that they are from older data.

A file that stayed behind has only a name in the thesis that arrived, never a place in the new folder. Otherwise whatever is
put there would stand in the place of the file, and the page would offer it as the same file with new answers. Two files with
one name are "answers.csv" and "answers (2).csv" there, and nobody can know which was which. So the number does not count:
all files with that name are looked into, and the contents decide.

A file that the app itself put together from several measurements can stay behind while the measurements come along. Then
**Put them together again** asks where the new file goes. The app writes no file to a place without a folder: such a name would
lead to the folder that the app was started in, over whatever has that name there.

The page names every file that is gone, with its number of people where two have one name, and says when a file with that name
lies there and holds something else. Not named are a file on another computer of the network, which the app does not turn to
unasked (the one that the thesis itself was opened from is no stranger); one that only a measurement was taken from, because
nothing is calculated from it; and the old place of a file that went on in a new one. That is a file of the same name in the
list with the same answers or the same columns. What the page finds out late never takes the place of a failure that it told
of meanwhile, and a choice for another computer that was begun meanwhile gets the new places.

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
what a script holds or printed, and what SPSS wrote. The words of an approved plan are such a text, because its fingerprint
is made from it, and they name no place. A plan that was interrupted keeps beside them where its data are; that place moves
with the others, so the plan goes on there. The form of a saved thesis did not change.

## Checked

`study_pack_tests.rs`: arriving whole, names in Arabic and two files with one name, what stays behind, a second opening, a
file that changed, went, was swapped with another one of its name or was only saved again, a pack that was changed, cut off or made to harm (names that lead out of the folder, names of
devices, links, sizes that are not true, too many files, a list or a register without end), and a newer version.
`e2e/another_computer.py` plays four computers with the real app: three results from three files are calculated again on the
second one and are the same to the last digit; the same pack once more; a damaged one; a thesis whose files are missing or
lie beside it, also under each other's names or with other contents; an older copy beside it; a title that is still being
typed when a study arrives; a file put together from two measurements that stayed behind; both languages. `useTheses.test.tsx` and `studyMove.test.ts` have the rest: opening another thesis
or the data while files are looked for, a thesis that cannot be saved when a study arrives, and results that this version
cannot read.

## Limits

- Settings of the app, the key of the assistant and the steps under **Go back in time** stay on the first computer. The page
  says so.
- A place that stands inside a script of the person, in what it printed or in a log of SPSS stays as it is, and so do answers
  that a script printed.
- The file is not encrypted. The page says to keep it off shared computers and to delete it from the memory stick.
- 100 MB for each file, 1 GB together, 200 files. The list has at most 20 MB and 100,000 parts; a study that needs more is
  not written.
- The same numbers are promised for nobody: another R or another system can differ in the last digits. The page compares.
- A second press on the X closes the app also while a study is written, because a place that no longer answers would hold it
  for ever. An unfinished file with the ending `.tmp` can stay behind then.
- Of files that differ by a number only, 20 in one folder are looked into.
- Two files with one name and the same columns, such as the same questionnaire in two folders, look like one file that went on
  in a new place once the first one was taken out of the list. Its absence is then not named.
- The steps through the windows of Windows for choosing a file and a folder are NOT RUN by hand. The core is tested on
  Windows by GitHub.
- The person's own libraries of R are named in the list and not taken along.

## Left out on purpose

- **Quarto, R Markdown, Zotero.** Nobody showed a step of their work that needs them. The evidence pack already gives scripts
  that run without the app, and the chapter is saved in Word. To be taken up when such a step is shown.
- Copies that keep two computers alike by themselves: this is one move at a time, and the thesis stays the person's file.
