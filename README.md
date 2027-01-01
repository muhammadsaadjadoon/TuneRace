<p align="center"><img src="frontend/public/logo.svg" width="92" alt=""></p>

<h1 align="center">TuneRace</h1>

<p align="center">A web app in which grid search, random search and Bayesian optimization race on your own data.</p>

<p align="center">
<a href="https://github.com/muhammadsaadjadoon/TuneRace/actions/workflows/ci.yml"><img src="https://github.com/muhammadsaadjadoon/TuneRace/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python">
<img src="https://img.shields.io/badge/FastAPI-Backend-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
<img src="https://img.shields.io/badge/scikit--learn-ML-F7931E?style=flat-square&logo=scikitlearn&logoColor=white" alt="scikit-learn">
<img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React">
<img src="https://img.shields.io/badge/TypeScript-Web%20app-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
</p>

![TuneRace: same model, same rows, same number of trials](docs/screenshots/readme-feature.png)

Every model has settings that must be chosen before the training, such as the learning rate. Trying them out costs time. TuneRace gives three searches the same number of trials on the same rows, shows the race live, and answers three questions: which search was best, what did tuning bring at all, and what should you use in production?

## What came out

Nine races: three data sets, three models, 24 trials for each search, six runs. 0% is a typical random guess, 100% is the best result of all trials in the race.

| Problem | Model | Grid | Random | Bayesian | Bayesian beats random | Random trials needed to match 24 Bayesian ones |
|---|---|---:|---:|---:|---:|---:|
| House prices | Boosted trees | 93% | 90% | **95%** | 84% | more than 144 |
| House prices | Random forest | 90% | 87% | **98%** | 95% | more than 144 |
| House prices | Neural network | 87% | 88% | **96%** | 89% | more than 144 |
| Deposits | Boosted trees | 88% | **90%** | 89% | 57% | 23 |
| Deposits | Random forest | 69% | 73% | **83%** | 70% | 64 |
| Deposits | Neural network | **95%** | 89% | 94% | 83% | more than 144 |
| Refunds | Boosted trees | 94% | 88% | **97%** | 82% | 103 |
| Refunds | Random forest | 80% | **88%** | 82% | 40% | 15 |
| Refunds | Neural network | 95% | 93% | **97%** | 76% | 63 |
| **Average** | | **88%** | **88%** | **93%** | **75%** | |

- **Bayesian optimization ended first in 6 of 9 races**, and beat random search of the same size in 75% of all pairings.
- **It needs time to learn.** After half of the trials it was ahead in only 64% of the pairings. Averaged over the whole way, all three searches are nearly equal.
- **It does not always win.** For the random forest on the refunds, random search was better.
- **It can prefer slow settings.** For boosted trees on the house prices, one Bayesian run took 2.5 times as long as a random one.
- **Tuning does not always pay.** The winner was clearly better than the usual settings of scikit-learn in 6 of 9 races. In the others, the difference could be luck.

All results are in [docs/REPORT.md](docs/REPORT.md).

## Start

You need Python 3.11 or newer. The web part is already built, so Node.js is not needed.

**Windows:** double-click `start_windows.bat`.

**Any system:**

```bash
git clone https://github.com/muhammadsaadjadoon/TuneRace.git
cd TuneRace
python run.py
```

The first start installs the Python packages and takes a few minutes. Then the app opens at http://localhost:8000. You can look around as a guest.

In VS Code, open the folder and press `Ctrl+Shift+B`.

## Tour

### Sign in

![Same model, same rows, same number of trials](docs/screenshots/readme-signin.png)

**Find the best settings for your model, and the best way to search for them.** Or continue as a guest.

### Dashboard

![Three ways to find good settings race on your data](docs/screenshots/readme-dashboard.png)

**A grid, pure chance, and a search that learns.** Start with real data or use your own table.

### Live race

![The race is on, every trial appears the moment it ends](docs/screenshots/readme-live.png)

**Watch all three searches at once.** The line is the best result so far, and lower is better.

