# Hyperparameter search efficiency

Lab problem 14: tune a complex model under limited compute. Compare grid search, random search and Bayesian optimization. Measure convergence efficiency. Recommend a production strategy.

| Task | Where |
|---|---|
| Three searches compared | Sections 1 to 3 |
| Convergence efficiency | Section 4 |
| Production strategy | Section 7 |

## 1. The races

| Data | Rows | Target | Measure | Final test |
|---|---:|---|---|---|
| House prices | 20,640 | a number | RMSE | random 25% |
| Deposits | 16,000 | yes or no | Log loss | random 25% |
| Refunds | 24,000 | yes or no | Log loss | newest 25% |

All data are real. Sources are in [data/README.md](../data/README.md). Three models were tuned on each: boosted trees (5 settings), random forest (4) and a neural network (4).

**Limited compute:** every search may run 24 trials. One trial trains on 4,000 rows with three folds and uses one core.

**Fairness:**

- All searches see the same rows and folds.
- Random and Bayesian search run six times. A Bayesian run starts with the same settings as the random run with the same number, so only its later choices make a difference.
- The order of grid and random trials is luck. Their curves are the exact average over every possible order, not one lucky draw.
- The final test is used once, for the winners and for the usual settings.

## 2. The searches

- **Grid search.** As many levels as fit into 24 trials, first for the settings that are usually most important. For boosted trees: learning rate 3, number of trees 2, leaves per tree 2, rows per leaf 2, L2 penalty 1. A setting with one level keeps its usual value.
- **Random search.** Every setting is drawn from its whole range, on a log scale where that is usual.
- **Bayesian optimization.** A Gaussian process with a Matérn 5/2 kernel learns the loss from all earlier trials. The next trial is the place with the largest expected improvement. It starts with six or seven random trials. Written from scratch in `backend/tunerace/engine/search.py`.

## 3. Results after 24 trials

Share of the possible gain. 0% is the median random trial, 100% the best of all trials in the race.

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

The losses behind it (mean of three folds, smaller is better), and the computing time of one run:

| Problem | Model | Measure | Grid | Random | Bayesian | Time of one run: grid | random | Bayesian |
|---|---|---|---:|---:|---:|---:|---:|---:|
| House prices | Boosted trees | RMSE | 51.18 | 51.38 | 50.92 | 19 s | 18 s | 45 s |
| House prices | Random forest | RMSE | 55.05 | 55.43 | 53.82 | 10 s | 9 s | 21 s |
| House prices | Neural network | RMSE | 57.86 | 57.74 | 57.16 | 10 s | 10 s | 16 s |
| Deposits | Boosted trees | Log loss | 0.2625 | 0.2622 | 0.2622 | 24 s | 24 s | 21 s |
| Deposits | Random forest | Log loss | 0.2621 | 0.2616 | 0.2607 | 12 s | 11 s | 12 s |
| Deposits | Neural network | Log loss | 0.2654 | 0.2665 | 0.2655 | 15 s | 15 s | 18 s |
| Refunds | Boosted trees | Log loss | 0.2149 | 0.2163 | 0.2143 | 41 s | 39 s | 36 s |
| Refunds | Random forest | Log loss | 0.2199 | 0.2191 | 0.2197 | 11 s | 10 s | 11 s |
| Refunds | Neural network | Log loss | 0.2257 | 0.2263 | 0.2242 | 13 s | 13 s | 17 s |

In 4 races (house prices with boosted trees, house prices with random forest, house prices with neural network, deposits with neural network), all 144 random trials together did not reach the average Bayesian result after 24 trials.

## 4. Convergence efficiency

Number of trials until 80% and 90% of the possible gain are reached on average, and the efficiency: the average height of the curve over all 24 steps.

| Problem | Model | Grid: 80% / 90% | Random: 80% / 90% | Bayesian: 80% / 90% | Efficiency: grid | random | Bayesian |
|---|---|---:|---:|---:|---:|---:|---:|
| House prices | Boosted trees | 6 / 18 | 8 / 23 | 8 / 17 | 81% | 77% | 79% |
| House prices | Random forest | 9 / no | 13 / no | 8 / 12 | 77% | 72% | 78% |
| House prices | Neural network | 9 / no | 10 / no | 5 / 10 | 76% | 73% | 84% |
| Deposits | Boosted trees | 10 / no | 11 / no | 10 / no | 73% | 73% | 76% |
| Deposits | Random forest | no / no | no / no | 22 / no | 60% | 58% | 60% |
| Deposits | Neural network | 5 / 13 | 9 / no | 7 / 11 | 83% | 74% | 79% |
| Refunds | Boosted trees | 11 / 18 | 11 / no | 12 / 16 | 73% | 73% | 76% |
| Refunds | Random forest | 24 / no | 13 / no | 20 / no | 68% | 72% | 69% |
| Refunds | Neural network | 4 / 7 | 7 / 15 | 6 / 6 | 85% | 79% | 81% |
| **Average** | | | | | **75%** | **73%** | **76%** |

