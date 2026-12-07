"""Read-only client financial statements and consolidated invoice data."""
import re
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.auth import require_admin
from lib.db import db
from lib.money import money_float
from lib.season import season_of

router = APIRouter(tags=["client-accounts"])


def _money(value):
    return money_float(value)


def _dt(value):
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=timezone.utc)
    if isinstance(value, str) and value:
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            try:
                return datetime.fromisoformat(value[:10]).replace(tzinfo=timezone.utc)
            except ValueError:
                return None
    return None


def _iso(value):
    dt = _dt(value)
    return dt.isoformat() if dt else None


def _season_for_event(value, fallback_day=""):
    dt = _dt(value)
    if dt:
        return season_of(dt.date().isoformat())
    if fallback_day:
        return season_of(str(fallback_day)[:10])
    return ""


def _period(season="", start="", end=""):
    if season and season != "all":
        match = re.fullmatch(r"(\d{4})-(\d{4})", season)
        if not match or int(match.group(2)) != int(match.group(1)) + 1:
            raise HTTPException(422, "invalid_season")
        return date(int(match.group(1)), 10, 1), date(int(match.group(2)), 10, 1)
    if bool(start) != bool(end):
        raise HTTPException(422, "both_dates_required")
    if start and end:
        try:
            first, last = date.fromisoformat(start), date.fromisoformat(end)
        except ValueError:
            raise HTTPException(422, "invalid_date")
        if last < first:
            raise HTTPException(422, "invalid_date_range")
        return first, last + timedelta(days=1)
    return None, None


def _in_window(value, first, after_last):
    dt = _dt(value)
    if not dt:
        return False
    return (first is None or dt.date() >= first) and (after_last is None or dt.date() < after_last)


def _payment_events(invoice):
    """Use itemized payments when consistent; otherwise use paid_amount once as a legacy aggregate."""
    paid = _money(invoice.get("paid_amount"))
    raw = invoice.get("payments") or []
    parsed = []
    for item in raw:
        amount = _money(item.get("amount"))
        at = _dt(item.get("at"))
        if amount > 0 and at:
            parsed.append({"amount": amount, "at": at, "by": item.get("by", "")})
    itemized = round(sum(p["amount"] for p in parsed), 3)
    if parsed and itemized <= paid:
        events = [{"amount": p["amount"], "at": p["at"], "by": p["by"], "legacy": False} for p in parsed]
        remainder = _money(max(0, paid - itemized))
        if remainder > 0.0005:
            fallback_at = _dt(invoice.get("created_at")) or _dt(invoice.get("day"))
            if fallback_at:
                events.append({"amount": remainder, "at": fallback_at, "by": "", "legacy": True})
        return events
    if paid > 0:
        fallback_at = _dt(invoice.get("created_at")) or _dt(invoice.get("day"))
        if fallback_at:
            return [{"amount": paid, "at": fallback_at, "by": "", "legacy": True}]
    return []



def _cancellation_event(load):
    """Cancellation is informational only; it never creates a debit or refund."""
    if not load.get("cancelled") or not load.get("cancelled_at"):
        return None
    cancel_date = _dt(load.get("cancelled_at"))
    if not cancel_date:
        return None
    return {
        "id": "cancel:" + str(load.get("id", "")), "date": cancel_date.isoformat(),
        "kind": "cancellation", "label": "Annulation " + str(load.get("code", "")),
        "debit": 0.0, "credit": 0.0, "load_code": load.get("code", ""),
        "season": _season_for_event(cancel_date), "informational": True,
        "reason": load.get("cancel_reason", ""),
    }


