"""画像读写：模型抽取的字段先进入 pending，用户确认后才转正。骨架用内存存储。"""

from __future__ import annotations

from typing import Any

from ..schemas import BodyMeasurements, UserProfile
from .errors import guard, ok

# 生产环境应替换为关系型 + 加密存储，身材数据单独授权、可删除、日志脱敏
_STORE: dict[str, UserProfile] = {}


def _get(user_id: str) -> UserProfile:
    if user_id not in _STORE:
        _STORE[user_id] = UserProfile(user_id=user_id)
    return _STORE[user_id]


@guard("profile_read")
def profile_read(user_id: str) -> Any:
    return ok(_get(user_id).model_dump())


@guard("profile_write")
def profile_write(user_id: str, patch: dict[str, Any], confirmed: bool = False) -> Any:
    """confirmed=False 只写 pending；用户确认后才合并进正式画像。"""
    profile = _get(user_id)
    if not confirmed:
        profile.pending.update(patch)
        return ok({"status": "pending", "pending": profile.pending})
    _apply(profile, patch)
    profile.pending = {key: value for key, value in profile.pending.items() if key not in patch}
    return ok({"status": "committed", "profile": profile.model_dump()})


def confirm_pending(user_id: str) -> UserProfile:
    """确认全部待定字段（供接口层在用户明确同意后调用）。"""
    profile = _get(user_id)
    _apply(profile, profile.pending)
    profile.pending = {}
    return profile


def _apply(profile: UserProfile, patch: dict[str, Any]) -> None:
    body_patch = patch.get("body") or {}
    if body_patch:
        merged = profile.body.model_dump()
        merged.update({key: value for key, value in body_patch.items() if value is not None})
        profile.body = BodyMeasurements(**merged)
    for key in ("usual_size", "style_prefs", "budget", "material_allergy", "return_reasons", "wardrobe"):
        if key in patch and patch[key] not in (None, [], ""):
            setattr(profile, key, patch[key])