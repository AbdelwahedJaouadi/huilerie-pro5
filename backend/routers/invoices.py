"""Invoice management tied to existing completed loads. Admin-only; no destructive load changes."""
import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException
from pymongo.errors import DuplicateKeyError

from lib.auth import current_user, require_admin
from lib.db import db, run_transaction
from lib.money import money_db, money_decimal, to_decimal
from lib.season import season_prefix
from accounting_foundation.traditional_treasury import record_traditional_receipt_movement

router = APIRouter(tags=["invoices"])


def _money(value):
    try:
        return money_decimal(value)
    except (InvalidOperation, ValueError, TypeError, OverflowError):
        raise HTTPException(422, "money_invalid")


def _number(value, error_code: str) -> Decimal:
    try:
        number = to_decimal(value)
    except (TypeError, ValueError, OverflowError):
        raise HTTPException(422, error_code)
    if not number.is_finite():
        raise HTTPException(422, error_code)
    return number


async def _resolve_traditional_treasury_account(method: str, account_id: str, session):
    """Resolve a traditional receipt to one compatible active TND account."""
    account_count = await db.accounting_treasury_accounts.count_documents({}, session=session)
    if not account_id and method == "CASH" and account_count:
        cash_filter = {"active": True, "account_type": "CASH", "currency": "TND"}
        active_cash_count = await db.accounting_treasury_accounts.count_documents(cash_filter, session=session)
        if active_cash_count == 1:
            account = await db.accounting_treasury_accounts.find_one(cash_filter, {"_id": 0}, session=session)
            account_id = str((account or {}).get("id") or "")
        elif active_cash_count > 1:
            raise HTTPException(422, "treasury_account_required")
    if account_count and not account_id:
        raise HTTPException(422, "treasury_account_required")
    if not account_id:
        return None, "UNALLOCATED"
    account = await db.accounting_treasury_accounts.find_one(
        {"id": account_id}, {"_id": 0}, session=session
    )
    expected_type = "CASH" if method == "CASH" else "BANK"
    if (
        not account
        or account.get("active") is not True
        or account.get("currency") != "TND"
        or account.get("account_type") != expected_type
    ):
        raise HTTPException(422, "treasury_account_invalid")
    return account, "MAPPED"


def _public(value):
    if isinstance(value, dict):
        return {key: _public(item) for key, item in value.items() if key != "_id"}
    if isinstance(value, list):
        return [_public(item) for item in value]
    if hasattr(value, "to_decimal"):
        return float(value.to_decimal())
    if isinstance(value, Decimal):
        return float(value)
    return value


@router.get("/invoices")
async def list_invoices(q: str = "", user: dict = Depends(current_user)):
    flt = {}
    if q.strip():
        term = re.escape(q.strip())
        flt["$or"] = [
            {"number": {"$regex": term, "$options": "i"}},
            {"client_name": {"$regex": term, "$options": "i"}},
            {"load_code": {"$regex": term, "$options": "i"}},
            {"phone": {"$regex": term, "$options": "i"}},
        ]
    docs = await db.invoices.find(flt, {"_id": 0}).sort("created_at", -1).to_list(1000)
    # Enrich invoices with the olive variety stored on their source load.
    # Also repair legacy invoices whose billed oil quantity was not persisted.
    load_ids = [doc.get("load_id") for doc in docs if doc.get("load_id")]
    loads_by_id = {}
    if load_ids:
        async for load in db.loads.find(
            {"id": {"$in": load_ids}},
            {"_id": 0, "id": 1, "variety": 1, "oil_kg": 1},
        ):
            loads_by_id[load["id"]] = load
    for doc in docs:
        load = loads_by_id.get(doc.get("load_id"), {})
        if not doc.get("variety"):
            doc["variety"] = load.get("variety")
        if doc.get("oil_kg") is None and load.get("oil_kg") is not None:
            oil_kg = float(load["oil_kg"])
            total = _money(to_decimal(oil_kg) * _money(doc.get("price_per_kg", 0)))
            paid = _money(doc.get("paid_amount", 0))
            balance = _money(max(Decimal("0.000"), total - paid))
            repaired_at = datetime.now(timezone.utc)

            async def repair_legacy_invoice(session):
                result = await db.invoices.update_one(
                    {"id": doc["id"], "oil_kg": None},
                    {"$set": {
                        "oil_kg": oil_kg, "total": money_db(total), "balance": money_db(balance),
                        "updated_at": repaired_at,
                    }},
                    session=session,
                )
                if result.modified_count:
                    await db.commercial_audit_events.insert_one({
                        "id": str(uuid.uuid4()), "entity_type": "traditional_invoice",
                        "entity_id": doc["id"], "action": "INVOICE_LEGACY_REPAIRED",
                        "actor_user_id": user.get("id"), "created_at": repaired_at,
                        "details": {
                            "number": doc.get("number"), "oil_kg": oil_kg,
                            "total": money_db(total), "balance": money_db(balance),
                            "reason": "backfill_missing_oil_weight_from_source_load",
                        },
                    }, session=session)
                return bool(result.modified_count)

            if await run_transaction(repair_legacy_invoice):
                doc.update({"oil_kg": oil_kg, "total": money_db(total), "balance": money_db(balance)})
    return [_public(doc) for doc in docs]


