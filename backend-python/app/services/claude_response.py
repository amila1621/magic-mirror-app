"""
Helpers for reading Anthropic Messages API responses.

The SDK (2.x, API version 2026-10-21) types ``Message.content`` as a list of
heterogeneous content blocks (text, thinking, tool_use, server tool results,
...). Code that did ``message.content[0].text`` assumed the first block is
always text, which only holds when no thinking/tool blocks are returned.
"""

from typing import Any


def message_text(message: Any) -> str:
    """Return the text of the first ``text`` block in a Message.

    For a text-only response (the only shape this app requests today) this is
    identical to ``message.content[0].text``. Leading non-text blocks such as
    ``thinking`` are skipped instead of raising AttributeError.

    Raises:
        ValueError: if the message contains no text block at all.
    """
    for block in message.content or []:
        if getattr(block, "type", None) == "text":
            return block.text
    raise ValueError(
        "Claude response contained no text block "
        f"(stop_reason={getattr(message, 'stop_reason', None)!r})"
    )
