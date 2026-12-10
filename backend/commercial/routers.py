"""Authenticated API surface for the isolated commercial domain.

Commercial activation is explicit and fails closed unless MongoDB is a replica
set (or sharded cluster) capable of transactions. No legacy pressing endpoint
or collection is modified here.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import uuid
from datetime import date, datetime, timezone
from urllib.parse import quote
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from bson.decimal128 import Decimal128
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import StreamingResponse
from pymongo.errors import DuplicateKeyError

from commercial.inventory_bootstrap import (
    COMMERCIAL_DOCUMENT_TYPES,
    ensure_inventory_indexes,
    provision_commercial_counters,
    provision_nine_tanks,
)
from commercial.permissions import ASSIGNABLE_COMMERCIAL_PERMISSIONS, effective_commercial_permissions, require_commercial_permission
from commercial.schemas.inventory import CommercialLocationDraft, OliveLotBalanceAdjustmentDraft, StockMovementDraft
from commercial.schemas.internal_movements import InternalMovementDraft
from commercial.schemas.production import CommercialProductionDraft
from commercial.schemas.preproduction import PreproductionSampleDraft, CancelPreproductionSampleCommand, AutoCompletePreproductionByBatchCommand
from commercial.schemas.purchases import (
    ApproveOlivePurchaseCommand,
    CancelOlivePurchaseDraftCommand,
    OlivePurchaseDraft,
    OlivePurchaseUpdate,
    OlivePurchaseLine,
    OliveReceptionPurchaseLine,
)
from commercial.schemas.quality import QualityAssessmentDraft, QualityAssessmentUpdate, QualityReleaseCommand
from commercial.schemas.suppliers import CommercialSupplierDraft, CommercialSupplierUpdate
from commercial.schemas.buyers import (
    CommercialBuyerDraft, CommercialBuyerUpdate, CommercialBuyerStatusCommand,
)
from commercial.schemas.sales import WholesaleSaleDraft, ApproveWholesaleSaleCommand, SalePaymentDraft, CancelWholesaleSaleCommand
from commercial.schemas.oil_purchases import OilPurchasePaymentDraft, SupplierPaymentDraft, SupplierOilPurchaseDraft, SupplierOilReceiptDraft
from commercial.schemas.returns import SaleReturnDraft
from commercial.schemas.return_acceptance import AcceptSaleReturnCommand
from commercial.schemas.return_rejection import RejectSaleReturnCommand
from commercial.schemas.customer_custody import (
    CancelCustomerCustodyDocumentCommand,
    CorrectCustomerOliveCustodyReceiptCommand,
    CorrectCustomerOilCustodyReleaseCommand,
    CustomerOliveCustodyReceiptDraft,
    CustomerOliveCustodyReceiptBatchDraft,
    CustomerOilCustodyReleaseDraft,
)
from commercial.schemas.credit_application import BuyerCreditApplicationDraft
from commercial.schemas.payment_reversal import PaymentReversalDraft
from lib.weighing import derive_net_weight_kg, validate_weight_kg
from commercial.services.production import complete_commercial_production
from commercial.services.preproduction import create_preproduction_sample, cancel_preproduction_sample, auto_complete_preproduction_sample_for_purchase
from commercial.services.purchase_approval import approve_olive_purchase
from commercial.services.purchases import (
    cancel_olive_purchase_draft,
    create_olive_purchase_draft,
    update_olive_purchase_draft,
    create_supplier_oil_purchase,
    receive_supplier_oil_purchase,
)
from commercial.services.quality import (
    record_oil_quality_assessment,
    release_oil_quality_assessment,
    update_oil_quality_assessment,
    delete_oil_quality_assessment,
)
from commercial.services.stock_ledger import post_stock_movement
from commercial.services.lot_adjustments import adjust_olive_lot_balance
from commercial.services.internal_movements import create_internal_movement
from commercial.services.oil_purchases import record_oil_purchase_payment, record_supplier_olive_purchase_payment
from commercial.services.tank_roles import set_tank_role
from commercial.services.sale_returns import receive_wholesale_sale_return
from commercial.services.return_acceptance import accept_sale_return_and_issue_credit_note
from commercial.services.return_rejection import reject_sale_return_and_dispatch_to_buyer
from commercial.services.customer_custody import (
    cancel_customer_oil_custody_release,
    cancel_customer_olive_custody_receipt,
    correct_customer_oil_custody_release,
    correct_customer_olive_custody_receipt,
    get_customer_custody_statement,
    receive_customer_olive_custody,
    release_customer_oil_custody,
    _get_or_create_custody_owner,
)
from commercial.services.credit_application import apply_buyer_credit_to_invoice
from commercial.services.payment_reversal import reverse_sale_payment
from commercial.services.sales import create_wholesale_sale_draft, approve_wholesale_sale, record_sale_payment, cancel_wholesale_sale_draft
from lib.auth import current_user, require_admin
from lib.db import client, db, run_transaction
from lib.season import DEFAULT_VARIETIES, active_season, season_filter, season_of, season_prefix, valid_season

router = APIRouter(prefix="/commercial/v1", tags=["commercial"])


class PumpSelectionCommand(BaseModel):
    pump_id: str = Field(min_length=1, max_length=80)


class PumpStatusCommand(BaseModel):
    status: Literal["IN_PROGRESS", "COMPLETED", "INTERRUPTED"]
    reason: str | None = Field(default=None, min_length=3, max_length=500)


class OliveReceptionPurchaseCommand(BaseModel):
    """Create an olive purchase and post its physical reception atomically."""
    supplier_id: str | None = Field(default=None, min_length=1, max_length=100)
    new_supplier_name: str | None = Field(default=None, min_length=2, max_length=160)
    new_supplier_phone: str | None = Field(default=None, max_length=40)
    new_supplier_tax_identifier: str | None = Field(default=None, max_length=80)
    purchase_date: date
    lines: tuple[OliveReceptionPurchaseLine, ...] = Field(min_length=1, max_length=100)
    receiving_location_id: str = Field(min_length=1, max_length=100)
    notes: str | None = Field(default=None, max_length=1000)
    idempotency_key: str = Field(min_length=16, max_length=128)
    gross_weight_kg: Decimal | None = Field(default=None, gt=0, max_digits=12)
    tare_weight_kg: Decimal | None = Field(default=None, gt=0, max_digits=12)

    @field_validator("idempotency_key")
    @classmethod
    def normalize_idempotency_key(cls, value):
        return value.strip()

    @field_validator("gross_weight_kg", "tare_weight_kg", mode="before")
    @classmethod
    def validate_raw_vehicle_reading(cls, value, info):
        if value is None:
            return None
        return validate_weight_kg(value, info.field_name)

    @model_validator(mode="after")
    def validate_vehicle_weight(self):
        if (self.gross_weight_kg is None) != (self.tare_weight_kg is None):
            raise ValueError("gross_and_tare_must_be_provided_together")
        if self.gross_weight_kg is not None:
            if len(self.lines) != 1:
                raise ValueError("vehicle_weight_requires_single_purchase_line")
            net = derive_net_weight_kg(self.gross_weight_kg, self.tare_weight_kg)
            if self.lines[0].quantity_kg != net:
                raise ValueError("purchase_quantity_must_match_vehicle_net_weight")
        return self


def _canonical_reception_decimal(value: Decimal | None) -> str | None:
    return format(value.normalize(), "f") if value is not None else None


def _normalize_reception_phone(value: str | None) -> str | None:
    return re.sub(r"\s+", "", value).strip() if value and value.strip() else None


def _olive_reception_command_fingerprint(command: OliveReceptionPurchaseCommand) -> str:
    """Hash every normalized field that can change the supplier reception result."""
    normalized_supplier_name = (
        " ".join(command.new_supplier_name.casefold().split())
        if command.new_supplier_name else None
    )
    payload = {
        "supplier_id": command.supplier_id,
        "new_supplier_name": normalized_supplier_name,
        "new_supplier_phone": _normalize_reception_phone(command.new_supplier_phone),
        "new_supplier_tax_identifier": command.new_supplier_tax_identifier.strip().upper()
        if command.new_supplier_tax_identifier and command.new_supplier_tax_identifier.strip() else None,
        "purchase_date": command.purchase_date.isoformat(),
        "lines": [
            {
                "variety_id": line.variety_id,
                "quantity_kg": _canonical_reception_decimal(line.quantity_kg),
                "unit_price_millimes": _canonical_reception_decimal(line.unit_price_millimes),
            }
            for line in command.lines
        ],
        "receiving_location_id": command.receiving_location_id,
        "notes": command.notes.strip() if command.notes and command.notes.strip() else None,
        "gross_weight_kg": _canonical_reception_decimal(command.gross_weight_kg),
        "tare_weight_kg": _canonical_reception_decimal(command.tare_weight_kg),
    }
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


async def _load_olive_reception_result(record: dict, session=None) -> dict:
    options = {"session": session} if session is not None else {}
    purchase = await db.commercial_olive_purchases.find_one(
        {"id": record.get("purchase_id")}, {"_id": 0}, **options
    )
    supplier = await db.commercial_suppliers.find_one(
        {"id": record.get("supplier_id")}, {"_id": 0}, **options
    )
    if not purchase or not supplier:
        raise HTTPException(409, "olive_reception_idempotency_source_missing")
    return {
        "purchase": purchase,
        "supplier": supplier,
        "receipt_status": "RECEIVED",
        "batch_code": purchase.get("batch_code"),
    }


class DirectOliveLoadPurchaseCommand(BaseModel):
    """Buy one complete legacy Oro Verde olive load directly into GS."""
    source_load_id: str = Field(min_length=1, max_length=100)
    receiving_location_id: str = Field(min_length=1, max_length=100)
    purchase_date: date
    customer_acknowledgement_reference: str = Field(min_length=3, max_length=120)
    agreed_amount: Decimal = Field(gt=0, max_digits=18, decimal_places=3)
    initial_payment_amount: Decimal | None = Field(default=None, gt=0, max_digits=18, decimal_places=3)
    initial_payment_method: Literal["CASH", "BANK_TRANSFER", "CHEQUE"] | None = None
    initial_payment_reference: str | None = Field(default=None, min_length=1, max_length=120)
    initial_payment_date: date | None = None
    idempotency_key: str = Field(min_length=16, max_length=128)


class CustomerCustodyOwnerResolveCommand(BaseModel):
    customer_phone: str = Field(min_length=5, max_length=40)


class CommercialTankCreateCommand(BaseModel):
    capacity_kg: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=3)
    role: Literal["NORMAL", "QUARANTINE"] = "NORMAL"


class CommercialTankRoleCommand(BaseModel):
    role: Literal["NORMAL", "QUARANTINE"]
    expected_version: int = Field(ge=1)


class CommercialTankCapacityCommand(BaseModel):
    capacity_kg: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=3)
    expected_version: int = Field(ge=1)


class CommercialPermissionAssignment(BaseModel):
    permissions: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("permissions")
    @classmethod
    def validate_permissions(cls, values):
        if len(values) != len(set(values)):
            raise ValueError("Duplicate commercial permissions are not allowed")
        unknown = set(values) - ASSIGNABLE_COMMERCIAL_PERMISSIONS
        if unknown:
            raise ValueError(f"Unsupported assignable commercial permissions: {sorted(unknown)}")
        return values



def _reject_public_auth_mode() -> None:
    if os.environ.get("AUTH_DISABLED", "false").strip().lower() in {"1", "true", "yes", "on"}:
        raise HTTPException(503, "commercial_requires_cookie_authentication")


def _authorize(user: dict[str, Any], permission: str) -> None:
    _reject_public_auth_mode()
    try:
        require_commercial_permission(user, permission)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc


def _safe(value: Any) -> Any:
    if isinstance(value, Decimal128):
        return str(value.to_decimal())
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {key: _safe(item) for key, item in value.items() if key != "_id"}
    if isinstance(value, (list, tuple)):
        return [_safe(item) for item in value]
    return value


def _raise_domain_error(exc: Exception) -> None:
    if isinstance(exc, PermissionError):
        raise HTTPException(403, str(exc)) from exc
    if isinstance(exc, DuplicateKeyError):
        raise HTTPException(409, "commercial_duplicate_record") from exc
    if isinstance(exc, ValueError):
        message = str(exc)
        status = 409 if any(word in message.lower() for word in (
            "conflict", "already", "concurrently", "insufficient", "version"
        )) else 422
        raise HTTPException(status, message) from exc
    raise exc


async def _active_season_code() -> tuple[str, str]:
    season = await active_season()
    try:
        if not valid_season(season):
            raise ValueError("Invalid active season")
        code = season_prefix(season)
    except (AttributeError, ValueError) as exc:
        raise HTTPException(503, "active_season_configuration_invalid") from exc
    if len(code) != 4 or not code.isdigit():
        raise HTTPException(503, "active_season_configuration_invalid")
    return season, code


async def _require_commercial_ready() -> tuple[str, str]:
    season, season_code = await _active_season_code()
    tanks = await db.commercial_tanks.count_documents({})
    counter_docs = await db.commercial_counters.find({"season_code": season_code}, {"_id": 0, "document_type": 1}).to_list(20)
    required_types = set(COMMERCIAL_DOCUMENT_TYPES)
    counter_types = {item.get("document_type") for item in counter_docs}
    if tanks < 9 or not required_types.issubset(counter_types):
        raise HTTPException(503, "commercial_domain_not_bootstrapped")
    return season, season_code



@router.get("/global-search")
async def global_search(
    q: str = Query(min_length=1, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    user: dict = Depends(current_user),
):
    """Search traceability codes, names and phone numbers across Oroverde and GS."""
    term = q.strip()
    if not term:
        return {"loads": [], "commercial": []}
    pattern = {"$regex": re.escape(term), "$options": "i"}

    # Oroverde pressing loads: include historical, cancelled and fully transferred
    # records so a traceability code remains searchable after ownership changes.
    from routers.loads import to_load, _labs_for
    legacy_filter = {"$or": [
        {"code": pattern}, {"client_name": pattern}, {"phone": pattern},
    ]}
    legacy_docs = await db.loads.find(
        legacy_filter, {"_id": 0}
    ).sort("created_at", -1).to_list(limit)
    labs = await _labs_for([doc["id"] for doc in legacy_docs])
    legacy_results = [to_load(doc, user, labs.get(doc["id"])).model_dump(mode="json")
                      for doc in legacy_docs]

    commercial_results: list[dict[str, Any]] = []
    if "commercial.read" in effective_commercial_permissions(user):
        # Explicit field allow-lists prevent the global search endpoint from
        # exposing financial, identity, or audit payloads not needed in results.
        sources = (
            ("commercial_lots", "GS — Lots", ("batch_code", "lot_code", "traceability_code", "code", "supplier_name", "buyer_name", "customer_name", "owner_name", "phone", "customer_phone", "supplier_phone", "buyer_phone")),
            ("commercial_suppliers", "GS — Fournisseurs", ("name", "supplier_name", "phone", "mobile", "code", "tax_identifier")),
            ("commercial_buyers", "GS — Acheteurs", ("name", "buyer_name", "phone", "mobile", "code", "tax_identifier")),
            ("commercial_custody_owners", "GS — Garde des clients", ("client_name", "client_phone", "code")),
            ("commercial_olive_purchases", "GS — Achats d’olives et d’huile", ("document_number", "batch_code", "supplier_name", "supplier_phone", "code")),
            ("commercial_customer_custody_receipts", "GS — Réceptions clients", ("document_number", "batch_code", "customer_name", "customer_phone", "source_load_code")),
            ("commercial_customer_custody_releases", "GS — Restitutions clients", ("document_number", "batch_code", "customer_name", "customer_phone")),
            ("commercial_sales", "GS — Ventes", ("document_number", "invoice_number", "batch_code", "buyer_name", "buyer_phone", "code")),
            ("commercial_sales_invoices", "GS — Factures", ("document_number", "invoice_number", "buyer_name", "buyer_phone", "code")),
            ("commercial_quality_assessments", "GS — Analyses qualité", ("batch_code", "sample_reference", "code", "traceability_code")),
            ("commercial_oil_purchase_documents", "GS — Achats d’huile", ("document_number", "invoice_number", "batch_code", "supplier_name", "supplier_phone", "code")),
            ("commercial_oil_purchase_payments", "GS — Paiements achats d’huile", ("document_number", "payment_number", "reference", "supplier_name", "supplier_phone", "code")),
            ("commercial_internal_movements", "GS — Transferts", ("document_number", "batch_code", "code", "source_reference")),
            ("commercial_stock_movements", "GS — Mouvements de stock", ("document_number", "batch_code", "code", "reference")),
            ("commercial_sale_returns", "GS — Retours ventes", ("document_number", "invoice_number", "batch_code", "buyer_name", "buyer_phone", "code")),
            ("commercial_preproduction_samples", "GS — Échantillons", ("document_number", "batch_code", "sample_reference", "code")),
        )
        for collection_name, source_label, fields in sources:
            clauses = [{field: pattern} for field in fields]
            docs = await db[collection_name].find(
                {"$or": clauses},
                {"_id": 0, "id": 1, "code": 1, "batch_code": 1, "lot_code": 1,
                 "traceability_code": 1, "document_number": 1, "invoice_number": 1,
                 "payment_number": 1, "reference": 1,
                 "name": 1, "supplier_name": 1, "buyer_name": 1,
                 "customer_name": 1, "client_name": 1, "owner_name": 1,
                 "phone": 1, "mobile": 1, "supplier_phone": 1,
                 "buyer_phone": 1, "customer_phone": 1, "client_phone": 1,
                 "status": 1, "created_at": 1},
            ).sort([("created_at", -1), ("id", 1)]).to_list(limit)
            for doc in docs:
                code = (doc.get("batch_code") or doc.get("lot_code") or doc.get("traceability_code")
                        or doc.get("code") or doc.get("document_number")
                        or doc.get("invoice_number") or doc.get("payment_number")
                        or doc.get("reference"))
                name = (doc.get("name") or doc.get("supplier_name")
                        or doc.get("buyer_name") or doc.get("customer_name")
                        or doc.get("client_name") or doc.get("owner_name"))
                phone = (doc.get("phone") or doc.get("mobile")
                         or doc.get("supplier_phone") or doc.get("buyer_phone")
                         or doc.get("customer_phone") or doc.get("client_phone"))
                commercial_results.append({
                    "id": doc.get("id"), "source": source_label,
                    "code": code, "name": name, "phone": phone,
                    "status": doc.get("status"),
                })
                if len(commercial_results) >= limit:
                    break
            if len(commercial_results) >= limit:
                break

    return {"loads": legacy_results, "commercial": commercial_results[:limit]}


@router.get("/status")
async def commercial_status(user: dict = Depends(current_user)):
    _authorize(user, "commercial.read")
    season, season_code = await _active_season_code()
    tanks = await db.commercial_tanks.count_documents({})
    locations = await db.commercial_locations.count_documents({"active": True})
    counter_docs = await db.commercial_counters.find({"season_code": season_code}, {"_id": 0, "document_type": 1}).to_list(20)
    required_types = set(COMMERCIAL_DOCUMENT_TYPES)
    counter_types = {item.get("document_type") for item in counter_docs}
    counters = len(required_types.intersection(counter_types))
    return {
        "active_season": season,
        "season_code": season_code,
        "tanks_provisioned": tanks,
        "active_olive_locations": locations,
        "season_counters_provisioned": counters,
        "ready": tanks >= 9 and counters == len(required_types),
    }


@router.post("/bootstrap")
async def bootstrap_commercial_domain(user: dict = Depends(require_admin)):
    """Explicit one-time bootstrap; never runs automatically during app startup."""
    _reject_public_auth_mode()
    try:
        hello = await client.admin.command("hello")
    except Exception as exc:
        raise HTTPException(503, "mongodb_topology_check_failed") from exc
    if (not hello.get("setName") and hello.get("msg") != "isdbgrid") or not hello.get("logicalSessionTimeoutMinutes"):
        raise HTTPException(503, "commercial_requires_mongodb_replica_set")
    season, season_code = await _active_season_code()
    try:
        await ensure_inventory_indexes(db)
        tanks = await provision_nine_tanks(db)
        counter_count = await provision_commercial_counters(db, season_code)
    except Exception as exc:
        raise HTTPException(503, "commercial_bootstrap_failed") from exc
    return {
        "active_season": season,
        "season_code": season_code,
        "tanks_provisioned": len(tanks),
        "counters_provisioned": counter_count,
        "transaction_topology": "replica_set" if hello.get("setName") else "sharded_cluster",
    }


@router.get("/me/permissions")
async def get_my_commercial_permissions(user: dict = Depends(current_user)):
    """Return effective commercial permissions for the authenticated user."""
    _reject_public_auth_mode()
    return {"permissions": sorted(effective_commercial_permissions(user))}


@router.get("/tanks")
async def list_commercial_tanks(user: dict = Depends(current_user)):
    _authorize(user, "commercial.read")
    docs = await db.commercial_tanks.find({}, {"_id": 0}).sort("code", 1).to_list(1000)
    return _safe(docs)


@router.post("/tanks")
async def create_commercial_tank(
    command: CommercialTankCreateCommand,
    user: dict = Depends(require_admin),
):
    """Create the next numbered tank; identity and audit record are persisted atomically."""
    _authorize(user, "commercial.manage_tanks")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    tank_id = str(uuid.uuid4())
    audit_id = str(uuid.uuid4())

    async def operation(session):
        existing = await db["commercial_tanks"].find(
            {"code": {"$regex": r"^T[0-9]+$"}}, {"_id": 0, "code": 1}, session=session
        ).to_list(2000)
        numbers = [
            int(str(item.get("code", ""))[1:])
            for item in existing
            if str(item.get("code", ""))[1:].isdigit()
        ]
        next_number = max([9, *numbers]) + 1
        code = f"T{next_number:02d}"
        name = f"Cuve {next_number:02d}"
        tank = {
            "id": tank_id, "code": code, "name": name, "active": True,
            "role": command.role, "version": 1,
            "capacity_kg": Decimal128(command.capacity_kg) if command.capacity_kg is not None else None,
            "created_at": now, "created_by": user["id"],
        }
        await db["commercial_tanks"].insert_one(tank, session=session)
        await db["commercial_audit_events"].insert_one({
            "id": audit_id, "entity_type": "commercial_tank",
            "entity_id": tank_id, "action": "TANK_CREATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {"code": code, "name": name, "role": command.role,
                        "capacity_kg": tank["capacity_kg"]},
        }, session=session)
        return tank

    try:
        return _safe(await run_transaction(operation))
    except Exception as exc:
        if "duplicate key" in str(exc).lower():
            raise HTTPException(409, "tank_code_conflict_retry") from exc
        _raise_domain_error(exc)


@router.post("/tanks/{tank_id}/role")
async def update_commercial_tank_role(
    tank_id: str,
    command: CommercialTankRoleCommand,
    user: dict = Depends(require_admin),
):
    """Assign NORMAL/QUARANTINE role only to an empty tank; every change is audited."""
    _authorize(user, "commercial.manage_tanks")
    await _require_commercial_ready()
    audit_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: set_tank_role(
                db, tank_id, role=command.role,
                expected_version=command.expected_version,
                actor_user=user, actor_user_id=user["id"],
                audit_event_id=audit_id, changed_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.put("/tanks/{tank_id}/capacity")
async def update_commercial_tank_capacity(
    tank_id: str,
    command: CommercialTankCapacityCommand,
    user: dict = Depends(require_admin),
):
    """Set a tank's maximum oil capacity; null keeps it flexible."""
    _authorize(user, "commercial.manage_tanks")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    audit_id = str(uuid.uuid4())

    async def operation(session):
        tanks = db["commercial_tanks"]
        tank = await tanks.find_one({"id": tank_id, "active": True}, {"_id": 0}, session=session)
        if not tank:
            raise ValueError("Unknown or inactive commercial tank")
        version = int(tank.get("version", 1))
        if version != command.expected_version:
            raise ValueError("Tank version conflict; reload before changing its capacity")
        current = await db["commercial_stock_balances"].aggregate([
            {"$match": {"location_id": tank_id, "product_kind": "OIL"}},
            {"$group": {"_id": None, "quantity": {"$sum": "$quantity_kg"}}},
        ], session=session).to_list(1)
        current_quantity = Decimal(str(current[0]["quantity"].to_decimal() if hasattr(current[0]["quantity"], "to_decimal") else current[0]["quantity"])) if current else Decimal("0")
        if command.capacity_kg is not None and command.capacity_kg < current_quantity:
            raise ValueError("Tank capacity cannot be lower than its current oil stock")
        updated = await tanks.update_one(
            {"id": tank_id, "active": True, "version": version},
            {"$set": {
                "capacity_kg": Decimal128(command.capacity_kg) if command.capacity_kg is not None else None,
                "updated_at": now, "updated_by": user["id"],
            }, "$inc": {"version": 1}},
            session=session,
        )
        if updated.matched_count != 1:
            raise ValueError("Tank version conflict; reload before changing its capacity")
        await db["commercial_audit_events"].insert_one({
            "id": audit_id, "entity_type": "commercial_tank",
            "entity_id": tank_id, "action": "TANK_CAPACITY_CHANGED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {
                "previous_capacity_kg": tank.get("capacity_kg"),
                "capacity_kg": Decimal128(command.capacity_kg) if command.capacity_kg is not None else None,
                "current_stock_kg": Decimal128(current_quantity),
                "version": version + 1,
            },
        }, session=session)
        return await tanks.find_one({"id": tank_id}, {"_id": 0}, session=session)

    try:
        return _safe(await run_transaction(operation))
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/locations")
async def list_commercial_locations(
    limit: int = Query(default=500, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_locations.find(
        {"active": True}, {"_id": 0}
    ).sort([("code", 1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/locations", status_code=201)
async def create_commercial_location(
    draft: CommercialLocationDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_tanks")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    doc = {
        "id": str(uuid.uuid4()),
        **draft.model_dump(),
        "active": True,
        "created_by": user["id"],
        "created_at": now,
    }
    audit_id = str(uuid.uuid4())

    async def create_location(session):
        await db.commercial_locations.insert_one(doc, session=session)
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_location",
            "entity_id": doc["id"], "action": "LOCATION_CREATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {"created_values": draft.model_dump(), "active": True},
        }, session=session)
        return doc

    try:
        return _safe(await run_transaction(create_location))
    except DuplicateKeyError as exc:
        raise HTTPException(409, "commercial_location_code_exists") from exc


@router.post("/suppliers", status_code=201)
async def create_commercial_supplier(
    draft: CommercialSupplierDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_purchases")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    normalized_name = " ".join(draft.name.casefold().split())
    existing = await db.commercial_suppliers.find_one(
        {"normalized_name": normalized_name}, {"_id": 1}
    )
    if existing:
        raise HTTPException(409, "commercial_supplier_name_exists")
    doc = {
        "id": str(uuid.uuid4()),
        **draft.model_dump(),
        "normalized_name": normalized_name,
        "active": True,
        "created_by": user["id"],
        "created_at": now,
    }
    audit_id = str(uuid.uuid4())

    async def create_supplier(session):
        await db.commercial_suppliers.insert_one(doc, session=session)
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_supplier",
            "entity_id": doc["id"], "action": "SUPPLIER_CREATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {"created_values": draft.model_dump(), "active": True},
        }, session=session)
        return doc

    try:
        return _safe(await run_transaction(create_supplier))
    except DuplicateKeyError as exc:
        raise HTTPException(409, "commercial_supplier_name_exists") from exc


@router.put("/suppliers/{supplier_id}")
async def update_commercial_supplier(
    supplier_id: str,
    draft: CommercialSupplierUpdate,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.edit_records")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    normalized_name = " ".join(draft.name.casefold().split())
    fields = draft.model_dump(exclude={"expected_version"})
    audit_id = str(uuid.uuid4())

    async def update_supplier(session):
        existing = await db.commercial_suppliers.find_one(
            {"id": supplier_id}, {"_id": 0}, session=session
        )
        if not existing:
            raise HTTPException(404, "commercial_supplier_not_found")
        current_version = int(existing.get("version", 1))
        if current_version != draft.expected_version:
            raise HTTPException(409, "commercial_supplier_version_conflict")
        duplicate = await db.commercial_suppliers.find_one(
            {"normalized_name": normalized_name, "id": {"$ne": supplier_id}},
            {"_id": 1}, session=session,
        )
        if duplicate:
            raise HTTPException(409, "commercial_supplier_name_exists")
        version_filter = {"version": draft.expected_version}
        if draft.expected_version == 1 and "version" not in existing:
            version_filter = {"version": {"$exists": False}}
        result = await db.commercial_suppliers.update_one(
            {"id": supplier_id, **version_filter},
            {"$set": {
                **fields, "normalized_name": normalized_name,
                "updated_at": now, "updated_by": user["id"],
            }, "$inc": {"version": 1}},
            session=session,
        )
        if result.matched_count != 1:
            raise HTTPException(409, "commercial_supplier_version_conflict")
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_supplier",
            "entity_id": supplier_id, "action": "SUPPLIER_UPDATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {
                "changed_fields": sorted(fields.keys()),
                "previous_values": {key: existing.get(key) for key in fields},
                "new_values": fields,
                "version_before": current_version,
                "version_after": current_version + 1,
            },
        }, session=session)
        return await db.commercial_suppliers.find_one(
            {"id": supplier_id}, {"_id": 0}, session=session
        )

    try:
        return _safe(await run_transaction(update_supplier))
    except DuplicateKeyError as exc:
        raise HTTPException(409, "commercial_supplier_name_exists") from exc