- **On average, the three are close.** The Bayesian search is at 76%, the grid at 75%, random search at 73%.
- **The advantage comes late.** After 12 trials, a Bayesian run beat a random search of the same size in 64% of all pairings, after 24 trials in 75%.
- **The grid is better than its reputation here**, because its few levels were placed on the important settings first, and because most settings have a wide good area. It cannot continue, though: the next finer grid needs many more trials.

## 5. Trials are not seconds

Choosing the next trial cost at most 6% of the time of a Bayesian run. But the Bayesian search goes where the results are good, and these settings can be slow. For boosted trees on the house prices it preferred many trees, and one run took 2.5 times as long as a random one. When trials differ much in time, compare the searches by time. The app can do both.

## 6. Did tuning pay?

Winner and usual settings of scikit-learn, both trained on all training rows, measured once on the final test:

| Problem | Model | Usual settings | Winner | Improvement (95% range) | |
|---|---|---:|---:|---:|---|
| House prices | Boosted trees | 47.46 | 47.01 | +0.44 (+0.13 to +0.74) | better |
| House prices | Random forest | 49.44 | 47.99 | +1.46 (+0.91 to +2.00) | better |
| House prices | Neural network | 58.49 | 56.77 | +1.72 (+0.51 to +2.89) | better |
| Deposits | Boosted trees | 0.2687 | 0.2647 | +0.0039 (−0.0015 to +0.0091) | could be luck |
| Deposits | Random forest | 0.3756 | 0.2657 | +0.1099 (+0.0762 to +0.1479) | better |
| Deposits | Neural network | 0.2687 | 0.2698 | −0.0011 (−0.0044 to +0.0024) | could be luck |
| Refunds | Boosted trees | 0.3173 | 0.3064 | +0.0110 (+0.0063 to +0.0160) | better |
| Refunds | Random forest | 0.3583 | 0.3046 | +0.0537 (+0.0352 to +0.0749) | better |
| Refunds | Neural network | 0.3049 | 0.3063 | −0.0014 (−0.0064 to +0.0040) | could be luck |

The winner was clearly better in 6 of 9 races. The random forest gained most, because its usual settings let every tree grow until it knows its rows by heart, and this ruins the log loss (0.3756 to 0.2657 on the deposits). For the neural network on both bank data sets, the usual settings were as good.

## 7. Production strategy

1. **Measure the usual settings first**, on a final test that no search may touch. If tuning cannot beat them, stop.
2. **Start with 10 to 20 random trials, in parallel.** They are cheap, cannot get stuck, and show if the ranges make sense. Up to this point, the Bayesian search had hardly an advantage.
3. **Continue with Bayesian optimization** when one trial is expensive and only a few can run at once. It uses the random trials as its start. In our races, this is where it pulled away.
4. **Stay with random search** when many computers are free, or when the results are noisy. On the refunds, whose newest rows differ from the older ones, random search was the best for the random forest.
5. **Use a grid only for one or two settings**, or to draw a map for people.
6. **Agree on an end before the start**, such as 50 trials or ten in a row without progress.
7. **Look at the edges.** When the winner sits at the end of a range, widen it.

The page Production plan turns this into numbers: it reads from the trials of a race what each search would reach with a given time and number of computers. Parallel Bayesian search is counted as separate runs, because that is what was measured.

## 8. Limits

- Six runs for each race. Differences of a few percentage points between two searches can be luck.
- The results are for 24 trials and four or five settings. With more settings, grids get worse quickly.
- Trials used 4,000 rows, the final models 12,000 to 18,000. Settings that suit few rows need not suit many.
- 100% means the best of this race, not the best possible.

## 9. Repeat it

```bash
cd backend
python ../scripts/make_results.py
```

This takes about 40 minutes on two cores. The seconds will differ, the losses will not.

## Sources

- J. Bergstra, Y. Bengio (2012). Random Search for Hyper-Parameter Optimization. JMLR 13.
- D. R. Jones, M. Schonlau, W. J. Welch (1998). Efficient Global Optimization of Expensive Black-Box Functions. Journal of Global Optimization 13.
- J. Snoek, H. Larochelle, R. P. Adams (2012). Practical Bayesian Optimization of Machine Learning Algorithms. NeurIPS.
- C. E. Rasmussen, C. K. I. Williams (2006). Gaussian Processes for Machine Learning. MIT Press.

© 2027 Muhammad Saad Jadoon. All rights reserved.
