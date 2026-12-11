"""
Fake async Anthropic client.

Built from plain objects (SimpleNamespace), not SDK classes, so it behaves the
same whichever anthropic SDK version is installed. It mimics only the surface
our code uses: ``await client.messages.create(**kwargs)`` returning an object
with ``.content``, ``.stop_reason``, ``.usage`` and ``.model``.

Usage:
    fake = FakeAnthropicClient()
    fake.queue_text('{"outfit_detected": true}')
    fake.queue_error(status_error(529))
    ...
    fake.calls[0]["model"]  # kwargs of the first create() call
"""

from __future__ import annotations

import copy
from types import SimpleNamespace
from typing import Any, Callable, Iterable, List, Optional, Union

import httpx

DEFAULT_MODEL = "claude-fake-model"


def text_block(text: str) -> SimpleNamespace:
    return SimpleNamespace(type="text", text=text)


def tool_use_block(
    name: str, input: dict, id: str = "toolu_fake_1"
) -> SimpleNamespace:  # noqa: A002
    return SimpleNamespace(type="tool_use", id=id, name=name, input=input)


def make_response(
    content: Union[str, Iterable[SimpleNamespace]],
    *,
    model: str = DEFAULT_MODEL,
    stop_reason: str = "end_turn",
    input_tokens: int = 10,
    output_tokens: int = 20,
    cache_creation_input_tokens: int = 0,
    cache_read_input_tokens: int = 0,
) -> SimpleNamespace:
    """Build a Messages API-shaped response. A str becomes one text block."""
    blocks = [text_block(content)] if isinstance(content, str) else list(content)
    return SimpleNamespace(
        id="msg_fake",
        type="message",
        role="assistant",
        model=model,
        content=blocks,
        stop_reason=stop_reason,
        stop_sequence=None,
        usage=SimpleNamespace(
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cache_creation_input_tokens=cache_creation_input_tokens,
            cache_read_input_tokens=cache_read_input_tokens,
        ),
    )


class FakeStatusError(Exception):
    """SDK-agnostic API error: carries ``status_code`` like the SDK's APIStatusError.

    Use it for code that inspects ``getattr(e, "status_code")`` rather than the
    exception class.
    """

    def __init__(self, status_code: int, message: str = "fake API error"):
        super().__init__(f"Error code: {status_code} - {message}")
        self.status_code = status_code
        self.message = message


def status_error(status_code: int, message: str = "fake API error") -> FakeStatusError:
    return FakeStatusError(status_code, message)


def api_status_error(status_code: int, message: str = "fake API error") -> Exception:
    """Build a real ``anthropic`` status error (RateLimitError for 429, etc.).

    Uses the public constructor ``(message, *, response, body)``, which is the
    same in anthropic 0.25 and 2.x. Needed for code that uses ``isinstance``
    checks against SDK exception classes.
    """
    import anthropic

    classes = {
        400: "BadRequestError",
        401: "AuthenticationError",
        403: "PermissionDeniedError",
        404: "NotFoundError",
        429: "RateLimitError",
    }
    name = classes.get(status_code)
    if name is None:
        name = "InternalServerError" if status_code >= 500 else "APIStatusError"
    cls = getattr(anthropic, name)
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    response = httpx.Response(status_code, request=request)
    body = {"type": "error", "error": {"type": "fake_error", "message": message}}
    return cls(message, response=response, body=body)


Responder = Callable[[dict], Any]


def _sdk_create_params() -> Optional[frozenset]:
    """Keyword names the installed SDK's ``AsyncMessages.create`` accepts, or
    None if that cannot be read. A fake that accepts anything hid a real bug
    (``temperature`` is not a parameter in anthropic 2.x), so the fake rejects
    what the real client would reject."""
    try:
        import inspect

        from anthropic.resources.messages import AsyncMessages
    except Exception:  # SDK layout changed: skip the check rather than guess
        return None
    params = inspect.signature(AsyncMessages.create).parameters
    return frozenset(name for name in params if name != "self")


_SDK_CREATE_PARAMS = _sdk_create_params()


class _FakeMessages:
    def __init__(self, client: "FakeAnthropicClient"):
        self._client = client

    async def create(self, **kwargs: Any) -> SimpleNamespace:
        if _SDK_CREATE_PARAMS is not None:
            unknown = sorted(set(kwargs) - _SDK_CREATE_PARAMS)
            if unknown:
                raise TypeError(
                    "AsyncMessages.create() got unexpected keyword argument(s) "
                    f"{unknown} (not accepted by the installed anthropic SDK)"
                )
        self._client.calls.append(copy.deepcopy(kwargs))
        if self._client._queue:
            item = self._client._queue.pop(0)
        elif self._client.default is not None:
            item = self._client.default
        else:
            raise AssertionError(
                "FakeAnthropicClient: messages.create called with nothing queued "
                f"(call #{len(self._client.calls)}, model={kwargs.get('model')!r})"
            )
        if callable(item) and not isinstance(item, SimpleNamespace):
            item = item(kwargs)
        if isinstance(item, BaseException):
            raise item
        if isinstance(item, str):
            item = make_response(item, model=kwargs.get("model", DEFAULT_MODEL))
        return item


class FakeAnthropicClient:
    """Stand-in for ``AsyncAnthropic``. Records every ``messages.create`` call."""

    def __init__(self, *responses: Any, default: Any = None, **init_kwargs: Any):
        self.init_kwargs = init_kwargs
        self.calls: List[dict] = []
        self._queue: List[Any] = list(responses)
        self.default = default
        self.messages = _FakeMessages(self)
        self.options: List[dict] = []

    def with_options(self, **options: Any) -> "FakeAnthropicClient":
        """Like the SDK's per-request override; records the options and
        returns this same client so queued responses still apply."""
        self.options.append(options)
        return self

    # queue helpers --------------------------------------------------------
    def queue(self, *items: Any) -> "FakeAnthropicClient":
        """Queue responses: str (text), response object, exception, or callable."""
        self._queue.extend(items)
        return self

    def queue_text(self, *texts: str) -> "FakeAnthropicClient":
        return self.queue(*texts)

    def queue_error(self, *errors: BaseException) -> "FakeAnthropicClient":
        return self.queue(*errors)

    @property
    def pending(self) -> int:
        return len(self._queue)

    @property
    def last_call(self) -> Optional[dict]:
        return self.calls[-1] if self.calls else None


class FakeAnthropicFactory:
    """Replaces the ``AsyncAnthropic`` name in a module.

    Every construction returns the same shared fake client so tests can queue
    responses before the service creates its client.
    """

    def __init__(self, client: FakeAnthropicClient):
        self.client = client
        self.constructed_with: List[dict] = []

    def __call__(self, *args: Any, **kwargs: Any) -> FakeAnthropicClient:
        self.constructed_with.append(kwargs)
        self.client.init_kwargs = kwargs
        return self.client