@router.delete("/suppliers/{supplier_id}")
async def deactivate_commercial_supplier(
    supplier_id: str,
    user: dict = Depends(current_user),
):
    """Soft-delete a supplier; historical purchases retain their supplier reference."""
    _authorize(user, "commercial.delete_records")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    audit_id = str(uuid.uuid4())

    async def deactivate_supplier(session):
        existing = await db.commercial_suppliers.find_one(
            {"id": supplier_id}, {"_id": 0}, session=session
        )
        if not existing:
            raise HTTPException(404, "commercial_supplier_not_found")
        if existing.get("active") is not True:
            raise HTTPException(409, "commercial_supplier_already_inactive")
        version = int(existing.get("version", 1))
        version_filter = {"version": version}
        if version == 1 and "version" not in existing:
            version_filter = {"version": {"$exists": False}}
        result = await db.commercial_suppliers.update_one(
            {"id": supplier_id, "active": True, **version_filter},
            {"$set": {
                "active": False,
                "deactivated_at": now,
                "deactivated_by": user["id"],
                "updated_at": now,
            }, "$inc": {"version": 1}},
            session=session,
        )
        if result.matched_count != 1:
            raise HTTPException(409, "commercial_supplier_version_conflict")
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_supplier",
            "entity_id": supplier_id, "action": "SUPPLIER_DEACTIVATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {
                "previous_values": {
                    "name": existing.get("name"),
                    "phone": existing.get("phone"),
                    "address": existing.get("address"),
                    "tax_id": existing.get("tax_id"),
                    "notes": existing.get("notes"),
                    "active": True,
                },
                "new_values": {
                    "name": existing.get("name"),
                    "phone": existing.get("phone"),
                    "address": existing.get("address"),
                    "tax_id": existing.get("tax_id"),
                    "notes": existing.get("notes"),
                    "active": False,
                    "deactivated_at": now,
                    "deactivated_by": user["id"],
                },
                "version_before": version,
                "version_after": version + 1,
                "preserved_history": True,
            },
        }, session=session)
        return {"id": supplier_id, "active": False}

    return await run_transaction(deactivate_supplier)


