
from unittest.mock import Mock

import pytest

from auth import (
    AuthenticationError,
    hash_password,
    verify_password,
    create_access_token,
    decode_access_token,
    authenticate_request,
)


@pytest.fixture(autouse=True)
def configure_jwt(monkeypatch):

    monkeypatch.setenv(
        "JWT_SECRET",
        "test-secret-" + ("x" * 64),
    )

    monkeypatch.setenv(
        "JWT_EXPIRATION_MINUTES",
        "60",
    )

    monkeypatch.setenv(
        "JWT_ISSUER",
        "nutritional-insights",
    )


def test_password_hashing():

    password = "NutritionDemo123!"

    hashed = hash_password(password)

    assert hashed != password
    assert hashed.startswith("$2b$")


def test_correct_password():

    hashed = hash_password("NutritionDemo123!")

    assert verify_password(
        "NutritionDemo123!",
        hashed,
    )


def test_incorrect_password():

    hashed = hash_password("NutritionDemo123!")

    assert not verify_password(
        "WrongPassword",
        hashed,
    )


def test_short_password():

    with pytest.raises(ValueError):
        hash_password("short")


def test_token_creation():

    token = create_access_token("test-user")

    claims = decode_access_token(token)

    assert claims["sub"] == "test-user"


def test_invalid_token():

    with pytest.raises(AuthenticationError):
        decode_access_token("invalid-token")


def test_expired_token(monkeypatch):

    monkeypatch.setenv(
        "JWT_EXPIRATION_MINUTES",
        "-1",
    )

    token = create_access_token("test-user")

    with pytest.raises(AuthenticationError):
        decode_access_token(token)


def test_missing_authorization():

    req = Mock()

    req.headers = {}

    with pytest.raises(AuthenticationError):
        authenticate_request(req)


def test_valid_authorization():

    token = create_access_token("test-user")

    req = Mock()

    req.headers = {
        "Authorization": f"Bearer {token}"
    }

    claims = authenticate_request(req)

    assert claims["sub"] == "test-user"
