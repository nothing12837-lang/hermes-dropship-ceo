"""
Hermes RareEmber Full-Business Control CLI
Connects terminal/phone Hermes Agent instances to https://www.rareember.shop:
- Real-time active visitors & funnel analytics
- Full business snapshot (P&L, orders, Qikink status, catalog margins)
- Customer support tickets, Customer 360 lookup & returns
- Approval-gated mutations (stage APR-... preview -> approve --confirm)
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def _load_env():
    base = os.path.dirname(os.path.abspath(__file__))
    for name in (".env", os.path.join("storefront", ".env.local")):
        env_path = os.path.join(base, name)
        if not os.path.exists(env_path):
            continue
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line and not line.startswith("#") and "=" in line:
                        k, v = line.split("=", 1)
                        k = k.strip()
                        if k and k not in os.environ:
                            os.environ[k] = v.strip()
        except OSError:
            pass


_load_env()

_raw_site_url = (os.environ.get("RAREEMBER_URL") or os.environ.get("SITE_URL") or "https://www.rareember.shop").strip().rstrip("/")
SITE_URL = "https://www.rareember.shop" if _raw_site_url == "https://rareember.shop" else _raw_site_url
ADMIN_SECRET = os.environ.get("ADMIN_SECRET", "").strip()
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_ALLOWED_USERS", "").split(",")[0].strip()


def _request(path: str, method: str = "GET", body: dict | None = None) -> dict:
    if not ADMIN_SECRET:
        return {"ok": False, "error": "ADMIN_SECRET env variable is required."}

    url = f"{SITE_URL}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {
        "Authorization": f"Bearer {ADMIN_SECRET}",
        "Accept": "application/json",
        "User-Agent": "Hermes-RareEmber-CLI/2.0",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = {"error": raw}
        return {"ok": False, "httpStatus": e.code, **parsed}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def _mcp_call(tool_name: str, arguments: dict | None = None) -> dict:
    rpc_body = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": tool_name, "arguments": arguments or {}},
    }
    res = _request("/api/mcp", method="POST", body=rpc_body)
    if "result" in res and isinstance(res["result"], dict):
        content = res["result"].get("content") or []
        if content and isinstance(content[0], dict) and content[0].get("text"):
            try:
                return json.loads(content[0]["text"])
            except json.JSONDecodeError:
                return {"ok": not res["result"].get("isError"), "text": content[0]["text"]}
    return res


def send_telegram(text: str) -> dict | None:
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        return {"ok": False, "error": "TELEGRAM_BOT_TOKEN and TELEGRAM_ALLOWED_USERS required."}
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = json.dumps({"chat_id": TELEGRAM_CHAT_ID, "text": text}).encode("utf-8")
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        return {"ok": False, "error": str(e)}


def _print(data: dict):
    print(json.dumps(data, indent=2, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description="Hermes RareEmber Full Business Control CLI")
    sub = parser.add_subparsers(dest="cmd")

    p_vis = sub.add_parser("visitors", help="Live active visitors right now")
    p_vis.add_argument("--minutes", type=int, default=30)

    p_fun = sub.add_parser("funnel", help="Visitor conversion funnel & traffic sources")
    p_fun.add_argument("--days", type=int, default=7)

    p_sum = sub.add_parser("summary", aliases=["status"], help="Full business snapshot")
    p_sum.add_argument("--days", type=int, default=30)

    p_ord = sub.add_parser("orders", help="List orders with Qikink/P&L state")
    p_ord.add_argument("--limit", type=int, default=20)
    p_ord.add_argument("--status", type=str, default=None)
    p_ord.add_argument("--sync", action="store_true")

    p_cust = sub.add_parser("customer", help="Customer 360 lookup (email/phone/orderId)")
    p_cust.add_argument("query", type=str)

    sub.add_parser("tickets", help="List support tickets & B2B leads")
    sub.add_parser("returns", help="List return/exchange/store-credit claims")

    p_inb = sub.add_parser("inbox", help="List support@rareember.shop inbox emails")
    p_inb.add_argument("--folder", default="INBOX")
    p_inb.add_argument("--limit", type=int, default=15)
    p_inb.add_argument("--unread", action="store_true")

    p_rdm = sub.add_parser("read-email", help="Read full email body by UID")
    p_rdm.add_argument("uid", type=int)
    p_rdm.add_argument("--folder", default="INBOX")

    p_prod = sub.add_parser("products", help="List catalog drops & margins")
    p_prod.add_argument("--status", choices=["active", "paused", "all"], default="active")
    p_prod.add_argument("--search", type=str, default=None)

    sub.add_parser("approvals", help="List pending APR-... approvals & history")

    p_ful = sub.add_parser("fulfill", help="Stage Qikink fulfillment (requires approval)")
    p_ful.add_argument("order_id", type=str)
    p_ful.add_argument("--force", action="store_true")

    p_rep = sub.add_parser("reply-ticket", help="Stage customer support email reply (requires approval)")
    p_rep.add_argument("--ticket-id", required=True)
    p_rep.add_argument("--message", required=True)
    p_rep.add_argument("--email", default=None)
    p_rep.add_argument("--subject", default=None)
    p_rep.add_argument("--keep-open", action="store_true")

    p_stg = sub.add_parser("stage", help="Stage any important action as APR-... preview")
    p_stg.add_argument("action", choices=[
        "fulfill_qikink_order",
        "update_order_status",
        "send_support_reply",
        "reply_inbox_email",
        "release_return_action",
        "update_product",
        "run_daily_retention",
        "delete_record",
    ])
    p_stg.add_argument("json_args", type=str, nargs="?", default="{}")

    p_app = sub.add_parser("approve", help="Execute a staged APR-... action after founder approval")
    p_app.add_argument("approval_id", type=str)
    p_app.add_argument("--confirm", action="store_true", help="Required flag confirming founder approval")

    p_rej = sub.add_parser("reject", help="Reject a staged APR-... action")
    p_rej.add_argument("approval_id", type=str)
    p_rej.add_argument("--reason", default="Rejected by founder")

    p_not = sub.add_parser("notify", help="Send a founder Telegram message")
    p_not.add_argument("message", nargs="+")

    args = parser.parse_args()
    if not args.cmd:
        parser.print_help()
        return

    if args.cmd == "visitors":
        _print(_mcp_call("get_realtime_visitors", {"minutes": args.minutes}))
    elif args.cmd == "funnel":
        _print(_mcp_call("get_visitor_funnel", {"days": args.days}))
    elif args.cmd in ("summary", "status"):
        _print(_mcp_call("get_business_summary", {"days": args.days}))
    elif args.cmd == "orders":
        payload = {"limit": args.limit, "syncQikink": args.sync}
        if args.status:
            payload["status"] = args.status
        _print(_mcp_call("list_orders", payload))
    elif args.cmd == "customer":
        _print(_mcp_call("lookup_customer", {"query": args.query}))
    elif args.cmd == "tickets":
        _print(_mcp_call("list_support_tickets"))
    elif args.cmd == "returns":
        _print(_mcp_call("list_returns"))
    elif args.cmd == "inbox":
        _print(_mcp_call("list_inbox_emails", {"folder": args.folder, "limit": args.limit, "unseenOnly": args.unread}))
    elif args.cmd == "read-email":
        _print(_mcp_call("read_inbox_email", {"uid": args.uid, "folder": args.folder}))
    elif args.cmd == "products":
        payload = {"status": args.status}
        if args.search:
            payload["search"] = args.search
        _print(_mcp_call("list_products", payload))
    elif args.cmd == "approvals":
        _print(_mcp_call("list_pending_approvals"))
    elif args.cmd == "fulfill":
        _print(_mcp_call("fulfill_qikink_order", {"orderId": args.order_id, "force": args.force}))
    elif args.cmd == "reply-ticket":
        payload = {
            "ticketId": args.ticket_id,
            "message": args.message,
            "markResolved": not args.keep_open,
        }
        if args.email:
            payload["toEmail"] = args.email
        if args.subject:
            payload["subject"] = args.subject
        _print(_mcp_call("send_support_reply", payload))
    elif args.cmd == "stage":
        parsed_args = json.loads(args.json_args)
        _print(_mcp_call(args.action, parsed_args))
    elif args.cmd == "approve":
        if not args.confirm:
            _print({"ok": False, "error": "Pass --confirm ONLY after Ajay explicitly approves this APR ID."})
            sys.exit(2)
        _print(_mcp_call("approve_and_execute", {"approvalId": args.approval_id, "founderApproved": True}))
    elif args.cmd == "reject":
        _print(_mcp_call("reject_pending_action", {"approvalId": args.approval_id, "reason": args.reason}))
    elif args.cmd == "notify":
        _print(send_telegram(" ".join(args.message)) or {"ok": False})


if __name__ == "__main__":
    main()
