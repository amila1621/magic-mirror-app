"""Test doubles for external services (Anthropic, FASHN). No network access."""

from tests.fakes.anthropic_fake import (
    FakeAnthropicClient,
    api_status_error,
    make_response,
    status_error,
    text_block,
    tool_use_block,
)
from tests.fakes.fashn_fake import fashn_transport

__all__ = [
    "FakeAnthropicClient",
    "api_status_error",
    "fashn_transport",
    "make_response",
    "status_error",
    "text_block",
    "tool_use_block",
]
