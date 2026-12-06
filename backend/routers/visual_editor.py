from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from lib.auth import require_admin
from lib.db import db

router = APIRouter(prefix="/visual-editor", tags=["visual-editor"])
MAX_RULES = 300
MAX_HISTORY = 20
MAX_PAYLOAD_BYTES = 256 * 1024


class VisualRulesIn(BaseModel):
    rules: dict[str, dict] = Field(default_factory=dict)


def _public_state(document: dict | None) -> dict:
    document = document or {}
    return {
        "rules": document.get("rules", {}),
        "revision": int(document.get("revision", 0)),
        "updated_at": document.get("updated_at"),
        "history": [
            {"revision": item.get("revision"), "updated_at": item.get("updated_at"),
             "updated_by": item.get("updated_by")}
            for item in document.get("history", [])
        ],
    }


@router.get("")
async def get_visual_rules(_: dict = Depends(require_admin)):
    doc = await db.settings.find_one({"key": "visual_editor"}, {"_id": 0})
    return _public_state(doc)


@router.put("")
async def save_visual_rules(body: VisualRulesIn, request: Request, user: dict = Depends(require_admin)):
    import json

    rules = body.rules
    if len(rules) > MAX_RULES:
        raise HTTPException(413, "too_many_visual_rules")
    if len(json.dumps(rules, ensure_ascii=False).encode("utf-8")) > MAX_PAYLOAD_BYTES:
        raise HTTPException(413, "visual_rules_too_large")
    for key, rule in rules.items():
        if not isinstance(key, str) or "::" not in key or len(key) > 1200 or not isinstance(rule, dict):
            raise HTTPException(400, "invalid_visual_rule")
        if len(rule) > 12:
            raise HTTPException(400, "too_many_rule_properties")
        for name, value in rule.items():
            if name not in {"backgroundColor", "color", "fontSize", "borderRadius", "translateX", "translateY", "display", "text"}:
                raise HTTPException(400, "unsupported_visual_property")
            if name == "text" and (not isinstance(value, str) or len(value) > 500):
                raise HTTPException(400, "invalid_visual_text")
            if name in {"backgroundColor", "color"} and (not isinstance(value, str) or len(value) > 80):
                raise HTTPException(400, "invalid_visual_color")
            if name in {"fontSize", "borderRadius"} and (not isinstance(value, str) or len(value) > 30):
                raise HTTPException(400, "invalid_visual_dimension")
            if name in {"translateX", "translateY"} and (not isinstance(value, (int, float)) or abs(value) > 2000):
                raise HTTPException(400, "invalid_visual_position")
            if name == "display" and value not in {"none", "block"}:
                raise HTTPException(400, "invalid_visual_display")

    now = datetime.now(timezone.utc)
    previous = await db.settings.find_one({"key": "visual_editor"}, {"_id": 0}) or {}
    revision = int(previous.get("revision", 0)) + 1
    history = list(previous.get("history", []))
    if previous.get("rules"):
        history.append({
            "revision": int(previous.get("revision", 0)),
            "rules": previous["rules"],
            "updated_at": previous.get("updated_at"),
            "updated_by": previous.get("updated_by"),
        })
    history = history[-MAX_HISTORY:]
    await db.settings.update_one(
        {"key": "visual_editor"},
        {"$set": {
            "rules": rules, "revision": revision, "updated_at": now,
            "updated_by": user.get("username", "admin"), "history": history,
        }},
        upsert=True,
    )
    return {"ok": True, "revision": revision, "updated_at": now}


@router.post("/restore/{revision}")
async def restore_visual_revision(revision: int, user: dict = Depends(require_admin)):
    doc = await db.settings.find_one({"key": "visual_editor"}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "visual_revision_not_found")
    snapshot = next((item for item in doc.get("history", []) if item.get("revision") == revision), None)
    if not snapshot:
        raise HTTPException(404, "visual_revision_not_found")
    now = datetime.now(timezone.utc)
    history = list(doc.get("history", []))
    history.append({
        "revision": int(doc.get("revision", 0)), "rules": doc.get("rules", {}),
        "updated_at": doc.get("updated_at"), "updated_by": doc.get("updated_by"),
    })
    await db.settings.update_one(
        {"key": "visual_editor"},
        {"$set": {
            "rules": snapshot.get("rules", {}), "revision": int(doc.get("revision", 0)) + 1,
            "updated_at": now, "updated_by": user.get("username", "admin"),
            "history": history[-MAX_HISTORY:],
        }},
    )
    return {"ok": True, "revision": int(doc.get("revision", 0)) + 1, "updated_at": now}
