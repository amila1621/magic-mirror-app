"""
Platform admin accounts from the server shell (docs/B2B Implementation Plan.md
section 12). Run inside the api container:

    docker exec -it fashion_insight_api python -m app.cli.platform_admin create \
        --email you@example.com --name "Your Name"
    docker exec -it fashion_insight_api python -m app.cli.platform_admin reset --email you@example.com

Both print a single-use setup link (valid 24 h) to this terminal only. Open it
in a browser to set a password and an authenticator app. The link is a
credential: do not paste it into chat, tickets or email. ``reset`` is the way
back in after a lost phone or password: it clears both factors and ends every
session of that admin.
"""

import argparse
import asyncio
import sys

from app.core.b2b_errors import B2BError
from app.core.database import AsyncSessionLocal
from app.core.platform_audit import platform_audit
from app.core.platform_tokens import platform_available
from app.services import platform_admin_service as platform


async def _run(args: argparse.Namespace) -> int:
    if not platform_available():
        print(
            "The admin area is not configured: set B2B_ENABLED, B2B_PLATFORM_SECRET and "
            "B2B_PLATFORM_TOTP_KEY (see .env.example).",
            file=sys.stderr,
        )
        return 2
    async with AsyncSessionLocal() as db:
        try:
            if args.command == "create":
                link = await platform.create_admin(db, args.email, args.name)
            else:
                link = await platform.reset_admin(db, await platform.get_admin_by_email(db, args.email))
        except B2BError as exc:
            print(f"Error: {exc.message}", file=sys.stderr)
            return 1
    platform_audit(f"platform_admin_{args.command}_cli", None, target_admin_id=link.admin.id)
    print(f"Admin {link.admin.email}: open this link within 24 hours (it works once):\n")
    print(link.url)
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage Magic Mirror platform admins")
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("create", help="Create an admin and print a setup link")
    create.add_argument("--email", required=True)
    create.add_argument("--name")
    reset = sub.add_parser("reset", help="Reset an admin's password and authenticator")
    reset.add_argument("--email", required=True)
    sys.exit(asyncio.run(_run(parser.parse_args())))


if __name__ == "__main__":
    main()