@router.get("/invoices/eligible-loads")
async def eligible_loads(_: dict = Depends(require_admin)):
    billed = await db.invoices.distinct("load_id")
    docs = await db.loads.find({
        "oil_kg": {"$ne": None},
        "cancelled": {"$ne": True},
        "id": {"$nin": billed},
    }, {"_id": 0, "id": 1, "code": 1, "client_name": 1, "phone": 1,
        "olive_kg": 1, "oil_kg": 1, "day": 1, "season_id": 1, "variety": 1}).sort("created_at", -1).to_list(1000)
    return docs


async def _create_invoice_in_session(body: dict, user: dict, session):
    load_id = str(body.get("load_id") or "").strip()
    if not load_id:
        raise HTTPException(422, "load_id_required")
    load = await db.loads.find_one({"id": load_id}, {"_id": 0}, session=session)
    if not load or load.get("oil_kg") is None or load.get("cancelled"):
        raise HTTPException(400, "load_not_completed_or_cancelled")
    if await db.invoices.find_one({"load_id": load_id}, session=session):
        raise HTTPException(409, "load_already_invoiced")
    settings = await db.settings.find_one({"key": "app"}, {"_id": 0}, session=session) or {}
    price = _money(_number(settings.get("price_per_kg", 0), "price_invalid"))
    if price < 0:
        raise HTTPException(422, "price_invalid")
    paid = _money(_number(body.get("paid_amount", 0), "paid_amount_invalid"))
    if paid < 0:
        raise HTTPException(422, "paid_amount_invalid")
    oil_kg = float(load["oil_kg"])
    subtotal_ht = _money(to_decimal(oil_kg) * price)
    tva_enabled = settings.get("tva_enabled") is True
    configured_rate = _number(settings.get("tva_rate", 0), "tva_rate_invalid")
    if configured_rate < 0 or configured_rate > 100:
        raise HTTPException(422, "tva_rate_invalid")
    tva_rate = configured_rate if tva_enabled else Decimal("0.000")
    tva_amount = _money(subtotal_ht * tva_rate / Decimal("100"))
    total = _money(subtotal_ht + tva_amount)
    if paid > total:
        raise HTTPException(422, "paid_amount_exceeds_total")
    now = datetime.now(timezone.utc)
    initial_payment = None
    treasury_account = None
    payment_season_code = None
    if paid > 0:
        method = str(body.get("payment_method") or "").upper()
        if method not in {"CASH", "BANK_TRANSFER", "CHEQUE"}:
            raise HTTPException(422, "payment_method_required")
        reference = str(body.get("payment_reference") or "").strip()
        if method in {"BANK_TRANSFER", "CHEQUE"} and not reference:
            raise HTTPException(422, "payment_reference_required")

        account_id = str(body.get("treasury_account_id") or "").strip()
        treasury_account, allocation_status = await _resolve_traditional_treasury_account(
            method, account_id, session
        )
        account_id = treasury_account["id"] if treasury_account else ""
        if treasury_account:
            if load.get("season_id") is None:
                raise HTTPException(409, "invoice_season_unavailable")
            payment_season_code = season_prefix(load["season_id"])

        initial_payment = {
            "id": str(uuid.uuid4()), "at": now,
            "by": user.get("username", ""), "amount": money_db(paid),
            "method": method, "currency": "TND", "reference": reference or None,
            "treasury_account_id": account_id or None,
            "treasury_allocation_status": allocation_status,
        }

    doc = {
        "id": str(uuid.uuid4()),
        "number": f"FAC-{load['code']}",
        "load_id": load["id"], "load_code": load["code"],
        "client_name": load["client_name"], "phone": load.get("phone", ""),
        "variety": load.get("variety"),
        "olive_kg": float(load["olive_kg"]), "oil_kg": oil_kg, "price_per_kg": money_db(price),
        "subtotal_ht": money_db(subtotal_ht), "tva_enabled": tva_enabled,
        "tva_rate": float(tva_rate), "tva_amount": money_db(tva_amount),
        "total": money_db(total), "paid_amount": money_db(paid), "balance": money_db(total - paid),
        "payments": ([initial_payment] if initial_payment else []),
        "day": load.get("day", now.strftime("%Y-%m-%d")),
        "created_at": now, "updated_at": now,
        "mill_name": settings.get("mill_name", ""), "mill_address": settings.get("mill_address", ""),
        "mill_phone": settings.get("mill_phone", ""), "mill_logo": settings.get("mill_logo", ""),
        "created_by": user.get("username", ""),
        "history": [{"at": now, "by": user.get("username", ""), "action": "created",
                     "before": None, "after": {"price_per_kg": money_db(price), "subtotal_ht": money_db(subtotal_ht),
                                                  "tva_enabled": tva_enabled, "tva_rate": float(tva_rate),
                                                  "tva_amount": money_db(tva_amount), "paid_amount": money_db(paid),
                                                  "total": money_db(total), "balance": money_db(total - paid)}}],
    }

    # Touch the source load in the same transaction as the invoice insert.
    # A concurrent delete of this load must conflict with this write; merely
    # checking the invoice collection would leave a check-then-delete race.
    guarded = await db.loads.update_one(
        {"id": load_id, "oil_kg": load["oil_kg"], "cancelled": {"$ne": True}},
        {"$inc": {"invoice_guard_version": 1}},
        session=session,
    )
    if not guarded.matched_count:
        raise HTTPException(409, "load_changed_retry")
    await db.invoices.insert_one(doc, session=session)
    if initial_payment and treasury_account:
        await record_traditional_receipt_movement(
            db, invoice=doc, payment=initial_payment, account=treasury_account,
            season_code=payment_season_code,
            actor_user_id=str(user.get("id") or user.get("username") or "admin"),
            recorded_at=now, session=session,
        )
    await db.commercial_audit_events.insert_one({
        "id": str(uuid.uuid4()), "entity_type": "traditional_invoice",
        "entity_id": doc["id"], "action": "INVOICE_CREATED",
        "actor_user_id": user.get("id"), "created_at": now,
        "details": {"number": doc["number"], "load_id": load_id,
                    "client_name": doc["client_name"], "total": money_db(total),
                    "paid_amount": money_db(paid), "balance": doc["balance"]},
    }, session=session)
    return _public(doc)


