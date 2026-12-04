# Boxer walkthrough script

This script is for sessions that use the original Boxer (pinned release, see [`README.md`](README.md))
as a reference system on our two datasets. It has three parts:

- **Part A: Facilitator setup.** Done before the participant sits down.
- **Part B: Participant sheet.** The only part a participant should see. Print it or show it on its own.
- **Part C: Researcher notes.** Expected results, things to watch for, and how to recheck the numbers. **Do not show Part C to participants.**

The tasks practise *how to use Boxer* on our data. They do not ask participants to compare Boxer
with our dashboard, and nothing in Parts A or B describes how either dataset was built.

---

## Part A: Facilitator setup (before each session)

1. **Start Boxer.** From the repository root, run `python3 tools/boxer/serve_boxer.py`. The first time on a machine, run `python3 tools/boxer/setup_boxer.py` before it. If it reports that Boxer is already running, that is fine.
2. **Open Boxer in a fresh tab** at `http://127.0.0.1:8765/`, either directly or with **Open Boxer ↗** in the dashboard. Use exactly this address, not `localhost`, so that the data URLs match.
   - If an alert says *"Dataset load failed … CORS extension"*, click **OK**. Boxer could not fetch its built-in example dataset (no internet). Nothing needs to be installed.
3. **Load the first dataset.** Fashion-MNIST is the usual start; MNIST can be loaded the same way.
   1. Click the round **+** button at the top left.
   2. Paste `http://127.0.0.1:8765/data/fmnist_natural/` into **Enter Custom Dataset URL**.
   3. Click **Load**.
   4. Press Escape if the dialog stays open.
4. **Hide Boxer's automatic baselines.** In the top bar, open **Excluded classifiers** and pick *Oracle*, *Majority Classifier* and *Random Classifier*. Only `ModelA_CNN` and `ModelB_MLP` should remain in Performance (Overall). The exclusion survives loading the other dataset in the same tab, but not a page reload.
5. **Open the views used in the tasks.** From **Views**, add **Instance List** and **Focus Item**. Keep **Performance (Overall)**, the **Feature Histogram** (showing recorded classes) and the **Selection History** sidebar visible.
6. **Neutral starting state.**
   - Focus Item set to **All**.
   - Feature Histogram on its default class distribution.
   - Instance List sorted by **none**.
   - The Selection History holds no user selections. If anything was clicked during setup: set Focus Item to **All** first, then click **Clear both** and **Reset history**.
   - No selection is highlighted.
7. **Check the network.** Without internet, Boxer still works, but some icons show as words and some radio buttons disappear. Test this before a session in a new room.

Hand the participant **Part B** only.

---

## Part B: Participant sheet

### How Boxer works (read first)

- **Selections.** Clicking a part of a view (a bar, a segment, a histogram bin) creates a *selection*: a set of instances. Every selection is added to the **Selection History** on the left, with its size.
- **First and second selection.** In the Selection History:
  - **left-click** a row to make it the *first* selection (cyan);
  - **right-click** a row to make it the *second* selection (pink).

  The two round buttons under *Current selections* show which rows are first and second. Hovering over either button also lets you choose its selection from a list.
- **Operations** combine the first and second selection into a new selection:
  - **∪** union: in either selection.
  - **∩** intersection: in both.
  - **−** difference: in the **first** selection but **not** in the second. The order matters: swapping first and second gives a different result.
  - **⊕** symmetric difference: in exactly one of the two.
- **Ids.** Boxer's **Id** column is a row number (0 to 9,999). Each image also has a stable **sample_id** (for example `fmnist-test-00040`), shown as a feature. **When you write an instance down, use its sample_id.**
- **Clearing.** **Clear both** unsets the first and second selection. **Reset history** removes all selections.

Write your answers in the blanks. There are no trick questions; say aloud what you are looking at as you go.

### Tasks

1. **Load Fashion-MNIST.** Using the **+** button, load `http://127.0.0.1:8765/data/fmnist_natural/`. How many classes and classifiers does Boxer show? ______
2. **Load MNIST.** Load `http://127.0.0.1:8765/data/mnist_diagnostic/` the same way, look at the overview, then load Fashion-MNIST again for tasks 3–11. What changed in the views? ______
   *(Your facilitator may ask you to repeat tasks 3–11 on MNIST.)*
3. **Model A's mistakes.** In **Performance (Overall)**, select the instances that `ModelA_CNN` classifies **incorrectly**. How many are there? ______
4. **Model B's mistakes.** Do the same for `ModelB_MLP`. How many? ______
5. **Intersection.** Make Model A's mistakes the first selection and Model B's mistakes the second, then apply **∩**. What does the result contain, and how many instances? ______
6. **Difference.** With the same first and second selections, apply **−**. Describe the result in words, then swap the first and second selection and apply **−** again. What changed? ______ / ______
7. **Union.** Apply **∪** to the two mistake selections. How many instances is *at least one* model wrong on? ______
8. **One recorded class.** In the Feature Histogram, click the bar for the class your facilitator names (______). Then restrict one of the earlier results to that class. How many instances remain? ______
9. **Confidence.** In the Feature Histogram, switch the **Numeric** menu to `confidence_A`. Select the highest-confidence bin and combine it with Model A's mistakes. How many of Model A's mistakes fall in that bin? What does `confidence_A` measure? ______
10. **Find one instance.** Among the *Bag* images that **both** models get wrong, find the instance with sample_id `fmnist-test-01300`. What did each model predict, and with what confidence? ______
11. **Look at the image.** Show that instance (or any instance from your last selection) in **Focus Item**, and use **Next** to step through a few more. What do you notice about the images? ______
12. **Clean up.** Set Focus Item to **All**, then use **Clear both** and **Reset history**, so that no selections remain. ______