@router.get("/client-accounts/search")
async def search_client_accounts(q: str = Query(default="", max_length=120), _: dict = Depends(require_admin)):
    """Return legacy pressing clients and buyers with commercial oil-sale invoices."""
    term = q.strip()
    matches = {}

    def add_client(phone_value, name_value="", code_value=None, buyer_id=None):
        phone = str(phone_value or "").strip()
        buyer_id = str(buyer_id or "").strip()
        key = phone or (f"buyer:{buyer_id}" if buyer_id else "")
        if not key:
            return
        entry = matches.setdefault(key, {
            "key": key, "phone": phone, "client_name": str(name_value or ""),
            "codes": set(), "buyer_ids": set(),
        })
        if name_value and (not entry["client_name"] or (buyer_id and not phone)):
            entry["client_name"] = str(name_value)
        if code_value:
            entry["codes"].add(str(code_value))
        if buyer_id:
            entry["buyer_ids"].add(buyer_id)

    if term:
        rx = {"$regex": re.escape(term), "$options": "i"}
        async for load in db.loads.find(
            {"$or": [{"phone": rx}, {"client_name": rx}, {"code": rx}]},
            {"_id": 0, "phone": 1, "client_name": 1, "code": 1},
        ).sort("created_at", -1):
            add_client(load.get("phone"), load.get("client_name"), load.get("code"))

        async for invoice in db.invoices.find(
            {"$or": [{"phone": rx}, {"client_name": rx}, {"load_code": rx}]},
            {"_id": 0, "phone": 1, "client_name": 1, "load_code": 1},
        ):
            add_client(invoice.get("phone"), invoice.get("client_name"), invoice.get("load_code"))

        async for client in db.clients.find(
            {"$or": [{"phone": rx}, {"client_name": rx}]},
            {"_id": 0, "phone": 1, "client_name": 1},
        ).sort("created_at", -1):
            add_client(client.get("phone"), client.get("client_name"))

        async for buyer in db.commercial_buyers.find(
            {"$or": [{"phone": rx}, {"name": rx}, {"contact_name": rx}]},
            {"_id": 0, "id": 1, "phone": 1, "name": 1},
        ).sort("name", 1):
            if await db.commercial_sales_invoices.count_documents({"buyer_id": buyer.get("id")}):
                add_client(buyer.get("phone"), buyer.get("name"), buyer_id=buyer.get("id"))

        # Also find buyers by commercial invoice/sale document number.
        async for invoice in db.commercial_sales_invoices.find(
            {"$or": [{"document_number": rx}, {"sale_document_number": rx}]},
            {"_id": 0, "buyer_id": 1, "document_number": 1, "sale_document_number": 1},
        ):
            buyer_id = invoice.get("buyer_id")
            if not buyer_id:
                continue
            buyer = await db.commercial_buyers.find_one(
                {"id": buyer_id}, {"_id": 0, "id": 1, "phone": 1, "name": 1}
            )
            if buyer:
                add_client(buyer.get("phone"), buyer.get("name"),
                           invoice.get("document_number") or invoice.get("sale_document_number"),
                           buyer_id=buyer_id)
    else:
        # Build the legacy directory from all seasons.
        async for group in db.loads.aggregate([
            {"$match": {"phone": {"$exists": True, "$nin": ["", None]}}},
            {"$sort": {"created_at": -1}},
            {"$group": {
                "_id": "$phone",
                "client_name": {"$first": "$client_name"},
                "codes": {"$addToSet": "$code"},
            }},
            {"$sort": {"client_name": 1, "_id": 1}},
        ]):
            add_client(group.get("_id"), group.get("client_name"))
            matches[str(group["_id"]).strip()]["codes"].update(
                str(code) for code in group.get("codes", []) if code
            )

        async for client in db.clients.find(
            {"phone": {"$exists": True, "$nin": ["", None]}},
            {"_id": 0, "phone": 1, "client_name": 1},
        ).sort("created_at", -1):
            add_client(client.get("phone"), client.get("client_name"))

        async for invoice in db.invoices.find(
            {"phone": {"$exists": True, "$nin": ["", None]}},
            {"_id": 0, "phone": 1, "client_name": 1, "load_code": 1},
        ):
            add_client(invoice.get("phone"), invoice.get("client_name"), invoice.get("load_code"))

        # Only include commercial buyers who actually have an issued sale invoice.
        buyer_ids = await db.commercial_sales_invoices.distinct("buyer_id")
        if buyer_ids:
            async for buyer in db.commercial_buyers.find(
                {"id": {"$in": buyer_ids}},
                {"_id": 0, "id": 1, "phone": 1, "name": 1},
            ).sort("name", 1):
                add_client(buyer.get("phone"), buyer.get("name"), buyer_id=buyer.get("id"))

    return [
        {
            "key": item["key"], "phone": item["phone"],
            "client_name": item["client_name"], "codes": sorted(item["codes"]),
        }
        for item in sorted(matches.values(), key=lambda item: (item["client_name"].casefold(), item["phone"], item["key"]))
    ]


