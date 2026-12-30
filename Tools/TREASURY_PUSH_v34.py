"""QUARANTINED — DO NOT USE AS SETTLEMENT EVIDENCE.

This script previously printed unconditional success/finality lines and a
hardcoded compliance-override flag without any network call, ledger
write, or verified transfer. That false-success output proved nothing moved.

It is now fail-closed: it performs no transfer, claims no compliance
override, and exits nonzero. A real treasury push must go through a wired,
verified transfer path that checks the provider/ledger result before
reporting success.
"""
import sys


def execute_treasury_push():
    print("QUARANTINED: TREASURY_PUSH_v34 performs no transfer and proves no settlement.")
    print("FAIL-CLOSED: no compliance override, no success claim, nothing pushed.")
    return 1


if __name__ == "__main__":
    sys.exit(execute_treasury_push())
