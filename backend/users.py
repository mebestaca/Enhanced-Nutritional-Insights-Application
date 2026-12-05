
import hashlib
import re

from datetime import datetime, timezone

from azure.cosmos.exceptions import (
    CosmosResourceNotFoundError,
    CosmosResourceExistsError,
)

from database import get_users_container

from auth import (
    AuthenticationError,
    hash_password,
    verify_password,
    create_access_token,
    get_token_expiration,
)


class UserAlreadyExistsError(Exception):
    """Raised when an email is already registered."""


def normalize_email(email):

    if not isinstance(email, str):
        raise ValueError("Email is required.")

    email = email.strip().lower()

    if (
        len(email) > 254
        or not re.fullmatch(
            r"[^@\s]+@[^@\s]+\.[^@\s]+",
            email,
        )
    ):
        raise ValueError(
            "A valid email address is required."
        )

    return email


def create_user_id(email):
    """Generate a deterministic ID for an email."""

    return hashlib.sha256(
        email.encode("utf-8")
    ).hexdigest()


def public_profile(user):

    return {
        "id": user["id"],
        "username": user["username"],
        "email": user["email"],
        "provider": user["provider"],
        "createdAt": user["createdAt"],
        "avatarUrl": user.get("avatarUrl"),
    }


def get_user_by_id(user_id):

    container = get_users_container()

    try:
        return container.read_item(
            item=user_id,
            partition_key=user_id,
        )

    except CosmosResourceNotFoundError:
        return None


def get_user_by_email(email):

    email = normalize_email(email)

    return get_user_by_id(
        create_user_id(email)
    )


def register_user(username, email, password):
    """Register a local email/password account."""

    if not isinstance(username, str):
        raise ValueError("Username is required.")

    username = username.strip()

    if not 2 <= len(username) <= 50:
        raise ValueError(
            "Username must contain 2 to 50 characters."
        )

    email = normalize_email(email)

    password_hash = hash_password(password)

    user_id = create_user_id(email)

    now = datetime.now(
        timezone.utc
    ).isoformat()

    user = {
        "id": user_id,
        "username": username,
        "email": email,
        "passwordHash": password_hash,
        "provider": "local",
        "createdAt": now,
        "updatedAt": now,
    }

    container = get_users_container()

    try:
        container.create_item(body=user)

    except CosmosResourceExistsError:
        raise UserAlreadyExistsError(
            "An account with this email already exists."
        )

    return {
        "success": True,
        "message": "Account created successfully.",
        "user": public_profile(user),
    }


def login_user(email, password):
    """Authenticate an email/password account."""

    user = get_user_by_email(email)

    if not user or not user.get("passwordHash"):
        raise AuthenticationError(
            "Invalid email or password."
        )

    if not verify_password(
        password,
        user["passwordHash"],
    ):
        raise AuthenticationError(
            "Invalid email or password."
        )

    token = create_access_token(
        user["id"]
    )

    return {
        "success": True,
        "message": "Login successful.",
        "accessToken": token,
        "tokenType": "Bearer",
        "expiresIn": (
            get_token_expiration() * 60
        ),
        "user": public_profile(user),
    }


def get_user_profile(user_id):
    """Retrieve the authenticated user's profile."""

    user = get_user_by_id(user_id)

    if not user:
        raise AuthenticationError(
            "User account was not found."
        )

    return {
        "success": True,
        "user": public_profile(user),
    }


def login_github_user(profile):
    """Create or authenticate a GitHub user."""

    github_id = str(profile["githubId"])

    email = normalize_email(profile["email"])

    username = str(
        profile.get("username") or "GitHub User"
    ).strip()[:50]

    user_id = hashlib.sha256(
        f"github:{github_id}".encode("utf-8")
    ).hexdigest()

    container = get_users_container()

    user = get_user_by_id(user_id)

    if not user:

        now = datetime.now(
            timezone.utc
        ).isoformat()

        user = {
            "id": user_id,
            "githubId": github_id,
            "username": username,
            "email": email,
            "avatarUrl": profile.get("avatarUrl"),
            "provider": "github",
            "createdAt": now,
            "updatedAt": now,
        }

        try:
            container.create_item(body=user)

        except CosmosResourceExistsError:

            user = get_user_by_id(user_id)

            if not user:
                raise RuntimeError(
                    "Unable to retrieve GitHub user."
                )

    token = create_access_token(user["id"])

    return {
        "success": True,
        "message": "GitHub login successful.",
        "accessToken": token,
        "tokenType": "Bearer",
        "expiresIn": (
            get_token_expiration() * 60
        ),
        "user": public_profile(user),
    }
