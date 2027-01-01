"""Builds the three sample files in backend/samples.

python scripts/prepare_data.py complaints.parquet bank-additional-full.csv housing.csv
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path(__file__).resolve().parents[1] / "backend" / "samples"


def refunds(path: str) -> pd.DataFrame:
    """Complaints about banks. Everything here is known on the day the complaint is received."""
    d = pd.read_parquet(path).sample(24_000, random_state=14).sort_values("date_received", kind="stable")
    return pd.DataFrame(
        {
            "received": pd.to_datetime(d.date_received).dt.strftime("%Y-%m-%d"),
            "product": d.product_group.astype(str),
            "sub_product": d.sub_product.astype(object),
            "issue": d.issue.astype(object),
            "company": d.company.astype(str),
            "submitted_via": d.submitted_via.astype(str),
            "state": d.state.astype(object),
            "company_cases_30d": d.company_complaints_30d.astype(int),
            "company_refund_rate": d.company_payout_rate.round(4),
            "older_american": np.where(d.is_older_american, "Yes", "No"),
            "servicemember": np.where(d.is_servicemember, "Yes", "No"),
            "money_back": d.got_money_back.astype(str),
        }
    )


def deposits(path: str) -> pd.DataFrame:
    """Calls of a bank. The length of the call is left out, because it is only known when the call is over."""
    d = pd.read_csv(path, sep=";").drop(columns="duration").sample(16_000, random_state=14)
    d.columns = [c.replace(".", "_") for c in d.columns]
    return d.rename(columns={"y": "subscribed"})


def houses(path: str) -> pd.DataFrame:
    """Districts of California in 1990, with the median price in thousands of dollars."""
    d = pd.read_csv(path)
    d["price_thousand"] = d.pop("median_house_value") / 1000
    return d


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, d in zip(("refunds", "deposits", "houses"), (refunds(sys.argv[1]), deposits(sys.argv[2]), houses(sys.argv[3])), strict=True):
        d.to_parquet(OUT / f"{name}.parquet", index=False, compression="zstd")
        print(name, len(d))
