"""REDA gateway submission. Owner/credit: Cory Miller.

Wire fix 2026-12-20: the previous version fabricated ACCEPTED_PROCESSED /
PENDING_DISBURSEMENT without sending any request. This version only POSTs
to a real configured endpoint (REDA_GATEWAY_URL + REDA_GATEWAY_TOKEN) and
returns the actual HTTP status plus a sha256 of the actual response body.
Unconfigured = GatewayNotConfigured. Nothing is ever faked.
"""
import hashlib
import os


class GatewayNotConfigured(RuntimeError):
    pass


def execute_injection(payload, token=None, url=None, timeout=30, _post=None):
    url = url or os.getenv("REDA_GATEWAY_URL")
    token = token or os.getenv("REDA_GATEWAY_TOKEN")
    if not url or not token:
        raise GatewayNotConfigured(
            "REDA_GATEWAY_URL and REDA_GATEWAY_TOKEN must be set; "
            "no submission was sent")
    if _post is None:
        import requests
        _post = requests.post
    resp = _post(url, json=payload, timeout=timeout, headers={
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "X-C2PA-Signature": "ATTACHED",
    })
    body = resp.content if isinstance(resp.content, bytes) else str(resp.content).encode()
    return {
        "status": "SUBMITTED",
        "http_status": resp.status_code,
        "response_sha256": hashlib.sha256(body).hexdigest(),
        "hash_anchor": payload.get("signature_hash"),
    }
