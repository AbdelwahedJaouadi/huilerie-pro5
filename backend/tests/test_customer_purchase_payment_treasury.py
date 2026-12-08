from datetime import datetime, timezone

from bson.decimal128 import Decimal128

from accounting_foundation.treasury_posting import build_movement_document
from accounting_foundation.treasury_preview import build_treasury_movement_preview


def test_customer_olive_purchase_cash_payment_is_outgoing_treasury_movement():
    payment = {
        "id": "rpa-1",
        "season_code": "2627",
        "document_type": "RPA",
        "document_number": "2627RPA0001",
        "purchase_document_id": "bah-1",
        "transfer_id": "transfer-1",
        "customer_id": "customer-1",
        "customer_name": "Client A",
        "product_kind": "OLIVE",
        "amount_tnd": Decimal128("900.000"),
        "payment_date": "2026-12-08",
        "method": "CASH",
        "treasury_account_id": "cash-1",
        "treasury_allocation_status": "MAPPED",
        "currency": "TND",
    }
    purchase = {
        "id": "bah-1",
        "season_code": "2627",
        "document_type": "BAH",
        "document_number": "2627BAH0001",
        "transfer_id": "transfer-1",
        "customer_id": "customer-1",
        "customer_name": "Client A",
        "product_kind": "OLIVE",
        "payment_status": "PAID",
    }
    cash_account = {
        "id": "cash-1",
        "name": "CAISSE",
        "account_type": "CASH",
        "currency": "TND",
        "active": True,
    }

    preview = build_treasury_movement_preview(
        customer_purchase_payments=[payment],
        customer_purchase_documents=[purchase],
        treasury_accounts=[cash_account],
    )
    assert preview["summary"]["eligible_for_review"] == 1
    candidate = preview["candidates"][0]
    assert candidate["source_type"] == "CUSTOMER_PURCHASE_PAYMENT"
    assert candidate["eligibility"] == "ELIGIBLE_FOR_REVIEW"
    assert candidate["direction"] == "OUT"
    assert candidate["amount"] == "900.000"
    assert candidate["party_id"] == "customer-1"
    assert candidate["party_name"] == "Client A"
    assert candidate["linked_document_number"] == "2627BAH0001"

    movement = build_movement_document(
        candidate,
        season_code="2627",
        actor_user_id="admin-1",
        movement_id="movement-1",
        recorded_at=datetime(2026, 12, 8, tzinfo=timezone.utc),
    )
    assert movement["movement_type"] == "DISBURSEMENT"
    assert movement["direction"] == "OUT"
    assert movement["account_id"] == "cash-1"
    assert movement["amount_tnd"] == Decimal128("900.000")
    assert movement["settlement_status"] == "CASH_RECORDED"
    assert movement["reconciliation_status"] == "RECONCILED"


def test_customer_purchase_payment_with_wrong_customer_link_is_blocked():
    payment = {
        "id": "rpa-2",
        "document_number": "2627RPA0002",
        "purchase_document_id": "bah-2",
        "transfer_id": "transfer-2",
        "customer_id": "customer-wrong",
        "product_kind": "OLIVE",
        "amount_tnd": Decimal128("50.000"),
        "payment_date": "2026-12-08",
        "method": "CASH",
        "treasury_account_id": "cash-1",
        "treasury_allocation_status": "MAPPED",
        "currency": "TND",
    }
    purchase = {
        "id": "bah-2",
        "document_type": "BAH",
        "transfer_id": "transfer-2",
        "customer_id": "customer-2",
        "product_kind": "OLIVE",
        "payment_status": "PAID",
    }
    account = {
        "id": "cash-1",
        "name": "CAISSE",
        "account_type": "CASH",
        "currency": "TND",
        "active": True,
    }

    preview = build_treasury_movement_preview(
        customer_purchase_payments=[payment],
        customer_purchase_documents=[purchase],
        treasury_accounts=[account],
    )
    assert preview["summary"]["blocked"] == 1
    assert "CUSTOMER_PURCHASE_PAYMENT_LINK_MISMATCH" in preview["candidates"][0]["blocking_reasons"]
