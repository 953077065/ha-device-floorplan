"""Reading registry entries without Home Assistant's compatibility shim (GitHub #33)."""

from __future__ import annotations

from typing import Any


def own_attr(obj: Any, key: str, default: Any = None) -> Any:
    """An attribute a registry entry really has, read without Home Assistant's compatibility shim.

    Asking an entry for an attribute it doesn't have (a ChildDeviceEntry's model, a field an older or newer HA lacks)
    makes HA 2026.9+ walk the Python stack to report the old use, about 17 ms each. Done for every device at every
    refresh, that froze Home Assistant for 20 s or more per plan edit on a Raspberry Pi (#33). DF's own ChildDevice
    is asked the normal way, so its fallback to the parent device still works.
    """
    if getattr(type(obj), "_df_child", False):
        val = getattr(obj, key, None)
        return default if val is None else val
    try:
        return object.__getattribute__(obj, key)
    except AttributeError:
        return default