@router.post("/invoices")
async def create_invoice(body: dict, user: dict = Depends(require_admin)):
    try:
        return await run_transaction(
            lambda session: _create_invoice_in_session(body, user, session)
        )
    except DuplicateKeyError:
        raise HTTPException(409, "load_already_invoiced")


@router.patch("/invoices/{invoice_id}")
async def update_invoice(invoice_id: str, body: dict, user: dict = Depends(require_admin)):
    if not any(key in body for key in ("price_per_kg", "payment_amount", "paid_amount")):
        raise HTTPException(422, "no_editable_fields")

    async def operation(session):
        doc = await db.invoices.find_one({"id": invoice_id}, session=session)
        if not doc:
            raise HTTPException(404, "invoice_not_found")

        allowed = {}
        if "price_per_kg" in body:
            price = _number(body["price_per_kg"], "price_invalid")
            if price < 0:
                raise HTTPException(422, "price_invalid")
            allowed["price_per_kg"] = money_db(_money(price))

        old_paid = _money(doc.get("paid_amount", 0))
        payment_amount = Decimal("0.000")
        if "payment_amount" in body:
            payment_amount = _money(_number(body["payment_amount"], "paid_amount_invalid"))
            if payment_amount < 0:
                raise HTTPException(422, "paid_amount_invalid")
        # Compatibility with older clients sending paid_amount as a replacement value.
        if "paid_amount" in body:
            paid_value = _money(_number(body["paid_amount"], "paid_amount_invalid"))
            if paid_value < 0:
                raise HTTPException(422, "paid_amount_invalid")
            old_paid = paid_value

        price = _money(allowed.get("price_per_kg", doc["price_per_kg"]))
        oil_kg = doc.get("oil_kg")
        if oil_kg is None:
            load = await db.loads.find_one(
                {"id": doc.get("load_id")}, {"_id": 0, "oil_kg": 1}, session=session
            )
            if not load or load.get("oil_kg") is None:
                raise HTTPException(409, "invoice_oil_weight_missing")
            oil_kg = float(load["oil_kg"])
            allowed["oil_kg"] = oil_kg

        subtotal_ht = _money(to_decimal(oil_kg) * price)
        # Keep the tax snapshot captured when this invoice was issued. Legacy invoices remain tax-free.
        tva_enabled = doc.get("tva_enabled") is True
        tva_rate = _number(doc.get("tva_rate", 0), "tva_rate_invalid") if tva_enabled else Decimal("0.000")
        tva_amount = _money(subtotal_ht * tva_rate / Decimal("100"))
        total = _money(subtotal_ht + tva_amount)
        paid = _money(old_paid + payment_amount) if "payment_amount" in body else old_paid
        if paid > total:
            raise HTTPException(422, "paid_amount_exceeds_total")
        allowed.update({
            "subtotal_ht": money_db(subtotal_ht),
            "tva_enabled": tva_enabled,
            "tva_rate": float(tva_rate),
            "tva_amount": money_db(tva_amount),
            "paid_amount": money_db(paid),
            "total": money_db(total),
            "balance": money_db(total - paid),
        })

        now = datetime.now(timezone.utc)
        before = {
            "price_per_kg": doc.get("price_per_kg", 0),
            "subtotal_ht": doc.get("subtotal_ht", doc.get("total", 0)),
            "tva_enabled": doc.get("tva_enabled", False),
            "tva_rate": doc.get("tva_rate", 0),
            "tva_amount": doc.get("tva_amount", 0),
            "paid_amount": doc.get("paid_amount", 0),
            "total": doc.get("total", 0),
            "balance": doc.get("balance", 0),
        }
        after = {
            "price_per_kg": allowed["price_per_kg"] if "price_per_kg" in allowed else doc["price_per_kg"],
            "subtotal_ht": money_db(subtotal_ht), "tva_enabled": tva_enabled,
            "tva_rate": float(tva_rate), "tva_amount": money_db(tva_amount),
            "paid_amount": allowed["paid_amount"],
            "total": money_db(total),
            "balance": allowed["balance"],
        }
        numeric_history_fields = ("price_per_kg", "subtotal_ht", "tva_rate", "tva_amount", "paid_amount", "total", "balance")
        if (all(_money(before[key]) == _money(after[key]) for key in numeric_history_fields)
                and before["tva_enabled"] == after["tva_enabled"] and payment_amount == 0):
            return _public(doc)

        update_fields = {**allowed, "updated_at": now}
        history_event = {
            "at": now, "by": user.get("username", ""), "action": "updated",
            "before": before, "after": after,
        }
        push_fields = {"history": history_event}
        # The accounting daily-situation report reads individual payment events.
        # Keep the payment ledger in sync with the invoice balance in this transaction.
        if payment_amount > 0:
            method = str(body.get("payment_method") or "").upper()
            if method not in {"CASH", "BANK_TRANSFER", "CHEQUE"}:
                raise HTTPException(422, "payment_method_required")
            reference = str(body.get("payment_reference") or "").strip()
            if method in {"BANK_TRANSFER", "CHEQUE"} and not reference:
                raise HTTPException(422, "payment_reference_required")
            account_id = str(body.get("treasury_account_id") or "").strip()
            account, allocation_status = await _resolve_traditional_treasury_account(
                method, account_id, session
            )
            account_id = account["id"] if account else ""
            payment_event = {
                "id": str(uuid.uuid4()),
                "at": now,
                "by": user.get("username", ""),
                "amount": money_db(payment_amount),
                "method": method,
                "currency": "TND",
                "reference": reference or None,
                "treasury_account_id": account_id or None,
                "treasury_allocation_status": allocation_status,
            }
            push_fields["payments"] = payment_event
            if account:
                source_load = await db.loads.find_one(
                    {"id": doc.get("load_id")}, {"_id": 0, "season_id": 1}, session=session
                )
                if not source_load or source_load.get("season_id") is None:
                    raise HTTPException(409, "invoice_season_unavailable")
                await record_traditional_receipt_movement(
                    db, invoice=doc, payment=payment_event, account=account,
                    season_code=season_prefix(source_load["season_id"]),
                    actor_user_id=str(user.get("id") or user.get("username") or "admin"),
                    recorded_at=now, session=session,
                )
        result = await db.invoices.update_one(
            {"id": invoice_id, "updated_at": doc.get("updated_at")},
            {"$set": update_fields, "$push": push_fields},
            session=session,
        )
        if not result.modified_count:
            raise HTTPException(409, "invoice_changed_retry")

        await db.commercial_audit_events.insert_one({
            "id": str(uuid.uuid4()), "entity_type": "traditional_invoice",
            "entity_id": invoice_id, "action": "INVOICE_UPDATED",
            "actor_user_id": user.get("id"), "created_at": now,
            "details": {"number": doc.get("number"), "previous_values": before,
                        "new_values": after, "payment_amount": money_db(payment_amount)},
        }, session=session)
        updated = await db.invoices.find_one({"id": invoice_id}, {"_id": 0}, session=session)
        return _public(updated)

    return await run_transaction(operation)

@router.delete("/invoices/{invoice_id}")
async def delete_invoice(invoice_id: str, user: dict = Depends(require_admin)):
    async def operation(session):
        doc = await db.invoices.find_one({"id": invoice_id}, {"_id": 0}, session=session)
        if not doc:
            raise HTTPException(404, "invoice_not_found")
        result = await db.invoices.delete_one(
            {"id": invoice_id, "updated_at": doc.get("updated_at")},
            session=session,
        )
        if not result.deleted_count:
            raise HTTPException(409, "invoice_changed_retry")
        await db.commercial_audit_events.insert_one({
            "id": str(uuid.uuid4()), "entity_type": "traditional_invoice",
            "entity_id": invoice_id, "action": "INVOICE_DELETED",
            "actor_user_id": user.get("id"), "created_at": datetime.now(timezone.utc),
            "details": {"number": doc.get("number"), "load_id": doc.get("load_id"),
                        "client_name": doc.get("client_name"), "total": doc.get("total"),
                        "paid_amount": doc.get("paid_amount"), "balance": doc.get("balance")},
        }, session=session)
    await run_transaction(operation)
    return {"ok": True}