### Result

![Bayesian optimization won](docs/screenshots/readme-result.png)

**More than 48 random trials would be needed to match 16 Bayesian ones.** The efficiency table says what each search cost.

### No clear winner

![No search clearly won, luck could explain it](docs/screenshots/readme-noclear.png)

**When luck could explain the lead, TuneRace says so.** Honest answers, not just a winner.

### Search lab

![Find the highest point with 12 tries](docs/screenshots/readme-lab.png)

**Watch a Gaussian process think, step by step.** The thin line is the truth, and the search cannot see it.

### Account

![Profile, password, appearance, API key and your data](docs/screenshots/readme-account.png)

**Keep your work longer than 7 days.** Create an API key and score new rows from your own code.

## The app

| | |
|---|---|
| ![Live race](docs/screenshots/02-live.png) **Live.** Every trial appears the moment it ends. | ![Convergence](docs/screenshots/03-convergence.png) **Convergence.** By trials or by computing time. |
| ![Trials](docs/screenshots/04-trials.png) **Trials.** Every attempt with all its settings. | ![Settings map](docs/screenshots/05-settings-map.png) **Settings map.** Which settings matter, and where they are good. |
| ![Production plan](docs/screenshots/06-plan.png) **Production plan.** Time, cost of a trial, and computers go in, advice comes out. | ![Search lab](docs/screenshots/07-lab.png) **Search lab.** Watch a Gaussian process think, step by step. |
| ![Dashboard](docs/screenshots/08-dashboard.png) **Dashboard.** | ![Dark](docs/screenshots/09-dark.png) **Dark colours.** |

Also inside: the winner scores new rows (file, form or API), a [report](docs/screenshots/10-report.png) to print, a Python script that trains the winner without TuneRace, search with `Ctrl+K`, notifications, and profiles.

## Use your own data

CSV, Excel or Parquet, up to 100 MB, with at least 400 rows. The target can be a number, two outcomes, or up to 12 classes. Choose the model, the measure, and the range of every setting. With a time column, the newest quarter of the rows is the final test.

A quick race has 112 trials at most and takes about one or two minutes on two cores.

## API

Create a key under Account, then:

```python
import requests

r = requests.post(
    "http://localhost:8000/api/v1/races/RACE_ID/score",
    headers={"Authorization": "Bearer YOUR_KEY"},
    json={"rows": [{"column": "value"}]},
)
print(r.json()["results"])
```

## Folders

```text
backend/tunerace/
├── engine/
│   ├── search.py   grid, random, and the Gaussian process, written from scratch
│   ├── space.py    models, their settings and ranges
│   ├── race.py     side by side trials, final test, settings map
│   ├── measure.py  losses, and exact averages over all orders
│   ├── data.py     reads tables, splits them, turns them into numbers
│   └── codegen.py  the Python script to download
├── live.py         the winner scores new rows
├── api.py          accounts, races, public API
└── jobs.py         runs races in the background
backend/samples/    three real data sets (see data/README.md)
frontend/src/       React and TypeScript, charts drawn by hand
scripts/            builds the samples and the numbers of the report
```

```bash
cd backend  && pip install -r requirements-dev.txt && python -m pytest   # 31 tests
cd frontend && npm ci && npm test                                        # 10 tests
python run.py --build                                                    # after changes in frontend/src
```

## Limits

- Three models with four or five settings each. Searches with many more settings can end differently.
- Trials run on a part of large tables, so that a race ends in minutes. Settings that suit a part need not suit the whole.
- The winner is trained on the first 75% of the rows. The last 25% stay a test.

## Author

**Muhammad Saad Jadoon**, University of Haripur
[Portfolio](https://muhammadsaadjadoon.netlify.app) | [LinkedIn](https://www.linkedin.com/in/muhammad-saad-jadoon) | [GitHub](https://github.com/muhammadsaadjadoon)

© 2027 Muhammad Saad Jadoon. All rights reserved. This project is not open source.
