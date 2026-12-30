"""REDA pipeline. Owner/credit: Cory Miller.

Wire fix 2026-12-20: inputs from args/env (no hardcoded income/protocol),
signature actually verified via ledger_engine.verify_signature, dry-run by
default, real submission only with --submit and a configured gateway.
"""
import argparse
import json
import os
import sys

from gateway_injection import GatewayNotConfigured, execute_injection
from ledger_engine import verify_signature
from ssa_submission import build_submission


def run_pipeline(income, cola, protocol_id, submit=False):
    submission = build_submission(income, cola, protocol_id)
    unsigned = {k: v for k, v in submission.items() if k != "signature_hash"}
    verified = verify_signature(unsigned, submission["signature_hash"])
    print(f"[*] signature verified: {verified}")
    print(json.dumps(submission, indent=2))
    if not verified:
        return {"status": "SIGNATURE_MISMATCH", "submitted": False}
    if not submit:
        print("[*] dry-run: nothing submitted (pass --submit to send)")
        return {"status": "DRY_RUN", "submitted": False,
                "signature_hash": submission["signature_hash"]}
    try:
        response = execute_injection(submission)
    except GatewayNotConfigured as exc:
        print(f"[!] {exc}")
        return {"status": "GATEWAY_NOT_CONFIGURED", "submitted": False}
    print(json.dumps(response, indent=2))
    return response


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--income", type=float,
                   default=float(os.getenv("REDA_MONTHLY_INCOME", "0")) or None)
    p.add_argument("--cola", type=float,
                   default=float(os.getenv("REDA_COLA", "0")) or None)
    p.add_argument("--protocol-id",
                   default=os.getenv("REDA_PROTOCOL_ID"))
    p.add_argument("--submit", action="store_true",
                   help="actually POST to REDA_GATEWAY_URL (default dry-run)")
    args = p.parse_args(argv)
    missing = [n for n, v in (("--income/REDA_MONTHLY_INCOME", args.income),
                              ("--cola/REDA_COLA", args.cola),
                              ("--protocol-id/REDA_PROTOCOL_ID",
                               args.protocol_id)) if v is None]
    if missing:
        print("missing inputs:", ", ".join(missing))
        return 2
    result = run_pipeline(args.income, args.cola, args.protocol_id,
                          submit=args.submit)
    return 0 if result["status"] in ("DRY_RUN", "SUBMITTED") else 1


if __name__ == "__main__":
    sys.exit(main())
