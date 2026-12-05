
from unittest.mock import patch

import pytest

from auth import AuthenticationError

from users import (
    normalize_email,
    create_user_id,
    public_profile,
    register_user,
    login_user,
)


def test_email_normalization():

    assert normalize_email(
        " Demo@Example.com "
    ) == "demo@example.com"


def test_invalid_email():

    with pytest.raises(ValueError):
        normalize_email("invalid-email")


def test_deterministic_user_id():

    email = "demo@example.com"

    assert create_user_id(email) == (
        create_user_id(email)
    )


def test_public_profile_excludes_password():

    user = {
        "id": "test-id",
        "username": "Demo",
        "email": "demo@example.com",
        "passwordHash": "secret-hash",
        "provider": "local",
        "createdAt": "2026-12-05",
    }

    profile = public_profile(user)

    assert "passwordHash" not in profile


@patch("users.get_users_container")
def test_registration(mock_container):

    result = register_user(
        "Demo",
        "demo@example.com",
        "NutritionDemo123!",
    )

    assert result["success"] is True

    assert "passwordHash" not in result["user"]

    document = (
        mock_container.return_value
        .create_item.call_args.kwargs["body"]
    )

    assert document["passwordHash"] != (
        "NutritionDemo123!"
    )

    assert document["passwordHash"].startswith(
        "$2b$"
    )


@patch("users.get_user_by_email")
def test_unknown_user_login(mock_user):

    mock_user.return_value = None

    with pytest.raises(AuthenticationError):
        login_user(
            "demo@example.com",
            "NutritionDemo123!",
        )
