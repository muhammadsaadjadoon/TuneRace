# Data

The three samples are in `backend/samples`. `scripts/prepare_data.py` builds them.

| File | Rows | Target | Source |
|---|---:|---|---|
| `houses.parquet` | 20,640 | `price_thousand`, a number | California housing, from the 1990 US census. R. K. Pace, R. Barry (1997), *Sparse Spatial Autoregressions*. The version with the column `ocean_proximity` is from [A. Géron's book](https://github.com/ageron/handson-ml). |
| `refunds.parquet` | 24,000 | `money_back`, yes or no | [Consumer Complaint Database](https://www.consumerfinance.gov/data-research/consumer-complaints/), Consumer Financial Protection Bureau. A random sample. |
| `deposits.parquet` | 16,000 | `subscribed`, yes or no | [Bank Marketing](https://archive.ics.uci.edu/dataset/222/bank+marketing), UCI Machine Learning Repository, CC BY 4.0. A random sample. |

**Houses.** Prices above 500,000 dollars were cut off at this value in the original data.

**Refunds.** `company_cases_30d` and `company_refund_rate` use only complaints from before the day of the case. The newest quarter of the rows is the final test.

**Deposits.** The length of the call (`duration`) was removed, because it is only known when the call is over. Please cite: S. Moro, P. Cortez, P. Rita (2014), *A Data-Driven Approach to Predict the Success of Bank Telemarketing*, Decision Support Systems 62.
