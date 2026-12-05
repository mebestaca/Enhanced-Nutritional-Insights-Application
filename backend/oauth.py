
import os
import secrets
import hmac

from urllib.parse import urlencode

import requests

from auth import AuthenticationError


GITHUB_AUTHORIZE_URL = (
    "https://github.com/login/oauth/authorize"
)

GITHUB_TOKEN_URL = (
    "https://github.com/login/oauth/access_token"
)

GITHUB_API_URL = "https://api.github.com"


def required_setting(name):

    value = os.getenv(name)

    if not value:
        raise RuntimeError(
            f"{name} is not configured."
        )

    return value


def generate_state():
    """Generate a random OAuth state value."""

    return secrets.token_urlsafe(32)


def validate_state(expected, received):
    """Protect against OAuth CSRF attacks."""

    if not expected or not received:
        raise AuthenticationError(
            "OAuth state is missing."
        )

    if not hmac.compare_digest(
        expected,
        received,
    ):
        raise AuthenticationError(
            "Invalid OAuth state."
        )


def build_authorization_url(state):
    """Create the GitHub authorization URL."""

    parameters = {
        "client_id": required_setting(
            "GITHUB_CLIENT_ID"
        ),
        "redirect_uri": required_setting(
            "GITHUB_CALLBACK_URL"
        ),
        "scope": "read:user user:email",
        "state": state,
    }

    return (
        GITHUB_AUTHORIZE_URL
        + "?"
        + urlencode(parameters)
    )


def exchange_code(code):
    """Exchange an authorization code for a token."""

    if not code:
        raise AuthenticationError(
            "GitHub authorization code is missing."
        )

    response = requests.post(
        GITHUB_TOKEN_URL,
        data={
            "client_id": required_setting(
                "GITHUB_CLIENT_ID"
            ),
            "client_secret": required_setting(
                "GITHUB_CLIENT_SECRET"
            ),
            "code": code,
            "redirect_uri": required_setting(
                "GITHUB_CALLBACK_URL"
            ),
        },
        headers={
            "Accept": "application/json",
        },
        timeout=15,
    )

    response.raise_for_status()

    data = response.json()

    token = data.get("access_token")

    if not token:
        raise AuthenticationError(
            "GitHub authorization failed."
        )

    return token


def get_github_profile(access_token):
    """Retrieve GitHub profile and verified email."""

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    profile_response = requests.get(
        f"{GITHUB_API_URL}/user",
        headers=headers,
        timeout=15,
    )

    profile_response.raise_for_status()

    profile = profile_response.json()

    email_response = requests.get(
        f"{GITHUB_API_URL}/user/emails",
        headers=headers,
        timeout=15,
    )

    email_response.raise_for_status()

    emails = email_response.json()

    verified_email = next(
        (
            item["email"]
            for item in emails
            if item.get("primary")
            and item.get("verified")
        ),
        None,
    )

    if not verified_email:
        raise AuthenticationError(
            "A verified GitHub email is required."
        )

    if not profile.get("id"):
        raise AuthenticationError(
            "GitHub user ID is missing."
        )

    return {
        "githubId": str(profile["id"]),
        "username": (
            profile.get("name")
            or profile.get("login")
            or "GitHub User"
        ),
        "email": verified_email,
        "avatarUrl": profile.get("avatar_url"),
    }
