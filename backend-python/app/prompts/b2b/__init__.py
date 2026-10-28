"""
Prompts for B2B MagicMirror for Brands (B2B Implementation Plan, section 5).

``common`` holds the shared language lines and the vocabulary reference; the
recognition, filter, ranking and tone prompts build on it. Everything here is
static or deterministic so the system blocks stay byte-stable for prompt
caching (section 5.6).
"""