@router.get("/suppliers")
async def list_commercial_suppliers(
    limit: int = Query(default=500, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_suppliers.find(
        {"active": True}, {"_id": 0}
    ).sort([("name", 1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)



@router.get("/suppliers/{supplier_id}/statement")
async def get_supplier_payable_statement(
    supplier_id: str,
    user: dict = Depends(current_user),
):
    """Consolidated supplier statement: approved purchases less immutable payments."""
    _authorize(user, "commercial.read")
    supplier = await db.commercial_suppliers.find_one(
        {"id": supplier_id}, {"_id": 0, "id": 1, "name": 1, "phone": 1, "tax_identifier": 1}
    )
    if not supplier:
        raise HTTPException(404, "commercial_supplier_not_found")
    purchases = await db.commercial_olive_purchases.find(
        {"supplier_id": supplier_id, "status": "APPROVED"}, {"_id": 0}
    ).sort([("purchase_date", 1), ("document_number", 1)]).to_list(10000)
    purchase_ids = [item["id"] for item in purchases]
    payments = await db.commercial_supplier_olive_purchase_payments.find(
        {"supplier_id": supplier_id, "purchase_id": {"$in": purchase_ids}}, {"_id": 0}
    ).sort([("payment_date", 1), ("document_number", 1)]).to_list(10000)

    def amount(value: Any) -> Decimal:
        if isinstance(value, Decimal128):
            return value.to_decimal()
        return Decimal(str(value or "0"))

    entries = []
    for purchase in purchases:
        entries.append({
            "date": purchase.get("purchase_date") or "",
            "entry_type": "PURCHASE_OIL" if purchase.get("purchase_kind") == "OIL" else "PURCHASE",
            "purchase_kind": purchase.get("purchase_kind", "OLIVE"),
            "product_kind": purchase.get("product_kind", "OLIVE"),
            "document_number": purchase.get("document_number"),
            "traceability_code": purchase.get("batch_code"),
            "quantity_kg": purchase.get("total_quantity_kg"),
            "quantity_l": purchase.get("total_quantity_l") if purchase.get("purchase_kind") == "OIL" else None,
            "oil_type": purchase.get("oil_type") if purchase.get("purchase_kind") == "OIL" else None,
            "amount_tnd": purchase.get("total_amount_dt", Decimal128("0.000")),
            "purchase_id": purchase.get("id"),
            "method": None,
            "reference": None,
            "_sort": 0,
        })
    for payment in payments:
        entries.append({
            "date": payment.get("payment_date") or "",
            "entry_type": "PAYMENT",
            "document_number": payment.get("document_number"),
            "traceability_code": next(
                (item.get("batch_code") for item in purchases if item.get("id") == payment.get("purchase_id")), None
            ),
            "quantity_kg": None,
            "amount_tnd": -amount(payment.get("amount_tnd")),
            "purchase_id": payment.get("purchase_id"),
            "method": payment.get("method"),
            "reference": payment.get("reference"),
            "treasury_account_id": payment.get("treasury_account_id"),
            "treasury_allocation_status": payment.get("treasury_allocation_status"),
            "_sort": 1,
        })
    entries.sort(key=lambda item: (item["date"], item["_sort"], item.get("document_number") or ""))
    balance = Decimal("0.000")
    for entry in entries:
        balance += amount(entry["amount_tnd"])
        entry["balance_tnd"] = balance
        entry.pop("_sort", None)
    total_purchases = sum((amount(item.get("total_amount_dt")) for item in purchases), Decimal("0.000"))
    total_paid = sum((amount(item.get("amount_tnd")) for item in payments), Decimal("0.000"))
    purchase_balances = []
    for purchase in purchases:
        purchase_paid = sum((
            amount(payment.get("amount_tnd")) for payment in payments
            if payment.get("purchase_id") == purchase.get("id")
        ), Decimal("0.000"))
        purchase_total = amount(purchase.get("total_amount_dt"))
        purchase_remaining = purchase_total - purchase_paid
        purchase_balances.append({
            "purchase_id": purchase.get("id"),
            "paid_tnd": purchase_paid,
            "outstanding_tnd": purchase_remaining,
            "payment_status": "PAID" if purchase_remaining == 0 else ("PARTIALLY_PAID" if purchase_paid > 0 else "UNPAID"),
        })
    return _safe({
        "supplier": supplier,
        "purchase_count": len(purchases),
        "payment_count": len(payments),
        "total_purchases_tnd": total_purchases,
        "total_paid_tnd": total_paid,
        "outstanding_tnd": total_purchases - total_paid,
        "purchase_balances": purchase_balances,
        "entries": entries,
    })


@router.get("/olive-purchases/{purchase_id}/supplier-payments")
async def list_supplier_olive_purchase_payments(
    purchase_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_supplier_olive_purchase_payments.find(
        {"purchase_id": purchase_id}, {"_id": 0}
    ).sort([("created_at", -1), ("id", -1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/olive-purchases/{purchase_id}/supplier-payments", status_code=201)
async def create_supplier_olive_purchase_payment(
    purchase_id: str,
    draft: SupplierPaymentDraft,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.manage_purchases")
    _, season_code = await _require_commercial_ready()
    payment_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    payment_collection = db["commercial_supplier_olive_purchase_payments"]
    await payment_collection.create_index([("id", 1)], unique=True, name="uq_supplier_olive_payment_id")
    await payment_collection.create_index([("season_code", 1), ("document_number", 1)], unique=True, name="uq_supplier_olive_payment_number")
    await payment_collection.create_index([("idempotency_scope", 1), ("idempotency_key", 1)], unique=True, name="uq_supplier_olive_payment_idempotency")
    await payment_collection.create_index([("purchase_id", 1), ("payment_date", -1)], name="supplier_olive_payment_purchase_date")
    async def operation(session):
        await db["commercial_counters"].update_one(
            {"season_code": season_code, "document_type": "RFS"},
            {"$setOnInsert": {"season_code": season_code, "document_type": "RFS", "last_sequence": 0}},
            upsert=True, session=session,
        )
        return await record_supplier_olive_purchase_payment(
            db, purchase_id, draft, season_code=season_code,
            actor_user=user, actor_user_id=user["id"],
            payment_id=payment_id, audit_event_id=audit_id,
            created_at=now, session=session,
        )
    try:
        return _safe(await run_transaction(operation))
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/varieties")
async def list_commercial_varieties(
    limit: int = Query(default=500, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    """Use Paramètres > Tarif as the sole active olive-variety master list.

    Retired commercial variety records remain available as inactive references
    so historical documents can still be interpreted.
    """
    _authorize(user, "commercial.read")
    settings_doc = await db.settings.find_one(
        {"key": "app"}, {"_id": 0, "varieties": 1}
    ) or {}
    configured = settings_doc.get("varieties") or DEFAULT_VARIETIES
    active_names = list(dict.fromkeys(
        str(name).strip() for name in configured
        if isinstance(name, str) and str(name).strip()
    ))
    active_ids = set(active_names)
    docs = [
        {"id": name, "code": "", "name_fr": name, "name_ar": None, "active": True}
        for name in active_names
    ]
    legacy = await db.commercial_varieties.find(
        {}, {"_id": 0}
    ).sort([("code", 1), ("id", 1)]).to_list(1000)
    docs.extend({**item, "active": False} for item in legacy if item.get("id") not in active_ids)
    return _safe(docs[skip:skip + limit])


@router.post("/buyers", status_code=201)
async def create_commercial_buyer(
    draft: CommercialBuyerDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    await _require_commercial_ready()
    normalized_name = " ".join(draft.name.casefold().split())
    doc = {
        "id": str(uuid.uuid4()), **draft.model_dump(),
        "normalized_name": normalized_name, "active": True, "version": 1,
        "created_by": user["id"], "created_at": datetime.now(timezone.utc),
    }
    audit_id = str(uuid.uuid4())

    async def create_buyer(session):
        await db.commercial_buyers.insert_one(doc, session=session)
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_buyer",
            "entity_id": doc["id"], "action": "BUYER_CREATED",
            "actor_user_id": user["id"], "created_at": doc["created_at"],
            "details": {"created_values": draft.model_dump(), "active": True},
        }, session=session)
        return doc

    try:
        return _safe(await run_transaction(create_buyer))
    except DuplicateKeyError as exc:
        raise HTTPException(409, "commercial_buyer_name_exists") from exc


@router.get("/buyers")
async def list_commercial_buyers(
    limit: int = Query(default=500, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    # Keep inactive buyers visible for historical invoices and account follow-up.
    docs = await db.commercial_buyers.find({}, {"_id": 0}).sort([("name", 1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.put("/buyers/{buyer_id}")
async def update_commercial_buyer(
    buyer_id: str,
    draft: CommercialBuyerUpdate,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    normalized_name = " ".join(draft.name.casefold().split())
    fields = draft.model_dump(exclude={"expected_version"})
    audit_id = str(uuid.uuid4())

    async def update_buyer(session):
        existing = await db.commercial_buyers.find_one(
            {"id": buyer_id}, {"_id": 0}, session=session
        )
        if not existing:
            raise HTTPException(404, "commercial_buyer_not_found")
        current_version = int(existing.get("version", 1))
        if current_version != draft.expected_version:
            raise HTTPException(409, "commercial_buyer_version_conflict")
        version_filter = {"version": draft.expected_version}
        if draft.expected_version == 1 and "version" not in existing:
            version_filter = {"version": {"$exists": False}}
        update = await db.commercial_buyers.update_one(
            {"id": buyer_id, **version_filter},
            {"$set": {
                **fields, "normalized_name": normalized_name,
                "updated_at": now, "updated_by": user["id"],
            }, "$inc": {"version": 1}},
            session=session,
        )
        if update.matched_count != 1:
            raise HTTPException(409, "commercial_buyer_version_conflict")
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_buyer",
            "entity_id": buyer_id, "action": "BUYER_UPDATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {
                "changed_fields": sorted(fields.keys()),
                "previous_values": {key: existing.get(key) for key in fields},
                "new_values": fields,
                "version_before": current_version,
                "version_after": current_version + 1,
            },
        }, session=session)
        return await db.commercial_buyers.find_one(
            {"id": buyer_id}, {"_id": 0}, session=session
        )

    try:
        return _safe(await run_transaction(update_buyer))
    except DuplicateKeyError as exc:
        raise HTTPException(409, "commercial_buyer_name_exists") from exc


@router.post("/buyers/{buyer_id}/status")
async def set_commercial_buyer_status(
    buyer_id: str,
    command: CommercialBuyerStatusCommand,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    audit_id = str(uuid.uuid4())

    async def change_status(session):
        existing = await db.commercial_buyers.find_one(
            {"id": buyer_id}, {"_id": 0}, session=session
        )
        if not existing:
            raise HTTPException(404, "commercial_buyer_not_found")
        current_version = int(existing.get("version", 1))
        if existing.get("active", True) == command.active:
            return existing
        if current_version != command.expected_version:
            raise HTTPException(409, "commercial_buyer_version_conflict")
        version_filter = {"version": command.expected_version}
        if command.expected_version == 1 and "version" not in existing:
            version_filter = {"version": {"$exists": False}}
        update = await db.commercial_buyers.update_one(
            {"id": buyer_id, **version_filter},
            {"$set": {
                "active": command.active, "updated_at": now,
                "updated_by": user["id"],
            }, "$inc": {"version": 1}},
            session=session,
        )
        if update.matched_count != 1:
            raise HTTPException(409, "commercial_buyer_version_conflict")
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_buyer",
            "entity_id": buyer_id,
            "action": "BUYER_REACTIVATED" if command.active else "BUYER_DEACTIVATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {
                "previous_active": existing.get("active", True),
                "active": command.active, "version_before": current_version,
                "version_after": current_version + 1,
            },
        }, session=session)
        return await db.commercial_buyers.find_one(
            {"id": buyer_id}, {"_id": 0}, session=session
        )

    return _safe(await run_transaction(change_status))


@router.get("/buyers/{buyer_id}/account-summary")
async def get_commercial_buyer_account_summary(
    buyer_id: str,
    user: dict = Depends(current_user),
):
    """Return a read-only receivables summary across this buyer's commercial invoices."""
    _authorize(user, "commercial.read")
    buyer = await db.commercial_buyers.find_one(
        {"id": buyer_id}, {"_id": 0, "id": 1, "name": 1, "active": 1,
                           "credit_balance_dt": 1}
    )
    if not buyer:
        raise HTTPException(404, "commercial_buyer_not_found")

    rows = await db.commercial_sales_invoices.aggregate([
        {"$match": {"buyer_id": buyer_id}},
        {"$group": {
            "_id": None,
            "invoice_count": {"$sum": 1},
            "gross_invoiced_amount_dt": {"$sum": "$total_amount_dt"},
            "total_amount_dt": {"$sum": {"$ifNull": ["$net_amount_dt", "$total_amount_dt"]}},
            "credited_amount_dt": {"$sum": {"$ifNull": ["$credited_amount_dt", Decimal128("0.000")]}},
            "paid_amount_dt": {"$sum": "$paid_amount_dt"},
            "applied_credit_amount_dt": {"$sum": {"$ifNull": ["$applied_credit_amount_dt", Decimal128("0.000")]}},
            "settled_amount_dt": {"$sum": {"$add": [
                {"$ifNull": ["$paid_amount_dt", Decimal128("0.000")]},
                {"$ifNull": ["$applied_credit_amount_dt", Decimal128("0.000")]}
            ]}},
            "outstanding_amount_dt": {"$sum": "$outstanding_amount_dt"},
            "unpaid_invoice_count": {
                "$sum": {"$cond": [{"$eq": ["$payment_status", "UNPAID"]}, 1, 0]}
            },
            "partially_paid_invoice_count": {
                "$sum": {"$cond": [{"$eq": ["$payment_status", "PARTIALLY_PAID"]}, 1, 0]}
            },
            "paid_invoice_count": {
                "$sum": {"$cond": [{"$eq": ["$payment_status", "PAID"]}, 1, 0]}
            },
            "credited_invoice_count": {
                "$sum": {"$cond": [{"$eq": ["$payment_status", "CREDITED"]}, 1, 0]}
            },
            "credit_applied_invoice_count": {
                "$sum": {"$cond": [
                    {"$gt": [{"$ifNull": ["$applied_credit_amount_dt", Decimal128("0.000")]}, Decimal128("0.000")]},
                    1, 0
                ]}
            },
        }},
    ]).to_list(length=1)
    summary = rows[0] if rows else {
        "invoice_count": 0,
        "gross_invoiced_amount_dt": Decimal128("0.000"),
        "total_amount_dt": Decimal128("0.000"),
        "credited_amount_dt": Decimal128("0.000"),
        "paid_amount_dt": Decimal128("0.000"),
        "applied_credit_amount_dt": Decimal128("0.000"),
        "settled_amount_dt": Decimal128("0.000"),
        "outstanding_amount_dt": Decimal128("0.000"),
        "unpaid_invoice_count": 0,
        "partially_paid_invoice_count": 0,
        "paid_invoice_count": 0,
        "credited_invoice_count": 0,
        "credit_applied_invoice_count": 0,
    }
    summary.pop("_id", None)
    summary["buyer_credit_balance_dt"] = buyer.get("credit_balance_dt", Decimal128("0.000"))
    return _safe({"buyer": buyer, "summary": summary})


@router.post("/sales", status_code=201)
async def create_wholesale_sale(
    draft: WholesaleSaleDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.sale_date.isoformat()) != season:
        raise HTTPException(422, "sale_date_outside_active_season")
    sale_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: create_wholesale_sale_draft(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], sale_id=sale_id,
                audit_event_id=audit_id, created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/sales/{sale_id}/cancel")
async def cancel_wholesale_sale_route(
    sale_id: str,
    command: CancelWholesaleSaleCommand,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    audit_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: cancel_wholesale_sale_draft(
                db, sale_id, command, actor_user=user, actor_user_id=user["id"],
                audit_event_id=audit_id, created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/sales/{sale_id}/returns", status_code=201)
async def receive_sale_return(
    sale_id: str,
    draft: SaleReturnDraft,
    user: dict = Depends(require_admin),
):
    """Receive an approved sale return into quarantine; no credit note is issued here."""
    _authorize(user, "commercial.manage_sales")
    _, season_code = await _require_commercial_ready()
    return_id, returned_lot_id, movement_id, audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: receive_wholesale_sale_return(
                db, sale_id, draft, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                return_id=return_id, returned_lot_id=returned_lot_id,
                stock_movement_id=movement_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sale-returns")
async def list_sale_returns(
    sale_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"sale_id": sale_id} if sale_id else {}
    docs = await db.commercial_sale_returns.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/sale-returns/{return_id}/accept", status_code=201)
async def accept_sale_return(
    return_id: str,
    command: AcceptSaleReturnCommand,
    user: dict = Depends(require_admin),
):
    """Accept a physical return commercially and issue an AVO credit note."""
    _authorize(user, "commercial.manage_sales")
    _, season_code = await _require_commercial_ready()
    credit_note_id, buyer_entry_id, audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: accept_sale_return_and_issue_credit_note(
                db, return_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                credit_note_id=credit_note_id,
                buyer_credit_entry_id=buyer_entry_id,
                audit_event_id=audit_id, decided_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/sale-returns/{return_id}/reject", status_code=201)
async def reject_sale_return(
    return_id: str,
    command: RejectSaleReturnCommand,
    user: dict = Depends(require_admin),
):
    """Reject a received return and dispatch the quarantined lot back to the buyer."""
    _authorize(user, "commercial.manage_sales")
    _authorize(user, "commercial.post_stock")
    season, season_code = await _require_commercial_ready()
    if season_of(command.rejection_date.isoformat()) != season:
        raise HTTPException(422, "return_rejection_date_outside_active_season")
    rejection_id, movement_id, audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: reject_sale_return_and_dispatch_to_buyer(
                db, return_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                rejection_id=rejection_id, movement_id=movement_id,
                audit_event_id=audit_id, decided_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sale-return-rejections")
async def list_sale_return_rejections(
    return_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"return_id": return_id} if return_id else {}
    docs = await db.commercial_sale_return_rejections.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/credit-notes")
async def list_commercial_credit_notes(
    return_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"return_id": return_id} if return_id else {}
    docs = await db.commercial_credit_notes.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/sales/pumps")
async def list_filling_pumps(user: dict = Depends(current_user)):
    _authorize(user, "commercial.read")
    settings = await db.settings.find_one(
        {"key": "app"}, {"_id": 0, "pump_system_enabled": 1, "pumps": 1}
    ) or {}
    runtime = await db.commercial_pump_runtime.find(
        {}, {"_id": 1, "active_sale_id": 1, "status": 1}
    ).to_list(200)
    runtime_by_id = {item["_id"]: item for item in runtime}
    pumps = []
    for pump in settings.get("pumps", []):
        state = runtime_by_id.get(pump.get("id"), {})
        pumps.append({
            **pump,
            "busy": bool(state.get("active_sale_id")),
            "active_sale_id": state.get("active_sale_id"),
            "runtime_status": state.get("status"),
        })
    return {
        "pump_system_enabled": bool(settings.get("pump_system_enabled", False)),
        "pumps": pumps,
    }


@router.post("/sales/{sale_id}/pump-selection")
async def select_sale_filling_pump(
    sale_id: str,
    command: PumpSelectionCommand,
    user: dict = Depends(current_user),
):
    """Record or change the worker's pump choice before filling starts; no hardware is activated."""
    _authorize(user, "commercial.read")
    settings = await db.settings.find_one({"key": "app"}, {"_id": 0, "pump_system_enabled": 1, "pumps": 1}) or {}
    if not settings.get("pump_system_enabled"):
        raise HTTPException(409, "pump_system_disabled")
    pump = next((item for item in settings.get("pumps", []) if item.get("id") == command.pump_id and item.get("active")), None)
    if not pump:
        raise HTTPException(422, "pump_not_available")
    now = datetime.now(timezone.utc)
    selection = {
        "pump_id": pump["id"], "pump_name": pump["name"],
        "selected_by": user["id"], "selected_at": now,
        "status": "SELECTED",
    }
    audit_id = str(uuid.uuid4())

    async def operation(session):
        sale = await db.commercial_sales.find_one(
            {"id": sale_id}, {"_id": 0, "id": 1, "status": 1, "pump_selection": 1},
            session=session,
        )
        if not sale:
            raise ValueError("sale_not_found")
        if sale.get("status") != "APPROVED":
            raise ValueError("sale_must_be_approved_before_pump_selection")
        previous = sale.get("pump_selection") or {}
        previous_status = previous.get("status")
        previous_pump_id = previous.get("pump_id")

        if previous:
            if previous_status == "IN_PROGRESS":
                raise ValueError("pump_change_not_allowed_after_start_interrupt_first")
            if previous_status != "SELECTED":
                raise ValueError("sale_pump_selection_is_terminal")
            if previous_pump_id == pump["id"]:
                return {"sale_id": sale_id, "pump_selection": previous, "unchanged": True}

        # Claim the new pump first. A duplicate _id means another filling owns it;
        # transaction rollback preserves the old reservation and sale assignment.
        runtime_doc = {
            "_id": pump["id"],
            "pump_name": pump["name"],
            "active_sale_id": sale_id,
            "status": "SELECTED",
            "claimed_at": now,
            "updated_at": now,
        }
        runtime_update = {key: value for key, value in runtime_doc.items() if key != "_id"}
        released = await db.commercial_pump_runtime.update_one(
            {"_id": pump["id"], "status": {"$in": ["COMPLETED", "INTERRUPTED"]}},
            {"$set": runtime_update},
            session=session,
        )
        if released.matched_count == 0:
            try:
                await db.commercial_pump_runtime.insert_one(runtime_doc, session=session)
            except DuplicateKeyError as exc:
                raise ValueError("pump_already_busy_in_another_filling") from exc

        sale_filter = {"id": sale_id, "status": "APPROVED"}
        if previous:
            sale_filter.update({
                "pump_selection.status": "SELECTED",
                "pump_selection.pump_id": previous_pump_id,
            })
        else:
            sale_filter["pump_selection"] = {"$exists": False}
        result = await db.commercial_sales.update_one(
            sale_filter, {"$set": {"pump_selection": selection}}, session=session,
        )
        if result.modified_count != 1:
            raise ValueError("pump_selection_conflict_reload_sale")

        if previous and previous_pump_id:
            old_release = await db.commercial_pump_runtime.update_one(
                {"_id": previous_pump_id, "active_sale_id": sale_id, "status": "SELECTED"},
                {"$set": {
                    "status": "INTERRUPTED",
                    "active_sale_id": None,
                    "released_at": now,
                    "updated_at": now,
                    "release_reason": "PUMP_CHANGED_BEFORE_START",
                }},
                session=session,
            )
            if old_release.modified_count != 1:
                raise ValueError("previous_pump_lock_missing_cannot_change")

        changed = bool(previous)
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "commercial_sale",
            "entity_id": sale_id,
            "action": "FILLING_PUMP_CHANGED" if changed else "FILLING_PUMP_SELECTED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {
                "pump_id": pump["id"], "pump_name": pump["name"],
                **({
                    "previous_pump_id": previous_pump_id,
                    "previous_pump_name": previous.get("pump_name"),
                    "reason": "PUMP_CHANGED_BEFORE_START",
                } if changed else {}),
            },
        }, session=session)
        return {"sale_id": sale_id, "pump_selection": selection, "changed": changed}

    try:
        return _safe(await run_transaction(operation))
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/sales/{sale_id}/pump-status")
async def update_sale_pump_status(
    sale_id: str,
    command: PumpStatusCommand,
    user: dict = Depends(current_user),
):
    """Advance a worker-recorded pump job; this endpoint never controls hardware."""
    _authorize(user, "commercial.read")
    now = datetime.now(timezone.utc)
    audit_id = str(uuid.uuid4())

    async def operation(session):
        sale = await db.commercial_sales.find_one(
            {"id": sale_id},
            {"_id": 0, "id": 1, "status": 1, "pump_selection": 1},
            session=session,
        )
        if not sale:
            raise ValueError("sale_not_found")
        selection = sale.get("pump_selection") or {}
        current = selection.get("status")
        pump_id = selection.get("pump_id")
        if sale.get("status") != "APPROVED" or not pump_id:
            raise ValueError("sale_has_no_active_pump_selection")
        allowed = {
            "IN_PROGRESS": {"SELECTED"},
            "COMPLETED": {"IN_PROGRESS"},
            "INTERRUPTED": {"SELECTED", "IN_PROGRESS"},
        }
        if current not in allowed[command.status]:
            raise ValueError("invalid_pump_status_transition")
        runtime = await db.commercial_pump_runtime.find_one(
            {"_id": pump_id, "active_sale_id": sale_id},
            {"_id": 1, "status": 1},
            session=session,
        )
        if not runtime:
            raise ValueError("pump_runtime_lock_missing")
        result = await db.commercial_sales.update_one(
            {"id": sale_id, "pump_selection.status": current},
            {"$set": {
                "pump_selection.status": command.status,
                "pump_selection.updated_at": now,
                "pump_selection.updated_by": user["id"],
                **({"pump_selection.reason": command.reason.strip()} if command.reason else {}),
            }},
            session=session,
        )
        if result.modified_count != 1:
            raise ValueError("pump_status_conflict_reload_sale")
        terminal = command.status in {"COMPLETED", "INTERRUPTED"}
        await db.commercial_pump_runtime.update_one(
            {"_id": pump_id, "active_sale_id": sale_id},
            {"$set": {
                "status": command.status,
                "updated_at": now,
                **({"active_sale_id": None, "released_at": now} if terminal else {}),
            }},
            session=session,
        )
        await db.commercial_audit_events.insert_one({
            "id": audit_id,
            "entity_type": "commercial_sale",
            "entity_id": sale_id,
            "action": f"FILLING_PUMP_{command.status}",
            "actor_user_id": user["id"],
            "created_at": now,
            "details": {
                "pump_id": pump_id,
                "from_status": current,
                "to_status": command.status,
                "reason": command.reason.strip() if command.reason else None,
            },
        }, session=session)
        return {
            "sale_id": sale_id,
            "pump_id": pump_id,
            "status": command.status,
            "released": terminal,
        }

    try:
        return _safe(await run_transaction(operation))
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sales")
async def list_wholesale_sales(
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_sales.find({}, {"_id": 0}).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/sales/{sale_id}/approve")
async def approve_wholesale_sale_route(
    sale_id: str,
    command: ApproveWholesaleSaleCommand,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    _, season_code = await _require_commercial_ready()
    invoice_id, movement_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: approve_wholesale_sale(
                db, sale_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                invoice_id=invoice_id, stock_movement_id=movement_id,
                audit_event_id=audit_id, created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sales-invoices")
async def list_commercial_sales_invoices(
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_sales_invoices.find({}, {"_id": 0}).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    # Use the same mill identity shown on standard Oro Verde customer invoices.
    mill = await db.settings.find_one(
        {"key": "app"},
        {"_id": 0, "mill_name": 1, "mill_address": 1, "mill_phone": 1, "mill_logo": 1},
    ) or {}
    for doc in docs:
        doc.setdefault("mill_name", mill.get("mill_name", ""))
        doc.setdefault("mill_address", mill.get("mill_address", ""))
        doc.setdefault("mill_phone", mill.get("mill_phone", ""))
        doc.setdefault("mill_logo", mill.get("mill_logo", ""))
    return _safe(docs)


@router.post("/sale-payments/{payment_id}/reversals", status_code=201)
async def reverse_wholesale_sale_payment(
    payment_id: str,
    draft: PaymentReversalDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.reversal_date.isoformat()) != season:
        raise HTTPException(422, "payment_reversal_date_outside_active_season")
    reversal_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: reverse_sale_payment(
                db, payment_id, draft, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                reversal_id=reversal_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sales-invoices/{invoice_id}/payment-reversals")
async def list_invoice_payment_reversals(
    invoice_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_payment_reversals.find(
        {"invoice_id": invoice_id},
        {"_id": 0, "id": 1, "document_number": 1, "payment_id": 1,
         "original_payment_number": 1, "amount_dt": 1, "reason": 1,
         "status": 1, "remaining_reversible_dt": 1, "created_at": 1},
    ).sort([("created_at", -1), ("id", -1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/sales-invoices/{invoice_id}/credit-applications", status_code=201)
async def apply_buyer_credit(
    invoice_id: str,
    draft: BuyerCreditApplicationDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    _, season_code = await _require_commercial_ready()
    application_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: apply_buyer_credit_to_invoice(
                db, invoice_id, draft, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                application_id=application_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sales-invoices/{invoice_id}/credit-applications")
async def list_buyer_credit_applications(
    invoice_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_buyer_credit_applications.find(
        {"target_invoice_id": invoice_id},
        {"_id": 0, "id": 1, "document_number": 1, "amount_dt": 1,
         "source_allocations": 1, "reason": 1, "status": 1, "created_at": 1},
    ).sort([("created_at", -1), ("id", -1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/sales-invoices/{invoice_id}/payments", status_code=201)
async def create_sale_payment(
    invoice_id: str,
    draft: SalePaymentDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_sales")
    _, season_code = await _require_commercial_ready()
    payment_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: record_sale_payment(
                db, invoice_id, draft, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                payment_id=payment_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/sales-invoices/{invoice_id}/payments")
async def list_sale_payments(
    invoice_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_sale_payments.find(
        {"invoice_id": invoice_id}, {"_id": 0}
    ).sort([("created_at", -1), ("id", -1)]).skip(skip).to_list(limit)
    payment_ids = [doc["id"] for doc in docs]
    reversal_totals = {}
    if payment_ids:
        totals = await db.commercial_payment_reversals.aggregate([
            {"$match": {"payment_id": {"$in": payment_ids}}},
            {"$group": {"_id": "$payment_id", "total": {"$sum": "$amount_dt"}}},
        ]).to_list(None)
        reversal_totals = {
            item["_id"]: item["total"].to_decimal() if hasattr(item["total"], "to_decimal") else Decimal(str(item["total"]))
            for item in totals
        }
    for doc in docs:
        reversed_amount = reversal_totals.get(doc["id"], Decimal("0.000"))
        original_amount = doc["amount_dt"].to_decimal() if hasattr(doc["amount_dt"], "to_decimal") else Decimal(str(doc["amount_dt"]))
        doc["reversed_amount_dt"] = Decimal128(reversed_amount)
        doc["remaining_reversible_dt"] = Decimal128(max(Decimal("0.000"), original_amount - reversed_amount))
    return _safe(docs)


@router.post("/olive-receptions", status_code=201)
async def create_olive_reception_purchase(
    command: OliveReceptionPurchaseCommand,
    response: Response,
    user: dict = Depends(current_user),
):
    """Create supplier (when requested), purchase, traceability lot and stock receipt in one transaction."""
    _authorize(user, "commercial.register_olive_purchase")
    actor_id = str(user["id"])
    request_fingerprint = _olive_reception_command_fingerprint(command)
    idempotency_query = {
        "actor_user_id": actor_id,
        "idempotency_key": command.idempotency_key.strip(),
    }
    prior = await db.commercial_olive_reception_idempotency.find_one(
        idempotency_query, {"_id": 0}
    )
    if prior:
        if prior.get("request_fingerprint") != request_fingerprint:
            raise HTTPException(409, "olive_reception_idempotency_payload_conflict")
        return _safe(await _load_olive_reception_result(prior))

    season, season_code = await _require_commercial_ready()
    if season_of(command.purchase_date.isoformat()) != season:
        raise HTTPException(422, "purchase_date_outside_active_season")
    if bool(command.supplier_id) == bool(command.new_supplier_name):
        raise HTTPException(422, "choose_existing_supplier_or_enter_new_supplier")
    now = datetime.now(timezone.utc)
    purchase_id, purchase_audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    supplier_audit_id = str(uuid.uuid4())
    approval_key = str(uuid.uuid5(uuid.NAMESPACE_URL, f"oroverde:olive-reception-approval:{command.idempotency_key}"))
    purchase_draft = OlivePurchaseDraft(
        supplier_id=command.supplier_id or str(uuid.uuid5(uuid.NAMESPACE_URL, f"oroverde:olive-reception-supplier:{command.idempotency_key}")),
        purchase_date=command.purchase_date,
        lines=tuple(
            OlivePurchaseLine(
                variety_id=line.variety_id,
                quantity_kg=line.quantity_kg,
                unit_price_dt=line.unit_price_millimes / Decimal("1000"),
            )
            for line in command.lines
        ),
        notes=command.notes,
        idempotency_key=command.idempotency_key,
        gross_weight_kg=command.gross_weight_kg,
        tare_weight_kg=command.tare_weight_kg,
    )
    approval = ApproveOlivePurchaseCommand(
        expected_version=1,
        receiving_location_id=command.receiving_location_id,
        idempotency_key=approval_key,
    )

    async def operation(session):
        prior = await db.commercial_olive_reception_idempotency.find_one(
            idempotency_query, {"_id": 0}, session=session
        )
        if prior:
            if prior.get("request_fingerprint") != request_fingerprint:
                raise ValueError("olive_reception_idempotency_payload_conflict")
            return await _load_olive_reception_result(prior, session=session)

        supplier_id = command.supplier_id
        if command.new_supplier_name:
            normalized_name = " ".join(command.new_supplier_name.casefold().split())
            duplicate = await db.commercial_suppliers.find_one(
                {"normalized_name": normalized_name}, {"_id": 1}, session=session
            )
            supplier_id = purchase_draft.supplier_id
            if duplicate:
                existing_supplier = await db.commercial_suppliers.find_one(
                    {"normalized_name": normalized_name}, {"_id": 0}, session=session
                )
                if existing_supplier.get("id") != supplier_id:
                    raise ValueError("commercial_supplier_name_exists")
                if (
                    _normalize_reception_phone(existing_supplier.get("phone"))
                    != _normalize_reception_phone(command.new_supplier_phone)
                    or (
                        (existing_supplier.get("tax_identifier") or "").strip().upper()
                        != (command.new_supplier_tax_identifier or "").strip().upper()
                    )
                ):
                    raise ValueError("olive_reception_supplier_metadata_conflict")
            else:
                supplier_doc = {
                    "id": supplier_id, "name": command.new_supplier_name.strip(),
                    "phone": command.new_supplier_phone,
                    "tax_identifier": command.new_supplier_tax_identifier,
                    "notes": None, "normalized_name": normalized_name,
                    "active": True, "version": 1, "created_by": user["id"],
                    "created_at": now,
                }
                await db.commercial_suppliers.insert_one(supplier_doc, session=session)
                await db.commercial_audit_events.insert_one({
                    "id": supplier_audit_id, "entity_type": "commercial_supplier",
                    "entity_id": supplier_id, "action": "SUPPLIER_CREATED",
                    "actor_user_id": user["id"], "created_at": now,
                    "details": {"created_values": {
                        "name": supplier_doc["name"], "phone": supplier_doc["phone"],
                        "tax_identifier": supplier_doc["tax_identifier"], "notes": None,
                    }, "active": True, "source": "OLIVE_RECEPTION"},
                }, session=session)
        purchase_draft_final = purchase_draft.model_copy(update={"supplier_id": supplier_id})
        created = await create_olive_purchase_draft(
            db, purchase_draft_final, season_code=season_code,
            actor_user=user, actor_user_id=user["id"], purchase_id=purchase_id,
            audit_event_id=purchase_audit_id, created_at=now, session=session,
        )
        approved = await approve_olive_purchase(
            db, created["id"], approval, actor_user=user, actor_user_id=user["id"],
            created_at=now, session=session,
        )
        supplier = await db.commercial_suppliers.find_one(
            {"id": supplier_id}, {"_id": 0}, session=session
        )
        result = {"purchase": approved, "supplier": supplier,
                  "receipt_status": "RECEIVED", "batch_code": approved.get("batch_code")}
        await db.commercial_olive_reception_idempotency.insert_one({
            **idempotency_query,
            "request_fingerprint": request_fingerprint,
            "purchase_id": approved["id"],
            "supplier_id": supplier_id,
            "created_at": now,
        }, session=session)
        return result

    try:
        result = await run_transaction(operation)
        purchase = result.get("purchase") or {}
        supplier = result.get("supplier") or {}
        response.headers["X-Olive-Purchase-Kind"] = "SUPPLIER"
        response.headers["X-Olive-Purchase-Party-Type"] = "SUPPLIER"
        response.headers["X-Olive-Purchase-Party"] = quote(str(supplier.get("name") or ""))
        response.headers["X-Olive-Purchase-Code"] = str(purchase.get("document_number") or purchase.get("batch_code") or "")
        response.headers["X-Olive-Purchase-Olive-Kg"] = str(purchase.get("total_quantity_kg") or sum((line.quantity_kg for line in command.lines), Decimal("0")))
        return _safe(result)
    except DuplicateKeyError as exc:
        prior = await db.commercial_olive_reception_idempotency.find_one(
            idempotency_query, {"_id": 0}
        )
        if not prior:
            _raise_domain_error(exc)
        if prior.get("request_fingerprint") != request_fingerprint:
            raise HTTPException(409, "olive_reception_idempotency_payload_conflict")
        return _safe(await _load_olive_reception_result(prior))
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/olive-purchases", status_code=201)
async def create_olive_purchase(
    draft: OlivePurchaseDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_purchases")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.purchase_date.isoformat()) != season:
        raise HTTPException(422, "purchase_date_outside_active_season")
    purchase_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: create_olive_purchase_draft(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], purchase_id=purchase_id,
                audit_event_id=audit_id, created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/supplier-oil-purchases", status_code=201)
async def create_supplier_oil_purchase_route(
    draft: SupplierOilPurchaseDraft,
    user: dict = Depends(require_admin),
):
    """Record ready oil bought from a supplier; deliberately posts no stock movement."""
    _authorize(user, "commercial.manage_purchases")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.purchase_date.isoformat()) != season:
        raise HTTPException(422, "purchase_date_outside_active_season")
    purchase_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: create_supplier_oil_purchase(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], purchase_id=purchase_id,
                audit_event_id=audit_id, created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/supplier-oil-purchases/{purchase_id}/receive", status_code=201)
async def receive_supplier_oil_purchase_route(
    purchase_id: str,
    draft: SupplierOilReceiptDraft,
    user: dict = Depends(current_user),
):
    """Post a later physical receipt of a supplier oil purchase into a tank."""
    _authorize(user, "commercial.post_stock")
    await _require_commercial_ready()
    receipt_id, lot_id, movement_id, stock_audit_id, audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: receive_supplier_oil_purchase(
                db, purchase_id, draft, actor_user=user,
                actor_user_id=user["id"], receipt_id=receipt_id, lot_id=lot_id,
                movement_id=movement_id, audit_event_id=audit_id,
                stock_audit_event_id=stock_audit_id,
                received_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.put("/olive-purchases/{purchase_id}")
async def update_olive_purchase(
    purchase_id: str,
    draft: OlivePurchaseUpdate,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.edit_records")
    season, _ = await _require_commercial_ready()
    if season_of(draft.purchase_date.isoformat()) != season:
        raise HTTPException(422, "purchase_date_outside_active_season")
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: update_olive_purchase_draft(
                db, purchase_id, draft, actor_user=user,
                actor_user_id=user["id"], audit_event_id=str(uuid.uuid4()),
                updated_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/olive-purchases/{purchase_id}/cancel")
async def cancel_olive_purchase(
    purchase_id: str,
    command: CancelOlivePurchaseDraftCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.delete_records")
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: cancel_olive_purchase_draft(
                db, purchase_id, command, actor_user=user,
                actor_user_id=user["id"], audit_event_id=str(uuid.uuid4()),
                cancelled_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/olive-purchases")
async def list_olive_purchases(
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_olive_purchases.find(
        {}, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/olive-purchases/{purchase_id}/approve")
async def approve_purchase(
    purchase_id: str,
    command: ApproveOlivePurchaseCommand,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_purchases")
    await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: approve_olive_purchase(
                db, purchase_id, command, actor_user=user,
                actor_user_id=user["id"], created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/preproduction-samples", status_code=201)
async def create_preproduction_sample_route(
    draft: PreproductionSampleDraft,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.manage_preproduction_samples")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.trial_date.isoformat()) != season:
        raise HTTPException(422, "preproduction_trial_date_outside_active_season")
    sample_id, oil_lot_id, movement_id, movement_audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: create_preproduction_sample(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], sample_id=sample_id,
                oil_lot_id=oil_lot_id, movement_id=movement_id,
                movement_audit_id=movement_audit_id, created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/preproduction-samples/auto-complete", status_code=201)
async def auto_complete_preproduction_sample_route(
    command: AutoCompletePreproductionByBatchCommand,
    user: dict = Depends(current_user),
):
    """Create the zero-stock, analysis-only preproduction sample for a purchase code."""
    _authorize(user, "commercial.lab_record")
    _, season_code = await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: auto_complete_preproduction_sample_for_purchase(
                db, command.batch_code, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/preproduction-samples")
async def list_preproduction_samples(
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_preproduction_samples.find(
        {}, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/preproduction-samples/{sample_id}/cancel")
async def cancel_preproduction_sample_route(
    sample_id: str,
    command: CancelPreproductionSampleCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.manage_preproduction_samples")
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: cancel_preproduction_sample(
                db, sample_id, command.reason, actor_user=user,
                actor_user_id=user["id"], cancelled_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/production-runs", status_code=201)
async def create_production_run(
    draft: CommercialProductionDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_production")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.production_date.isoformat()) != season:
        raise HTTPException(422, "production_date_outside_active_season")
    production_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: complete_commercial_production(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], production_id=production_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/production-runs")
async def list_production_runs(
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_production_runs.find(
        {}, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/users/{target_user_id}/commercial-permissions")
async def get_commercial_permissions(
    target_user_id: str,
    user: dict = Depends(require_admin),
):
    _reject_public_auth_mode()
    target = await db.users.find_one(
        {"id": target_user_id}, {"_id": 0, "id": 1, "role": 1, "commercial_permissions": 1}
    )
    if not target:
        raise HTTPException(404, "user_not_found")
    return {
        "user_id": target_user_id,
        "role": target.get("role"),
        "permissions": sorted(set(target.get("commercial_permissions", []))),
    }


@router.post("/users/{target_user_id}/commercial-permissions")
async def assign_commercial_permissions(
    target_user_id: str,
    assignment: CommercialPermissionAssignment,
    user: dict = Depends(require_admin),
):
    """Admin-only assignment of narrowly scoped commercial duties to workers."""
    _reject_public_auth_mode()
    await _require_commercial_ready()
    permissions = sorted(set(assignment.permissions))
    now = datetime.now(timezone.utc)
    audit_id = str(uuid.uuid4())

    async def apply_assignment(session):
        target = await db.users.find_one(
            {"id": target_user_id}, {"_id": 0, "id": 1, "role": 1, "commercial_permissions": 1},
            session=session,
        )
        if not target:
            raise HTTPException(404, "user_not_found")
        if target.get("role") != "worker":
            raise HTTPException(422, "commercial_permissions_are_assigned_only_to_worker_accounts")
        updated = await db.users.update_one(
            {"id": target_user_id, "role": "worker"},
            {"$set": {"commercial_permissions": permissions,
                      "commercial_permissions_updated_by": user["id"],
                      "commercial_permissions_updated_at": now}},
            session=session,
        )
        if updated.matched_count != 1:
            raise ValueError("Target account changed; reload before assigning permissions")
        await db.commercial_audit_events.insert_one({
            "id": audit_id, "entity_type": "user",
            "entity_id": target_user_id, "action": "COMMERCIAL_PERMISSIONS_UPDATED",
            "actor_user_id": user["id"], "created_at": now,
            "details": {"previous_permissions": sorted(target.get("commercial_permissions", [])),
                        "new_permissions": permissions},
        }, session=session)
        return {"user_id": target_user_id, "permissions": permissions}

    return await run_transaction(apply_assignment)


@router.post("/quality-assessments", status_code=201)
async def create_quality_assessment(
    draft: QualityAssessmentDraft,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.lab_record")
    _, season_code = await _require_commercial_ready()
    assessment_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: record_oil_quality_assessment(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], assessment_id=assessment_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/quality-assessments/{assessment_id}/corrections", status_code=201)
async def correct_quality_assessment(
    assessment_id: str,
    draft: QualityAssessmentDraft,
    user: dict = Depends(current_user),
):
    """Submit a new analysis revision for independent review; preserve the approved record."""
    _authorize(user, "commercial.lab_record")
    _, season_code = await _require_commercial_ready()
    correction_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: record_oil_quality_assessment(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], assessment_id=correction_id,
                created_at=now, session=session,
                correction_of_assessment_id=assessment_id,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/quality-assessments/release", status_code=201)
async def release_quality_assessment(
    command: QualityReleaseCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.quality_release")
    _, season_code = await _require_commercial_ready()
    release_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: release_oil_quality_assessment(
                db, command, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], release_id=release_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)




@router.put("/quality-assessments/{assessment_id}")
async def update_quality_assessment(
    assessment_id: str,
    draft: QualityAssessmentUpdate,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.lab_record")
    _, season_code = await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: update_oil_quality_assessment(
                db, assessment_id, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], updated_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.delete("/quality-assessments/{assessment_id}")
async def delete_quality_assessment(
    assessment_id: str,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.lab_record")
    _, season_code = await _require_commercial_ready()
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: delete_oil_quality_assessment(
                db, assessment_id, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], deleted_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)

@router.get("/quality-assessments")
async def list_quality_assessments(
    lot_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"oil_lot_id": lot_id} if lot_id else {}
    docs = await db.commercial_quality_assessments.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    # Resolve internal user IDs to readable names before returning records to the UI.
    creator_ids = list({str(doc.get("created_by")) for doc in docs if doc.get("created_by")})
    users = await db.users.find(
        {"id": {"$in": creator_ids}},
        {"_id": 0, "id": 1, "full_name": 1, "username": 1},
    ).to_list(len(creator_ids)) if creator_ids else []
    names_by_id = {
        str(item["id"]): (item.get("full_name") or item.get("username") or "Utilisateur inconnu")
        for item in users
    }
    for doc in docs:
        doc["created_by_name"] = names_by_id.get(str(doc.get("created_by")), "Utilisateur inconnu")
    return _safe(docs)


@router.get("/lots")
async def list_commercial_lots(
    product_kind: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"product_kind": product_kind} if product_kind in {"OLIVE", "OIL"} else {}
    docs = await db.commercial_lots.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/lots/{lot_id}/adjust-balance")
async def adjust_ready_olive_lot_balance(
    lot_id: str,
    draft: OliveLotBalanceAdjustmentDraft,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.edit_records")
    if draft.target_quantity_kg == 0:
        _authorize(user, "commercial.delete_records")
    _, season_code = await _require_commercial_ready()
    adjustment_document_id, movement_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: adjust_olive_lot_balance(
                db, lot_id, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], adjustment_document_id=adjustment_document_id,
                stock_movement_id=movement_id, audit_event_id=audit_id,
                adjusted_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/stock-movements", status_code=201)
async def create_stock_movement(
    draft: StockMovementDraft,
    user: dict = Depends(current_user),
):
    """Reject direct ledger writes; movements must originate in their domain workflow."""
    _authorize(user, "commercial.post_stock")
    raise HTTPException(
        422,
        "stock_movements_must_be_posted_by_the_owning_purchase_production_internal_or_sales_workflow",
    )


@router.get("/oil-purchases")
async def list_customer_oil_purchases(
    customer_id: str | None = None,
    limit: int = Query(default=200, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"customer_id": customer_id} if customer_id else {}
    docs = await db.commercial_oil_purchase_documents.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/oil-purchases/customers/{customer_id}/statement")
async def get_customer_oil_purchase_statement(
    customer_id: str,
    user: dict = Depends(current_user),
):
    """Consolidated payable statement for oil and olives bought from a customer by the mill."""
    _authorize(user, "commercial.read")
    purchases = await db.commercial_oil_purchase_documents.find(
        {"customer_id": customer_id}, {"_id": 0}
    ).sort([("purchase_date", 1), ("document_number", 1)]).to_list(10000)
    purchase_ids = [item["id"] for item in purchases]
    payments = await db.commercial_oil_purchase_payments.find(
        {"customer_id": customer_id, "purchase_document_id": {"$in": purchase_ids}},
        {"_id": 0},
    ).sort([("payment_date", 1), ("document_number", 1)]).to_list(10000)

    def amount(value: Any) -> Decimal:
        if isinstance(value, Decimal128):
            return value.to_decimal()
        return Decimal(str(value or "0"))

    entries = []
    for purchase in purchases:
        entries.append({
            "date": purchase.get("purchase_date") or "",
            "entry_type": "PURCHASE",
            "document_number": purchase.get("document_number"),
            "traceability_code": purchase.get("traceability_code"),
            "product_kind": purchase.get("product_kind", "OIL"),
            "quantity_l": purchase.get("quantity_l"),
            "quantity_kg": purchase.get("quantity_kg"),
            "amount_tnd": purchase.get("agreed_amount_tnd", Decimal128("0")),
            "purchase_document_id": purchase.get("id"),
            "payment_method": None,
            "reference": None,
            "_sort": 0,
        })
    for payment in payments:
        entries.append({
            "date": payment.get("payment_date") or "",
            "entry_type": "PAYMENT",
            "document_number": payment.get("document_number"),
            "traceability_code": next(
                (item.get("traceability_code") for item in purchases
                 if item.get("id") == payment.get("purchase_document_id")), None
            ),
            "product_kind": payment.get("product_kind", "OIL"),
            "quantity_l": None,
            "quantity_kg": None,
            "amount_tnd": -amount(payment.get("amount_tnd")),
            "purchase_document_id": payment.get("purchase_document_id"),
            "payment_method": payment.get("method"),
            "reference": payment.get("reference"),
            "_sort": 1,
        })
    entries.sort(key=lambda item: (item["date"], item["_sort"], item.get("document_number") or ""))
    balance = Decimal("0")
    for entry in entries:
        balance += amount(entry["amount_tnd"])
        entry["balance_tnd"] = balance
        entry.pop("_sort", None)

    total_purchases = sum((amount(item.get("agreed_amount_tnd")) for item in purchases), Decimal("0"))
    total_paid = sum((amount(item.get("amount_tnd")) for item in payments), Decimal("0"))
    customer = purchases[0] if purchases else {}
    return _safe({
        "customer_id": customer_id,
        "customer_name": customer.get("customer_name"),
        "customer_phone": customer.get("customer_phone"),
        "purchase_count": len(purchases),
        "payment_count": len(payments),
        "total_purchases_tnd": total_purchases,
        "total_paid_tnd": total_paid,
        "outstanding_tnd": total_purchases - total_paid,
        "entries": entries,
    })


@router.get("/oil-purchases/{purchase_id}/payments")
async def list_customer_oil_purchase_payments(
    purchase_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_oil_purchase_payments.find(
        {"purchase_document_id": purchase_id}, {"_id": 0}
    ).sort([("created_at", -1), ("id", -1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/oil-purchases/{purchase_id}/payments", status_code=201)
async def create_customer_oil_purchase_payment(
    purchase_id: str,
    draft: OilPurchasePaymentDraft,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.manage_sales")
    _, season_code = await _require_commercial_ready()
    payment_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: record_oil_purchase_payment(
                db, purchase_id, draft, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                payment_id=payment_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-purchases/loads", status_code=201)
async def purchase_customer_olive_load_directly(
    draft: DirectOliveLoadPurchaseCommand,
    response: Response,
    user: dict = Depends(current_user),
):
    """Atomically buy a complete Oro Verde load directly into mill-owned GS stock.

    The customer-custody receipt is an internal stock-ledger primitive only; this
    endpoint does not create a user-facing Garde des clients workflow.
    """
    _authorize(user, "commercial.post_stock")
    _authorize(user, "commercial.manage_custody")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.purchase_date.isoformat()) != season:
        raise HTTPException(422, "customer_purchase_date_outside_active_season")
    if draft.initial_payment_amount is None:
        if draft.initial_payment_method is not None or draft.initial_payment_reference is not None or draft.initial_payment_date is not None:
            raise HTTPException(422, "initial_payment_details_require_a_positive_payment")
    else:
        if draft.initial_payment_amount > draft.agreed_amount:
            raise HTTPException(422, "initial_payment_exceeds_agreed_amount")
        if draft.initial_payment_method is None:
            raise HTTPException(422, "initial_payment_method_required")
        if draft.initial_payment_method in {"BANK_TRANSFER", "CHEQUE"} and not (draft.initial_payment_reference or "").strip():
            raise HTTPException(422, "initial_payment_reference_required")

    now = datetime.now(timezone.utc)
    newly_created = False
    stable = lambda label: str(uuid.uuid5(uuid.NAMESPACE_URL, f"oro-verde-direct-load-purchase:{draft.idempotency_key}:{label}"))

    async def operation(session):
        nonlocal newly_created
        idempotency_scope = f"{season_code}:{user['id']}"
        request_fingerprint = draft.model_dump(mode="json")
        prior = await db["commercial_direct_load_purchases"].find_one(
            {"idempotency_scope": idempotency_scope, "idempotency_key": draft.idempotency_key},
            {"_id": 0}, session=session,
        )
        if prior:
            if prior.get("request_fingerprint") != request_fingerprint:
                raise ValueError("Direct purchase idempotency key was already used for a different request")
            return prior["result"]
        source_load = await db.loads.find_one(
            {"id": draft.source_load_id, **(await season_filter()),
             "cancelled": {"$ne": True}, "ownership_transferred": {"$ne": True},
             "pressing": {"$ne": True}, "oil_kg": None},
            {"_id": 0, "id": 1, "code": 1, "phone": 1, "client_name": 1,
             "olive_kg": 1, "variety": 1, "custody_received_kg": 1},
            session=session,
        )
        if not source_load:
            raise ValueError("Source load is unavailable, already transferred, cancelled, or no longer eligible")
        received_raw = source_load.get("custody_received_kg", 0)
        received = received_raw.to_decimal() if hasattr(received_raw, "to_decimal") else Decimal(str(received_raw or 0))
        if received != 0:
            raise ValueError("A load already received through Garde des clients cannot be purchased through the direct route")
        quantity_raw = source_load.get("olive_kg", 0)
        quantity = quantity_raw.to_decimal() if hasattr(quantity_raw, "to_decimal") else Decimal(str(quantity_raw or 0))
        if quantity <= 0 or not str(source_load.get("variety") or "").strip():
            raise ValueError("Source load must have a positive quantity and a registered olive variety")

        # Move the original Oro Verde load to Annuler before creating
        # the mill purchase/ownership-transfer records. This is in the same
        # Mongo transaction: any later failure rolls this closure back.
        closed = await db.loads.update_one(
            {"id": source_load["id"], "cancelled": {"$ne": True},
             "ownership_transferred": {"$ne": True},
             "pressing": {"$ne": True}, "oil_kg": None},
            {"$set": {
                "cancelled": True,
                "cancel_reason": "Vendu a Huilerie",
                "cancelled_at": now,
                "cancelled_by": user["username"],
                "customer_available_olive_kg": Decimal128(Decimal("0")),
            }},
            session=session,
        )
        if closed.matched_count != 1:
            raise ValueError("The source Oro Verde load could not be moved to Annuler before purchase approval")

        receipt_draft = CustomerOliveCustodyReceiptDraft(
            customer_phone=source_load["phone"],
            receipt_date=draft.purchase_date,
            variety_id=str(source_load["variety"]).strip(),
            quantity_kg=quantity,
            source_load_id=source_load["id"],
            receiving_location_id=draft.receiving_location_id,
            customer_acknowledgement_reference=draft.customer_acknowledgement_reference.strip(),
            source_reference=f"Direct purchase from Oro Verde load {source_load.get('code')}",
            notes="Direct customer-to-mill ownership purchase; no Garde des clients workflow",
            idempotency_key=stable("receipt-key"),
        )
        receipt = await receive_customer_olive_custody(
            db, receipt_draft, season_code=season_code, actor_user=user,
            actor_user_id=user["id"], receipt_id=stable("receipt"),
            custody_owner_id=stable("custody-owner"), olive_lot_id=stable("olive-lot"),
            stock_movement_id=stable("receipt-stock"), audit_event_id=stable("receipt-audit"),
            created_at=now, session=session,
            allow_direct_purchase_cancelled_source=True,
        )
        movement_draft = InternalMovementDraft.model_validate({
            "movement_kind": "OWNERSHIP_TRANSFER",
            "product_kind": "OLIVE",
            "lot_id": receipt["olive_lot_id"],
            "quantity_kg": quantity,
            "source_location_id": draft.receiving_location_id,
            "destination_location_id": draft.receiving_location_id,
            "source_owner": {"kind": "CUSTOMER", "customer_id": receipt["customer_id"]},
            "destination_owner": {"kind": "MILL"},
            "idempotency_key": stable("ownership-movement-key"),
            "reason": f"Vendu a Huilerie — charge source {source_load.get('code')}",
            "consent_method": "DOCUMENT",
            "consent_reference": draft.customer_acknowledgement_reference.strip(),
            "consideration_type": "SALE",
            "consideration_amount": draft.agreed_amount,
            "initial_payment_amount": draft.initial_payment_amount,
            "initial_payment_method": draft.initial_payment_method,
            "initial_payment_reference": draft.initial_payment_reference,
            "initial_payment_date": draft.initial_payment_date,
        })
        movement = await create_internal_movement(
            db, movement_draft, season_code=season_code, actor_user=user,
            actor_user_id=user["id"], movement_document_id=stable("movement-document"),
            stock_movement_id=stable("ownership-stock"), audit_event_id=stable("ownership-audit"),
            created_at=now, session=session,
        )
        # This receipt is an internal stock-ledger source document, not a Garde des clients entry.
        await db["commercial_customer_custody_receipts"].update_one(
            {"id": receipt["id"], "status": "RECEIVED"},
            {"$set": {"status": "PURCHASED_DIRECTLY", "ownership_transfer_id": movement["id"]}},
            session=session,
        )
        # Complete the ownership-transfer metadata only after the purchase
        # and mill stock movement have been successfully recorded.
        await db.loads.update_one(
            {"id": source_load["id"], "cancelled": True,
             "cancel_reason": "Vendu a Huilerie"},
            {"$set": {
                "ownership_transferred": True,
                "ownership_transferred_at": now,
                "ownership_transfer_lot_id": receipt["olive_lot_id"],
                "ownership_transfer_document_id": movement["id"],
            }},
            session=session,
        )
        await db["commercial_audit_events"].insert_one({
            "id": stable("source-load-closed-audit"),
            "entity_type": "traditional_load",
            "entity_id": source_load["id"],
            "action": "LOAD_MARKED_SOLD_TO_MILL",
            "actor_user_id": user["id"],
            "created_at": now,
            "details": {
                "source_load_code": source_load.get("code"),
                "gs_traceability_code": receipt.get("batch_code"),
                "purchase_document_number": movement.get("customer_purchase_document_number"),
                "reason": "Vendu a Huilerie",
                "quantity_kg": Decimal128(quantity),
                "agreed_amount_tnd": Decimal128(draft.agreed_amount),
            },
        }, session=session)
        result = {
            "source_load_id": source_load["id"],
            "source_load_code": source_load.get("code"),
            "customer_name": source_load.get("client_name") or "Client",
            "gs_lot_id": receipt["olive_lot_id"],
            "gs_traceability_code": receipt.get("batch_code"),
            "ownership_transfer_id": movement["id"],
            "purchase_document_id": movement.get("customer_purchase_document_id"),
            "purchase_document_number": movement.get("customer_purchase_document_number"),
            "quantity_kg": Decimal128(quantity),
            "agreed_amount_tnd": Decimal128(draft.agreed_amount),
            "paid_amount_tnd": Decimal128(draft.initial_payment_amount or Decimal("0")),
            "outstanding_amount_tnd": Decimal128(draft.agreed_amount - (draft.initial_payment_amount or Decimal("0"))),
            "source_status": "CANCELLED",
            "source_reason": "Vendu a Huilerie",
        }
        newly_created = True
        await db["commercial_direct_load_purchases"].insert_one({
            "id": stable("direct-purchase-record"),
            "idempotency_scope": idempotency_scope,
            "idempotency_key": draft.idempotency_key,
            "request_fingerprint": request_fingerprint,
            "source_load_id": source_load["id"],
            "gs_lot_id": receipt["olive_lot_id"],
            "purchase_document_id": movement.get("customer_purchase_document_id"),
            "result": result,
            "created_by": user["id"],
            "created_at": now,
        }, session=session)
        return result

    try:
        result = await run_transaction(operation)
        if newly_created:
            response.headers["X-Olive-Purchase-Kind"] = "CUSTOMER"
            response.headers["X-Olive-Purchase-Party-Type"] = "CUSTOMER"
            response.headers["X-Olive-Purchase-Party"] = quote(str(result.get("customer_name") or "Client"))
            response.headers["X-Olive-Purchase-Code"] = str(result.get("purchase_document_number") or result.get("source_load_code") or "")
            response.headers["X-Olive-Purchase-Olive-Kg"] = str(result.get("quantity_kg") or "")
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/internal-movements")
async def list_internal_stock_movements(
    limit: int = Query(default=200, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    """List season-numbered internal transfer and ownership-change documents."""
    _authorize(user, "commercial.read")
    docs = await db.commercial_internal_movements.find(
        {}, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/internal-movements", status_code=201)
async def create_internal_stock_movement(
    draft: InternalMovementDraft,
    user: dict = Depends(current_user),
):
    """Create an internal transfer/ownership-change document and ledger posting atomically."""
    _authorize(user, "commercial.post_stock")
    _, season_code = await _require_commercial_ready()
    document_id, stock_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: create_internal_movement(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], movement_document_id=document_id,
                stock_movement_id=stock_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-custody/receipts/batch", status_code=201)
async def receive_customer_custody_olives_batch(
    draft: CustomerOliveCustodyReceiptBatchDraft,
    user: dict = Depends(require_admin),
):
    """Receive selected portions of one or more existing customer olive loads atomically."""
    _authorize(user, "commercial.manage_custody")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.receipt_date.isoformat()) != season:
        raise HTTPException(422, "custody_receipt_date_outside_active_season")
    now = datetime.now(timezone.utc)

    async def operation(session):
        created = []
        for item in draft.items:
            source_load = await db.loads.find_one(
                {"id": item.source_load_id, **(await season_filter()), "phone": draft.customer_phone,
                 "cancelled": {"$ne": True}, "pressing": {"$ne": True}, "oil_kg": None},
                {"_id": 0, "id": 1, "variety": 1},
                session=session,
            )
            if not source_load or not str(source_load.get("variety") or "").strip():
                raise ValueError("Every selected source load must belong to the customer and have a registered variety")
            item_key = uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"oro-verde-custody-batch:{draft.idempotency_key}:{item.source_load_id}",
            ).hex
            item_draft = CustomerOliveCustodyReceiptDraft(
                customer_phone=draft.customer_phone,
                receipt_date=draft.receipt_date,
                variety_id=str(source_load["variety"]).strip(),
                quantity_kg=item.quantity_kg,
                source_load_id=item.source_load_id,
                receiving_location_id=draft.receiving_location_id,
                customer_acknowledgement_reference=draft.customer_acknowledgement_reference,
                source_reference=draft.source_reference,
                notes=draft.notes,
                idempotency_key=item_key,
            )
            created.append(await receive_customer_olive_custody(
                db, item_draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], receipt_id=str(uuid.uuid4()),
                custody_owner_id=str(uuid.uuid4()), olive_lot_id=str(uuid.uuid4()),
                stock_movement_id=str(uuid.uuid4()), audit_event_id=str(uuid.uuid4()),
                created_at=now, session=session,
            ))
        return created

    try:
        result = await run_transaction(operation)
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-custody/receipts", status_code=201)
async def receive_customer_custody_olives(
    draft: CustomerOliveCustodyReceiptDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_custody")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.receipt_date.isoformat()) != season:
        raise HTTPException(422, "custody_receipt_date_outside_active_season")
    receipt_id, owner_id, lot_id, movement_id, audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()),
        str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: receive_customer_olive_custody(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], receipt_id=receipt_id,
                custody_owner_id=owner_id, olive_lot_id=lot_id,
                stock_movement_id=movement_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-custody/receipts/{receipt_id}/cancel")
async def cancel_customer_custody_receipt(
    receipt_id: str,
    command: CancelCustomerCustodyDocumentCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.delete_records")
    _authorize(user, "commercial.manage_custody")
    _season, season_code = await _require_commercial_ready()
    reversal_document_id, movement_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: cancel_customer_olive_custody_receipt(
                db, receipt_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                reversal_document_id=reversal_document_id,
                stock_movement_id=movement_id, audit_event_id=audit_id,
                cancelled_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-custody/receipts/{receipt_id}/correct")
async def correct_customer_custody_receipt(
    receipt_id: str,
    command: CorrectCustomerOliveCustodyReceiptCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.edit_records")
    _season, season_code = await _require_commercial_ready()
    _authorize(user, "commercial.manage_custody")
    if season_of(command.replacement.receipt_date.isoformat()) != _season:
        raise HTTPException(422, "custody_receipt_date_outside_active_season")
    reversal_document_id, reversal_movement_id, cancel_audit_id = (str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()))
    replacement_receipt_id, owner_id, lot_id, receipt_movement_id, replacement_audit_id = (
        str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    )
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: correct_customer_olive_custody_receipt(
                db, receipt_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                reversal_document_id=reversal_document_id,
                reversal_movement_id=reversal_movement_id,
                cancel_audit_event_id=cancel_audit_id,
                replacement_receipt_id=replacement_receipt_id,
                custody_owner_id=owner_id, olive_lot_id=lot_id,
                receipt_movement_id=receipt_movement_id,
                replacement_audit_event_id=replacement_audit_id,
                corrected_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/customer-custody/receipts")
async def list_customer_custody_receipts(
    customer_id: str | None = None,
    customer_phone: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"customer_id": customer_id} if customer_id else ({"customer_phone": customer_phone} if customer_phone else {})
    query["status"] = {"$ne": "PURCHASED_DIRECTLY"}
    docs = await db.commercial_customer_custody_receipts.find(
        query, {"_id": 0, "id": 1, "document_number": 1, "batch_code": 1, "customer_id": 1, "customer_phone": 1, "customer_name": 1, "olive_lot_id": 1, "source_load_id": 1, "source_load_code": 1, "variety_id": 1, "quantity_kg": 1, "receiving_location_id": 1, "receipt_date": 1, "customer_acknowledgement_reference": 1, "source_reference": 1, "status": 1, "version": 1, "created_at": 1}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.post("/customer-custody/releases", status_code=201)
async def release_customer_custody_oil(
    draft: CustomerOilCustodyReleaseDraft,
    user: dict = Depends(require_admin),
):
    _authorize(user, "commercial.manage_custody")
    season, season_code = await _require_commercial_ready()
    if season_of(draft.release_date.isoformat()) != season:
        raise HTTPException(422, "custody_release_date_outside_active_season")
    release_id, movement_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: release_customer_oil_custody(
                db, draft, season_code=season_code, actor_user=user,
                actor_user_id=user["id"], release_id=release_id,
                stock_movement_id=movement_id, audit_event_id=audit_id,
                created_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-custody/releases/{release_id}/cancel")
async def cancel_customer_custody_release(
    release_id: str,
    command: CancelCustomerCustodyDocumentCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.delete_records")
    _authorize(user, "commercial.manage_custody")
    _season, season_code = await _require_commercial_ready()
    reversal_document_id, movement_id, audit_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: cancel_customer_oil_custody_release(
                db, release_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                reversal_document_id=reversal_document_id,
                stock_movement_id=movement_id, audit_event_id=audit_id,
                cancelled_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.post("/customer-custody/releases/{release_id}/correct")
async def correct_customer_custody_release(
    release_id: str,
    command: CorrectCustomerOilCustodyReleaseCommand,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.edit_records")
    _season, season_code = await _require_commercial_ready()
    _authorize(user, "commercial.manage_custody")
    if season_of(command.replacement.release_date.isoformat()) != _season:
        raise HTTPException(422, "custody_release_date_outside_active_season")
    reversal_document_id, reversal_movement_id, cancel_audit_id = (str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()))
    replacement_release_id, receipt_movement_id, replacement_audit_id = (str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()))
    now = datetime.now(timezone.utc)
    try:
        result = await run_transaction(
            lambda session: correct_customer_oil_custody_release(
                db, release_id, command, season_code=season_code,
                actor_user=user, actor_user_id=user["id"],
                reversal_document_id=reversal_document_id,
                reversal_movement_id=reversal_movement_id,
                cancel_audit_event_id=cancel_audit_id,
                replacement_release_id=replacement_release_id,
                receipt_movement_id=receipt_movement_id,
                replacement_audit_event_id=replacement_audit_id,
                corrected_at=now, session=session,
            )
        )
        return _safe(result)
    except Exception as exc:
        _raise_domain_error(exc)


@router.get("/customer-custody/releases")
async def list_customer_custody_releases(
    customer_id: str | None = None,
    customer_phone: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"customer_id": customer_id} if customer_id else ({"customer_phone": customer_phone} if customer_phone else {})
    docs = await db.commercial_customer_custody_releases.find(
        query, {"_id": 0, "id": 1, "document_number": 1, "batch_code": 1, "customer_id": 1, "customer_phone": 1, "customer_name": 1, "oil_lot_id": 1, "source_tank_id": 1, "quantity_kg": 1, "release_date": 1, "customer_acknowledgement_reference": 1, "reason": 1, "status": 1, "version": 1, "created_at": 1}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/customer-custody/owners/{customer_id}/statement")
async def get_customer_custody_statement_route(
    customer_id: str,
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    try:
        return _safe(await get_customer_custody_statement(db, customer_id))
    except ValueError as exc:
        if "does not exist" in str(exc).lower():
            raise HTTPException(404, "customer_custody_owner_not_found") from exc
        raise HTTPException(409, str(exc)) from exc


@router.post("/customer-custody/owners/resolve")
async def resolve_customer_custody_owner_route(
    command: CustomerCustodyOwnerResolveCommand,
    user: dict = Depends(current_user),
):
    """Ensure a registered client has a stable custody-owner identity for ownership transfers."""
    _authorize(user, "commercial.post_stock")
    owner_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    try:
        owner = await run_transaction(
            lambda session: _get_or_create_custody_owner(
                db, command.customer_phone, owner_id,
                actor_user_id=user["id"], created_at=now, session=session,
            )
        )
        return _safe({
            "id": owner["id"], "client_phone": owner["client_phone"],
            "client_name": owner["client_name"], "active": owner.get("active", True),
            "version": owner.get("version", 1),
        })
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    except DuplicateKeyError as exc:
        raise HTTPException(409, "customer_custody_owner_conflict_retry") from exc


@router.get("/customer-custody/owners")
async def list_customer_custody_owners(
    limit: int = Query(default=500, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    docs = await db.commercial_custody_owners.find(
        {}, {"_id": 0, "id": 1, "client_phone": 1, "client_name": 1, "active": 1, "version": 1}
    ).sort([("client_name", 1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/stock-balances")
async def list_stock_balances(
    product_kind: str | None = None,
    location_id: str | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query: dict[str, Any] = {}
    if product_kind in {"OLIVE", "OIL"}:
        query["product_kind"] = product_kind
    if location_id:
        query["location_id"] = location_id
    docs = await db.commercial_stock_balances.find(
        query, {"_id": 0}
    ).sort([("product_kind", 1), ("lot_id", 1), ("owner.kind", 1), ("owner.customer_id", 1), ("location_id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/stock-movements")
async def list_stock_movements(
    lot_id: str | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    _authorize(user, "commercial.read")
    query = {"lot_id": lot_id} if lot_id else {}
    docs = await db.commercial_stock_movements.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)
    return _safe(docs)


@router.get("/audit-events")
async def list_commercial_audit_events(
    entity_type: str | None = None,
    entity_id: str | None = None,
    action: str | None = None,
    actor_user_id: str | None = None,
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=200, ge=1, le=1000),
    skip: int = Query(default=0, ge=0),
    user: dict = Depends(current_user),
):
    """Read-only audit journal with server-side filters and resolved actor labels."""
    _authorize(user, "commercial.view_audit")
    query: dict[str, Any] = {}
    if entity_type:
        query["entity_type"] = entity_type
    if entity_id:
        query["entity_id"] = entity_id
    if action:
        query["action"] = action
    if actor_user_id:
        query["actor_user_id"] = actor_user_id
    if q and q.strip():
        pattern = re.escape(q.strip())
        matching_users = await db.users.find(
            {"$or": [
                {"full_name": {"$regex": pattern, "$options": "i"}},
                {"username": {"$regex": pattern, "$options": "i"}},
            ]},
            {"_id": 0, "id": 1},
        ).to_list(1000)
        matching_actor_ids = [item["id"] for item in matching_users if item.get("id")]
        query["$or"] = [
            {"action": {"$regex": pattern, "$options": "i"}},
            {"entity_type": {"$regex": pattern, "$options": "i"}},
            {"entity_id": {"$regex": pattern, "$options": "i"}},
            {"actor_user_id": {"$regex": pattern, "$options": "i"}},
            {"actor_user_id": {"$in": matching_actor_ids}},
            {"details.document_number": {"$regex": pattern, "$options": "i"}},
            {"details.number": {"$regex": pattern, "$options": "i"}},
            {"details.code": {"$regex": pattern, "$options": "i"}},
            {"details.client_name": {"$regex": pattern, "$options": "i"}},
            {"details.name": {"$regex": pattern, "$options": "i"}},
            {"details.created_values.name": {"$regex": pattern, "$options": "i"}},
            {"details.previous_values.name": {"$regex": pattern, "$options": "i"}},
            {"details.new_values.name": {"$regex": pattern, "$options": "i"}},
            {"details.supplier_id": {"$regex": pattern, "$options": "i"}},
            {"details.buyer_id": {"$regex": pattern, "$options": "i"}},
            {"details.customer_id": {"$regex": pattern, "$options": "i"}},
            {"details.oil_lot_id": {"$regex": pattern, "$options": "i"}},
            {"details.lot_id": {"$regex": pattern, "$options": "i"}},
            {"details.invoice_number": {"$regex": pattern, "$options": "i"}},
            {"details.payment_number": {"$regex": pattern, "$options": "i"}},
            {"details.reversal_number": {"$regex": pattern, "$options": "i"}},
            {"details.previous_lines.variety_id": {"$regex": pattern, "$options": "i"}},
            {"details.new_lines.variety_id": {"$regex": pattern, "$options": "i"}},
            {"details.lines.variety_id": {"$regex": pattern, "$options": "i"}},
        ]
    docs = await db.commercial_audit_events.find(
        query, {"_id": 0}
    ).sort([("created_at", -1), ("id", 1)]).skip(skip).to_list(limit)

    actor_ids = sorted({
        item.get("actor_user_id") for item in docs if item.get("actor_user_id")
    })
    actor_names: dict[str, str] = {}
    if actor_ids:
        users = await db.users.find(
            {"id": {"$in": actor_ids}},
            {"_id": 0, "id": 1, "full_name": 1, "username": 1},
        ).to_list(len(actor_ids))
        actor_names = {
            item["id"]: (item.get("full_name") or item.get("username") or item["id"])
            for item in users if item.get("id")
        }
    for item in docs:
        actor_id = item.get("actor_user_id")
        item["actor_name"] = actor_names.get(actor_id, actor_id or "system")
    return _safe(docs)


@router.post("/reports/export.pdf")
async def export_commercial_report_pdf(
    payload: dict[str, Any],
    user: dict = Depends(current_user),
):
    """Create a styled, chart-rich GS report PDF matching the standard Oro Verde report."""
    _authorize(user, "commercial.read")
    rows = payload.get("rows")
    headers = payload.get("headers")
    summary = payload.get("summary") or []
    chart_rows = payload.get("chart") or []
    breakdown = payload.get("breakdown") or []
    if not isinstance(rows, list) or len(rows) > 5000 or not isinstance(headers, list) or len(headers) != 8:
        raise HTTPException(422, "invalid_commercial_report_export")
    if any(not isinstance(row, list) or len(row) != 8 for row in rows):
        raise HTTPException(422, "invalid_commercial_report_rows")
    if not isinstance(chart_rows, list) or len(chart_rows) > 120:
        raise HTTPException(422, "invalid_commercial_report_chart")

    import io
    from datetime import datetime, timezone
    from html import escape
    from pathlib import Path
    from math import ceil
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER, TA_LEFT
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.graphics.shapes import Drawing, Line, String, Rect, Circle
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable

    font_dir = Path(__file__).resolve().parent.parent / "fonts"
    regular, bold = "CommercialReportAmiri", "CommercialReportAmiriBold"
    if regular not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(regular, str(font_dir / "Amiri-Regular.ttf")))
    if bold not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(bold, str(font_dir / "Amiri-Bold.ttf")))

    def shape(value: Any) -> str:
        value = str(value if value is not None else "—")
        if any("\u0600" <= char <= "\u06ff" for char in value):
            import arabic_reshaper
            from bidi.algorithm import get_display
            return get_display(arabic_reshaper.reshape(value))
        return value

    def safe(value: Any) -> str:
        return escape(shape(value)).replace("\n", "<br/>")

    # Same blue / gold / green / cool-grey identity used by the standard Oro Verde PDF.
    navy = colors.HexColor("#24577D")
    blue = colors.HexColor("#3978C8")
    light_blue = colors.HexColor("#DCEBFA")
    pale_blue = colors.HexColor("#EFF6FC")
    gold = colors.HexColor("#D6A000")
    green = colors.HexColor("#78A95E")
    pale_gold = colors.HexColor("#FFF3CC")
    ink = colors.HexColor("#263746")
    muted = colors.HexColor("#64748B")
    border = colors.HexColor("#C9D5E1")
    white = colors.white
    teal = colors.HexColor("#15966B")
    orange = colors.HexColor("#E9823B")
    violet = colors.HexColor("#8064B5")

    title_style = ParagraphStyle("GSReportTitle", fontName=bold, fontSize=21, leading=26,
                                 alignment=TA_LEFT, textColor=blue, spaceAfter=2)
    subtitle_style = ParagraphStyle("GSReportSubtitle", fontName=regular, fontSize=8.5, leading=12,
                                    alignment=TA_LEFT, textColor=muted)
    section_style = ParagraphStyle("GSReportSection", fontName=bold, fontSize=12, leading=16,
                                   alignment=TA_LEFT, textColor=blue, spaceBefore=6, spaceAfter=5)
    chart_title_style = ParagraphStyle("GSChartTitle", fontName=bold, fontSize=9, leading=12,
                                       alignment=TA_CENTER, textColor=blue)
    card_label_style = ParagraphStyle("GSCardLabel", fontName=regular, fontSize=5, leading=6,
                                      alignment=TA_CENTER, textColor=white)
    card_value_style = ParagraphStyle("GSCardValue", fontName=bold, fontSize=9, leading=11,
                                      alignment=TA_CENTER, textColor=white)
    table_head_style = ParagraphStyle("GSTableHead", fontName=bold, fontSize=6.1, leading=7.4,
                                      alignment=TA_CENTER, textColor=navy)
    table_cell_style = ParagraphStyle("GSTableCell", fontName=regular, fontSize=5.9, leading=7.2,
                                      alignment=TA_CENTER, textColor=ink, wordWrap="CJK")
    table_total_style = ParagraphStyle("GSTableTotal", fontName=bold, fontSize=7.2, leading=9,
                                       alignment=TA_CENTER, textColor=navy)
    note_style = ParagraphStyle("GSNote", fontName=regular, fontSize=8, leading=11,
                                alignment=TA_CENTER, textColor=muted)

    def p(value: Any, style=table_cell_style):
        return Paragraph(safe(value), style)

    def card(label: Any, value: Any, color):
        item = Table([[Paragraph(safe(label), card_label_style)],
                      [Paragraph(safe(value), card_value_style)]],
                     colWidths=[44 * mm], rowHeights=[6 * mm, 8 * mm])
        item.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), color),
            ("BOX", (0, 0), (-1, -1), 0.5, color),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 3),
            ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        return item

    def report_table(headings, data_rows, widths, total_rows=0):
        rendered = [[p(value, table_head_style) for value in headings]]
        for index, row in enumerate(data_rows):
            style = table_total_style if total_rows and index >= len(data_rows) - total_rows else table_cell_style
            rendered.append([p(value, style) for value in row])
        if len(rendered) == 1:
            rendered.append([p("Aucune donnée") for _ in headings])
        table = Table(rendered, colWidths=widths, repeatRows=1, hAlign="CENTER")
        styles = [
            ("BACKGROUND", (0, 0), (-1, 0), light_blue),
            ("GRID", (0, 0), (-1, -1), 0.35, border),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 3),
            ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]
        body_end = len(rendered) - 1 - total_rows
        if body_end >= 1:
            styles.append(("ROWBACKGROUNDS", (0, 1), (-1, body_end), [white, pale_blue]))
        if total_rows:
            styles.extend([
                ("BACKGROUND", (0, len(rendered) - total_rows), (-1, -1), pale_blue),
                ("LINEABOVE", (0, len(rendered) - total_rows), (-1, len(rendered) - total_rows), 1, blue),
            ])
        table.setStyle(TableStyle(styles))
        return table

    def chart_drawing(values, labels, fill, kind="bar"):
        drawing = Drawing(170, 78)
        clean_values = [max(0.0, float(value or 0)) for value in values]
        clean_labels = [str(label) for label in labels]
        if not clean_values:
            clean_values, clean_labels = [0.0], ["—"]
        maximum = max(clean_values + [1.0]) * 1.15
        left, right, bottom, top = 22, 166, 18, 68
        plot_w, plot_h = right - left, top - bottom
        for tick in range(5):
            y = bottom + plot_h * tick / 4
            drawing.add(Line(left, y, right, y, strokeColor=border, strokeWidth=0.4))
            drawing.add(String(left - 4, y - 2, f"{maximum * tick / 4:.0f}",
                               fontName="Helvetica", fontSize=4.3, textAnchor="end", fillColor=muted))
        slot = plot_w / len(clean_values)
        points = []
        for index, value in enumerate(clean_values):
            x = left + slot * (index + 0.5)
            y = bottom + (value / maximum) * plot_h
            points.append((x, y))
            drawing.add(String(x, 9, clean_labels[index][:8], fontName="Helvetica",
                               fontSize=4.3, textAnchor="middle", fillColor=ink))
        if kind == "line":
            for (x1, y1), (x2, y2) in zip(points, points[1:]):
                drawing.add(Line(x1, y1, x2, y2, strokeColor=fill, strokeWidth=2))
            for x, y in points:
                drawing.add(Circle(x, y, 2.1, fillColor=fill, strokeColor=fill))
        else:
            width = min(5.5, max(1.8, slot * 0.58))
            for (x, y), value in zip(points, clean_values):
                drawing.add(Rect(x - width / 2, bottom, width, max(0.8, y - bottom),
                                 fillColor=fill, strokeColor=fill, strokeWidth=0.3))
        drawing.add(Line(left, bottom, right, bottom, strokeColor=muted, strokeWidth=0.6))
        return drawing

    def draw_footer(canvas, doc):
        canvas.saveState()
        page_width, _ = doc.pagesize
        canvas.setStrokeColor(border)
        canvas.setLineWidth(0.6)
        canvas.line(10 * mm, 10 * mm, page_width - 10 * mm, 10 * mm)
        canvas.setFont(regular, 7)
        canvas.setFillColor(muted)
        canvas.drawString(10 * mm, 5 * mm, "Oro Verde — Gestion commerciale")
        canvas.drawRightString(page_width - 10 * mm, 5 * mm, f"Page {doc.page}")
        canvas.restoreState()

    summary_items = [item for item in summary if isinstance(item, list) and len(item) == 2]
    summary_map = {str(item[0]): str(item[1]) for item in summary_items}
    title_text = payload.get("title") or "Rapport de gestion commerciale"
    period_text = payload.get("period") or ""
    page = A4
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=page, rightMargin=10*mm, leftMargin=10*mm,
                            topMargin=9*mm, bottomMargin=15*mm,
                            title="Rapport de gestion commerciale — Oro Verde", author="Oro Verde")

    cards = Table([[
        card("OLIVES ACHETÉES (KG)", summary_map.get("Olives achetées", summary_map.get("الزيتون المشتَرى", "—")), gold),
        card("PRODUCTION D'HUILE (L)", summary_map.get("Production d'huile", summary_map.get("الإنتاج", "—")), green),
        card("VOLUME VENDU (L)", summary_map.get("Volume vendu", summary_map.get("المبيعات", "—")), blue),
        card("VALEUR DES VENTES (TND)", summary_map.get("Valeur des ventes", summary_map.get("قيمة المبيعات", "—")), navy),
    ]], colWidths=[46*mm, 46*mm, 46*mm, 46*mm], hAlign="CENTER")
    cards.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"MIDDLE"),
                               ("LEFTPADDING",(0,0),(-1,-1),1),("RIGHTPADDING",(0,0),(-1,-1),1),
                               ("TOPPADDING",(0,0),(-1,-1),0),("BOTTOMPADDING",(0,0),(-1,-1),0)]))

    chart_labels = [str(item.get("period", "")) for item in chart_rows if isinstance(item, dict)]
    chart_specs = [
        ("ACHATS D'OLIVES (KG)", "achats", gold),
        ("PRODUCTION D'HUILE (L)", "production", green),
        ("VENTES D'HUILE (L)", "ventes", blue),
    ]
    chart_cells = []
    for chart_title, key, color in chart_specs:
        values = [item.get(key, 0) for item in chart_rows if isinstance(item, dict)]
        chart_cells.append([Paragraph(safe(chart_title), chart_title_style),
                            chart_drawing(values, chart_labels, color, "line")])
    chart_sections = []
    for chart_cell in chart_cells:
        section = Table([[chart_cell[0]], [chart_cell[1]]], colWidths=[60*mm], hAlign="CENTER")
        section.setStyle(TableStyle([
            ("VALIGN",(0,0),(-1,-1),"MIDDLE"),
            ("LEFTPADDING",(0,0),(-1,-1),1),("RIGHTPADDING",(0,0),(-1,-1),1),
            ("TOPPADDING",(0,0),(-1,-1),1),("BOTTOMPADDING",(0,0),(-1,-1),1),
        ]))
        chart_sections.append(section)

    operation_headings = ["Opération", "Nombre", "Quantité totale", "Montant total (TND)"]
    operation_rows = []
    for item in breakdown:
        if isinstance(item, dict):
            operation_rows.append([
                item.get("kind", "—"), item.get("count", 0),
                item.get("quantity", "—"), item.get("amount", "—"),
            ])

    story = [
        Paragraph(safe("ORO VERDE"), title_style),
        Paragraph(safe(title_text), section_style),
        Paragraph(safe(period_text), subtitle_style),
        Spacer(1, 4), HRFlowable(width="100%", thickness=1.5, color=blue),
        Spacer(1, 4), cards, Spacer(1, 4),
        Paragraph(safe("ÉVOLUTION DE L'ACTIVITÉ"), section_style),
        Table([[chart_sections[0], chart_sections[1], chart_sections[2]]],
              colWidths=[62*mm, 62*mm, 62*mm], hAlign="CENTER"), Spacer(1, 3),
        Paragraph(safe("SYNTHÈSE PAR TYPE D'OPÉRATION"), section_style),
        report_table(operation_headings, operation_rows, [40*mm, 25*mm, 60*mm, 55*mm]),
        Spacer(1, 8),
        Paragraph(safe("JOURNAL DÉTAILLÉ DES OPÉRATIONS GS"), section_style),
        report_table(headers, rows, [15*mm, 20*mm, 20*mm, 43*mm, 20*mm, 12*mm, 27*mm, 25*mm]),
    ]
    if not rows:
        story.append(Paragraph(safe("Aucune opération pour cette période / لا توجد عمليات خلال هذه الفترة"), note_style))
    doc.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)
    buffer.seek(0)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    filename = f"rapport-gestion-commerciale-{stamp}.pdf"
    return StreamingResponse(buffer, media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})

