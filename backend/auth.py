
import os

from datetime import datetime, timedelta, timezone

import bcrypt
import jwt


class AuthenticationError(Exception):
    """Raised when authentication fails."""


def validate_password(password):
    """Validate password requirements."""

    if not isinstance(password, str):
        raise ValueError("Password must be a string.")

    if len(password) < 8:
        raise ValueError(
            "Password must contain at least 8 characters."
        )

    if len(password.encode("utf-8")) > 72:
        raise ValueError(
            "Password must not exceed 72 UTF-8 bytes."
        )


def hash_password(password):
    """Hash a password using bcrypt."""

    validate_password(password)

    password_bytes = password.encode("utf-8")

    salt = bcrypt.gensalt(rounds=12)

    hashed = bcrypt.hashpw(
        password_bytes,
        salt,
    )

    return hashed.decode("utf-8")


def verify_password(password, password_hash):
    """Verify a password against its stored hash."""

    try:
        return bcrypt.checkpw(
            password.encode("utf-8"),
            password_hash.encode("utf-8"),
        )

    except (ValueError, TypeError, AttributeError):
        return False


def get_jwt_secret():
    """Retrieve the configured signing secret."""

    secret = os.getenv("JWT_SECRET")

    if not secret or len(secret) < 32:
        raise RuntimeError(
            "A secure JWT_SECRET must be configured."
        )

    return secret


def get_jwt_issuer():

    return os.getenv(
        "JWT_ISSUER",
        "nutritional-insights",
    )


def get_token_expiration():

    return int(
        os.getenv(
            "JWT_EXPIRATION_MINUTES",
            "60",
        )
    )


def create_access_token(user_id):
    """Create a signed JWT for an authenticated user."""

    now = datetime.now(timezone.utc)

    expiration = now + timedelta(
        minutes=get_token_expiration()
    )

    payload = {
        "sub": user_id,
        "iat": now,
        "exp": expiration,
        "iss": get_jwt_issuer(),
        "aud": "nutritional-insights-api",
    }

    return jwt.encode(
        payload,
        get_jwt_secret(),
        algorithm="HS256",
    )


def decode_access_token(token):
    """Validate a JWT and return its claims."""

    try:
        return jwt.decode(
            token,
            get_jwt_secret(),
            algorithms=["HS256"],
            issuer=get_jwt_issuer(),
            audience="nutritional-insights-api",
            options={
                "require": [
                    "sub",
                    "iat",
                    "exp",
                    "iss",
                    "aud",
                ]
            },
        )

    except jwt.ExpiredSignatureError:
        raise AuthenticationError(
            "Access token has expired."
        )

    except jwt.InvalidTokenError:
        raise AuthenticationError(
            "Invalid access token."
        )


def authenticate_request(req):
    """Extract and validate a Bearer token."""

    authorization = req.headers.get(
        "Authorization",
        "",
    )

    parts = authorization.split()

    if (
        len(parts) != 2
        or parts[0].lower() != "bearer"
    ):
        raise AuthenticationError(
            "Authentication is required."
        )

    return decode_access_token(parts[1])