---

## Part C: Researcher notes (do not show participants)

### Expected results

The numbers are computed from the frozen exports, and Boxer reproduces them through its own UI
(`python3 tools/boxer/validate_boxer.py --browser`, 37/37 checks). Sizes are as shown in the
Selection History. "A wrong" means `ModelA_CNN` ≠ actual.

| Task | What to do in Boxer | Fashion-MNIST | MNIST |
|---|---|---|---|
| 1–2 | Load via + → Enter Custom Dataset URL | 10 classes, 2 classifiers (5 with baselines) | 10 classes (`0`–`9`), 2 classifiers |
| 3 | Performance (Overall): click A's *misclassified* (light orange) segment or its circle handle | **984** | **116** |
| 4 | Same for B | **1,095** | **388** |
| 5 | first = A wrong, second = B wrong, **∩** → both wrong | **631** | **57** |
| 6 | **−** with first = A wrong, second = B wrong → A wrong, B right ("only B correct") | **353** | **59** |
| 6 | swapped: first = B wrong, second = A wrong → B wrong, A right ("only A correct") | **464** | **331** |
| 7 | **∪** → at least one wrong | **1,448** | **447** |
| (extra) | **⊕** → exactly one wrong | **817** | **390** |
| 8 | class bar alone (suggested: *Shirt* / `7`) | Shirt **1,000** | 7 **1,028** |
| 8 | class ∩ A wrong | 375 | 47 |
| 8 | class ∩ both wrong | 231 | 16 |
| 8 | (class ∩ A wrong) − B wrong | 144 | **31** |
| 9 | Numeric → `confidence_A`, click the top bin | bin [0.90, 1.00]: **7,163** | bin [0.95, 1.00]: **9,552** |
| 9 | top bin ∩ A wrong | **104** | **21** |
| 10 | Bag class bar ∩ (A wrong ∩ B wrong) gives 16 instances; Instance List sort by selection **first**; read the `sample_id` column (row `Id` 1300) | `fmnist-test-01300`: actual Bag; A Sandal (0.7725); B Sandal (0.9995) | n/a |
| 11 | Focus Item → **Selection 1**, then Next; the image matches `test_index` | 28×28 image shown | 28×28 image shown |
| 12 | Focus Item → All, **Clear both**, **Reset history** | only the initial history entry remains | same |

Notes on the table:

- **MNIST class `7`, (class ∩ A wrong) − B wrong = 31.** This is the diagnostic query for MNIST. Do not explain to participants why this class is suggested; let them choose what to explore. For Fashion-MNIST, any class works for task 8; *Shirt* gives non-trivial numbers.
- **Confidence bins.** Boxer's histogram bins are 0.1 wide for Fashion-MNIST and 0.05 wide for MNIST in the default setting (the *Preferred number of bins* slider changes this). The top bin includes 1.0. Its lower edge is computed in floating point (0.9000000000000001), so the 2 Fashion-MNIST records with `confidence_A` exactly 0.9 fall into the bin below: 7,163 instead of the 7,165 records with `confidence_A ≥ 0.9`. On MNIST, 1 record at exactly 0.95 does the same: 9,552 versus 9,553. `confidence_A` is Model A's score for *its own predicted class*. It is not calibrated, and it is not the probability of the correct class.
- **Task 10 alternatives.** Boxer has no search. Expected strategies: narrow the selection, then sort the Instance List by selection; or use the fact that row `Id` equals the number in `sample_id`, since rows are in record order. Both are fine; note which one the participant finds.

### What to watch for

- **Direction of −.** Participants often expect "A − B" to mean "where A is worse than B". Note whether they check which row is first (cyan) and which is second (pink).
- **Selections made in views.** A plain click in a view creates a new selection. Shift-click merges with the previous selection (Boxer's intersection mode, on by default). Note any confusion between the two.
- **Paging.** The Selection History table shows 10 rows per page. Older selections are on later pages, or choose **All** in its footer.
- **Id vs. sample_id.** Note if a participant reports a row `Id` instead of a `sample_id`.
- **Focus Item alert.** If Focus Item is in *Selection 1* mode when the selection is cleared, Boxer shows a native browser alert, "no selection". Click OK and continue; it does not affect the data. Task 12 asks for **All** first to avoid it.
- **Baselines.** If the page was reloaded, Oracle, Majority and Random come back. Exclude them again (Part A, step 4). Focus Item still lists their predictions even when excluded.
- **Categorical histogram.** `sample_id` and `test_index` appear under **Categorical** in the Feature Histogram. Each has 10,000 distinct values, so that histogram is unreadable and slow. Steer participants back to the class distribution.

### Rechecking

```bash
python3 tools/boxer/validate_boxer.py                                # data and set counts vs. the frozen JSON
python3 tools/boxer/validate_boxer.py --browser --screenshots /tmp/boxer-check   # the same counts read back from Boxer's UI
```

Record session notes in `evaluation/sessions/` as usual. Use `sample_id` when referring to instances.