@router.get("/client-accounts/{phone}")
async def client_account_statement(
    phone: str,
    season: str = "all",
    start: str = "",
    end: str = "",
    _: dict = Depends(require_admin),
):
    account_key = phone.strip()
    if not account_key:
        raise HTTPException(422, "phone_required")
    first, after_last = _period(season, start, end)

    # A buyer without a phone is addressed by a stable internal key. Buyers
    # sharing a phone with a legacy client are intentionally consolidated.
    buyer_ids = []
    if account_key.startswith("buyer:"):
        buyer_id = account_key.split(":", 1)[1]
        buyer = await db.commercial_buyers.find_one(
            {"id": buyer_id}, {"_id": 0, "id": 1, "phone": 1, "name": 1}
        )
        buyers = [buyer] if buyer else []
        legacy_phone = ""
    else:
        legacy_phone = account_key
        buyers = await db.commercial_buyers.find(
            {"phone": legacy_phone}, {"_id": 0, "id": 1, "phone": 1, "name": 1}
        ).to_list(1000)
    buyer_ids = [item["id"] for item in buyers if item and item.get("id")]

    loads = await db.loads.find(
        {"phone": legacy_phone}, {"_id": 0}
    ).sort("day", 1).to_list(10000) if legacy_phone else []
    client = await db.clients.find_one(
        {"phone": legacy_phone}, {"_id": 0}
    ) if legacy_phone and not loads else None
    load_by_id = {item.get("id"): item for item in loads if item.get("id")}
    load_ids = list(load_by_id)
    invoice_filter = (
        {"$or": [{"phone": legacy_phone}, {"load_id": {"$in": load_ids}}]}
        if load_ids else {"phone": legacy_phone}
    ) if legacy_phone else {"_id": "__no_legacy_invoice__"}
    invoices = await db.invoices.find(
        invoice_filter, {"_id": 0}
    ).sort("created_at", 1).to_list(10000) if legacy_phone else []
    for invoice in invoices:
        load = load_by_id.get(invoice.get("load_id"))
        if load:
            invoice["_load"] = load

    commercial_invoices = await db.commercial_sales_invoices.find(
        {"buyer_id": {"$in": buyer_ids}}, {"_id": 0}
    ).sort([("sale_date", 1), ("created_at", 1)]).to_list(10000) if buyer_ids else []
    if not loads and not client and not invoices and not commercial_invoices:
        raise HTTPException(404, "client_not_found")

    def load_season(load):
        return str(load.get("season_id") or season_of(str(load.get("day") or "")[:10]))

    def in_scope_load(load):
        if season and season != "all":
            return load_season(load) == season
        return _in_window(load.get("day"), first, after_last)

    def in_scope_sale(invoice):
        sale_date = invoice.get("sale_date") or invoice.get("created_at")
        if season and season != "all":
            return _season_for_event(sale_date) == season
        return _in_window(sale_date, first, after_last)

    global_loads = []
    selected_loads = [item for item in loads if in_scope_load(item)]
    invoice_by_load = {item.get("load_id"): item for item in invoices}
    global_total = global_paid = global_balance = 0.0
    for load in selected_loads:
        invoice = invoice_by_load.get(load.get("id"))
        cancelled = load.get("cancelled") is True
        if invoice:
            total = _money(invoice.get("total"))
            paid = _money(invoice.get("paid_amount"))
            balance = _money(max(0, total - paid))
            global_total += total
            global_paid += paid
            global_balance += balance
        else:
            total = paid = balance = 0.0
        global_loads.append({
            "id": str(load.get("id") or load.get("code") or ""),
            "source_type": "load",
            "day": load.get("day", ""), "code": load.get("code", ""),
            "client_name": load.get("client_name", ""), "olive_kg": _money(load.get("olive_kg")),
            "oil_kg": _money(load.get("oil_kg")), "variety": load.get("variety") or "",
            "invoice_number": invoice.get("number") if invoice else None,
            "total": total, "paid": paid, "balance": balance, "cancelled": cancelled,
            "cancel_reason": load.get("cancel_reason", ""), "cancelled_at": _iso(load.get("cancelled_at")),
            "has_invoice": bool(invoice),
        })

    selected_commercial_invoices = [item for item in commercial_invoices if in_scope_sale(item)]
    for invoice in selected_commercial_invoices:
        total = _money(invoice.get("total_amount_dt"))
        paid = _money(invoice.get("paid_amount_dt"))
        balance = _money(invoice.get("outstanding_amount_dt"))
        global_total += total
        global_paid += paid
        global_balance += balance
        global_loads.append({
            "id": str(invoice.get("id") or invoice.get("document_number") or ""),
            "source_type": "sale",
            "day": str(invoice.get("sale_date") or invoice.get("created_at") or "")[:10],
            "code": invoice.get("sale_document_number") or invoice.get("document_number") or "",
            "client_name": "",
            "olive_kg": 0.0, "oil_kg": _money(invoice.get("quantity_kg")),
            "variety": "Vente d'huile (kg)",
            "invoice_number": invoice.get("document_number"),
            "total": total, "paid": paid, "balance": balance,
            "cancelled": False, "cancel_reason": "", "cancelled_at": None,
            "has_invoice": True,
        })

    # Build a unified financial ledger. A commercial PAY is cash credit, REV
    # restores the receivable, and AVO reduces it. CAP is not added separately:
    # the source AVO is already recorded once, so CAP must not double-count it.
    ledger = []
    for invoice in invoices:
        load = invoice.get("_load") or {}
        inv_date = _dt(invoice.get("created_at")) or _dt(invoice.get("day"))
        if inv_date:
            ledger.append({
                "id": "invoice:" + str(invoice.get("id", invoice.get("number", ""))),
                "date": inv_date.isoformat(), "kind": "invoice",
                "label": "Facture " + str(invoice.get("number", "")),
                "debit": _money(invoice.get("total")), "credit": 0.0,
                "load_code": invoice.get("load_code", ""),
                "season": _season_for_event(inv_date, load.get("day", invoice.get("day", ""))),
                "informational": False,
            })
        for index, payment in enumerate(_payment_events(invoice)):
            pay_date = payment["at"]
            ledger.append({
                "id": f"payment:{invoice.get('id', '')}:{index}", "date": pay_date.isoformat(),
                "kind": "payment", "label": "Paiement facture " + str(invoice.get("number", "")),
                "debit": 0.0, "credit": _money(payment["amount"]), "load_code": invoice.get("load_code", ""),
                "season": _season_for_event(pay_date), "informational": False,
                "legacy_aggregate": payment.get("legacy", False),
            })

    for load in loads:
        cancellation = _cancellation_event(load)
        if cancellation:
            ledger.append(cancellation)

    commercial_invoice_ids = [item.get("id") for item in commercial_invoices if item.get("id")]
    commercial_payments = await db.commercial_sale_payments.find(
        {"invoice_id": {"$in": commercial_invoice_ids}}, {"_id": 0}
    ).sort([("payment_date", 1), ("created_at", 1)]).to_list(20000) if commercial_invoice_ids else []
    commercial_reversals = await db.commercial_payment_reversals.find(
        {"invoice_id": {"$in": commercial_invoice_ids}}, {"_id": 0}
    ).sort([("reversal_date", 1), ("created_at", 1)]).to_list(20000) if commercial_invoice_ids else []
    commercial_credits = await db.commercial_credit_notes.find(
        {"invoice_id": {"$in": commercial_invoice_ids}, "status": "ISSUED"}, {"_id": 0}
    ).sort([("created_at", 1), ("id", 1)]).to_list(20000) if commercial_invoice_ids else []

    invoice_by_id = {item.get("id"): item for item in commercial_invoices}
    for invoice in commercial_invoices:
        inv_date = _dt(invoice.get("sale_date")) or _dt(invoice.get("created_at"))
        if inv_date:
            ledger.append({
                "id": "sale-invoice:" + str(invoice.get("id", "")),
                "date": inv_date.isoformat(), "kind": "invoice",
                "label": "Facture vente " + str(invoice.get("document_number", "")),
                "debit": _money(invoice.get("total_amount_dt")), "credit": 0.0,
                "load_code": invoice.get("sale_document_number", ""),
                "season": _season_for_event(inv_date, invoice.get("sale_date", "")),
                "informational": False,
            })

    for payment in commercial_payments:
        pay_date = _dt(payment.get("payment_date")) or _dt(payment.get("created_at"))
        if pay_date:
            invoice = invoice_by_id.get(payment.get("invoice_id"), {})
            ledger.append({
                "id": "sale-payment:" + str(payment.get("id", "")),
                "date": pay_date.isoformat(), "kind": "payment",
                "label": "Paiement vente " + str(payment.get("document_number", "")),
                "debit": 0.0, "credit": _money(payment.get("amount_dt")),
                "load_code": invoice.get("sale_document_number", ""),
                "season": _season_for_event(pay_date), "informational": False,
            })

    for reversal in commercial_reversals:
        reversal_date = _dt(reversal.get("reversal_date")) or _dt(reversal.get("created_at"))
        if reversal_date:
            invoice = invoice_by_id.get(reversal.get("invoice_id"), {})
            ledger.append({
                "id": "sale-reversal:" + str(reversal.get("id", "")),
                "date": reversal_date.isoformat(), "kind": "payment_reversal",
                "label": "Annulation paiement " + str(reversal.get("document_number", "")),
                "debit": _money(reversal.get("amount_dt")), "credit": 0.0,
                "load_code": invoice.get("sale_document_number", ""),
                "season": _season_for_event(reversal_date), "informational": False,
            })

    for credit_note in commercial_credits:
        credit_date = _dt(credit_note.get("created_at"))
        if credit_date:
            invoice = invoice_by_id.get(credit_note.get("invoice_id"), {})
            ledger.append({
                "id": "sale-credit:" + str(credit_note.get("id", "")),
                "date": credit_date.isoformat(), "kind": "credit_note",
                "label": "Avoir " + str(credit_note.get("document_number", "")),
                "debit": 0.0, "credit": _money(credit_note.get("amount_dt")),
                "load_code": invoice.get("sale_document_number", ""),
                "season": _season_for_event(credit_date), "informational": False,
            })

    ledger.sort(key=lambda event: (event["date"], event["id"]))
    if first is not None:
        start_dt = datetime(first.year, first.month, first.day, tzinfo=timezone.utc)
        end_dt = datetime(after_last.year, after_last.month, after_last.day, tzinfo=timezone.utc)
    else:
        start_dt = end_dt = None

    opening = 0.0
    visible = []
    for event in ledger:
        event_dt = _dt(event["date"])
        if start_dt and event_dt < start_dt:
            opening += event["credit"] - event["debit"]
            continue
        if start_dt and event_dt >= end_dt:
            continue
        if season and season != "all" and event.get("season") != season:
            continue
        visible.append(event)
    debit_total = round(sum(item["debit"] for item in visible), 3)
    credit_total = round(sum(item["credit"] for item in visible), 3)
    final_balance = round(opening + credit_total - debit_total, 3)

    settings = await db.settings.find_one(
        {"key": "app"},
        {"_id": 0, "mill_name": 1, "mill_address": 1, "mill_phone": 1, "mill_logo": 1},
    ) or {}
    legacy_name = (
        (loads[-1].get("client_name") if loads else None)
        or (invoices[-1].get("client_name") if invoices else None)
        or (client.get("client_name") if client else None)
    )
    buyer_name = next((item.get("name") for item in buyers if item and item.get("name")), None)
    name = legacy_name or buyer_name or ""
    display_phone = legacy_phone or next((item.get("phone") for item in buyers if item and item.get("phone")), "") or ""
    all_seasons = {load_season(item) for item in loads if item.get("day")}
    all_seasons.update(
        _season_for_event(item.get("sale_date") or item.get("created_at"))
        for item in commercial_invoices
        if item.get("sale_date") or item.get("created_at")
    )
    all_seasons.discard("")
    return {
        "client": {"phone": display_phone, "client_name": name},
        "period": {
            "season": season, "start": first.isoformat() if first else start,
            "end": (after_last - timedelta(days=1)).isoformat() if after_last else end,
        },
        "seasons": sorted(all_seasons, reverse=True),
        "global_invoice": {
            "loads": global_loads, "total": round(global_total, 3),
            "paid": round(global_paid, 3), "balance": round(global_balance, 3),
        },
        "statement": {
            "opening_balance": round(opening, 3), "debit_total": debit_total,
            "credit_total": credit_total, "final_balance": final_balance, "transactions": visible,
        },
        "mill": settings,
    }
