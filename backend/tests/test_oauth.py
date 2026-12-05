
import hashlib

from unittest.mock import Mock, patch
from urllib.parse import urlparse, parse_qs

import pytest

from auth import AuthenticationError

from oauth import (
    generate_state,
    validate_state,
    build_authorization_url,
    exchange_code,
    get_github_profile,
)

from users import login_github_user


# ==============================================
# TEST ENVIRONMENT CONFIGURATION
# ==============================================


@pytest.fixture(autouse=True)
def configure_environment(monkeypatch):

    monkeypatch.setenv(
        "GITHUB_CLIENT_ID",
        "test-client-id",
    )

    monkeypatch.setenv(
        "GITHUB_CLIENT_SECRET",
        "test-client-secret",
    )

    monkeypatch.setenv(
        "GITHUB_CALLBACK_URL",
        "http://localhost:7071/api/auth/github/callback",
    )

    monkeypatch.setenv(
        "FRONTEND_URL",
        "http://localhost:3000",
    )

    monkeypatch.setenv(
        "JWT_SECRET",
        "test-secret-for-oauth-testing-only-123456789",
    )

    monkeypatch.setenv(
        "JWT_EXPIRATION_MINUTES",
        "60",
    )

    monkeypatch.setenv(
        "JWT_ISSUER",
        "nutritional-insights",
    )


# ==============================================
# OAUTH STATE TESTS
# ==============================================


def test_generate_state_is_unique():

    first = generate_state()
    second = generate_state()

    assert isinstance(first, str)
    assert len(first) > 0
    assert first != second


def test_validate_matching_state():

    state = generate_state()

    validate_state(state, state)


def test_validate_invalid_state():

    with pytest.raises(AuthenticationError):

        validate_state(
            "expected-state",
            "incorrect-state",
        )


def test_validate_missing_state():

    with pytest.raises(AuthenticationError):

        validate_state(
            None,
            "received-state",
        )


# ==============================================
# AUTHORIZATION URL TEST
# ==============================================


def test_build_authorization_url():

    state = generate_state()

    url = build_authorization_url(state)

    parsed = urlparse(url)

    parameters = parse_qs(parsed.query)

    assert parsed.scheme == "https"
    assert parsed.netloc == "github.com"

    assert parsed.path == (
        "/login/oauth/authorize"
    )

    assert parameters["client_id"] == [
        "test-client-id"
    ]

    assert parameters["state"] == [state]

    assert parameters["redirect_uri"] == [
        "http://localhost:7071/api/auth/github/callback"
    ]

    scopes = parameters["scope"][0].split()

    assert "read:user" in scopes
    assert "user:email" in scopes


# ==============================================
# GITHUB TOKEN EXCHANGE TESTS
# ==============================================


@patch("oauth.requests.post")
def test_exchange_code_success(mock_post):

    response = Mock()

    response.json.return_value = {
        "access_token": "mock-github-token",
        "token_type": "bearer",
    }

    mock_post.return_value = response

    token = exchange_code("mock-auth-code")

    assert token == "mock-github-token"

    mock_post.assert_called_once()

    response.raise_for_status.assert_called_once()


@patch("oauth.requests.post")
def test_exchange_code_failure(mock_post):

    response = Mock()

    response.json.return_value = {
        "error": "bad_verification_code",
    }

    mock_post.return_value = response

    with pytest.raises(AuthenticationError):

        exchange_code("invalid-code")


# ==============================================
# GITHUB PROFILE TESTS
# ==============================================


@patch("oauth.requests.get")
def test_get_github_profile_success(mock_get):

    profile_response = Mock()

    profile_response.json.return_value = {
        "id": 123456,
        "login": "githubdemo",
        "name": "GitHub Demo",
        "avatar_url": (
            "https://example.com/avatar.png"
        ),
    }

    email_response = Mock()

    email_response.json.return_value = [
        {
            "email": "githubdemo@example.com",
            "primary": True,
            "verified": True,
        }
    ]

    mock_get.side_effect = [
        profile_response,
        email_response,
    ]

    profile = get_github_profile(
        "mock-github-token"
    )

    assert profile["githubId"] == "123456"

    assert profile["username"] == "GitHub Demo"

    assert profile["email"] == (
        "githubdemo@example.com"
    )

    assert profile["avatarUrl"] == (
        "https://example.com/avatar.png"
    )

    assert mock_get.call_count == 2


@patch("oauth.requests.get")
def test_get_github_profile_unverified_email(
    mock_get,
):

    profile_response = Mock()

    profile_response.json.return_value = {
        "id": 123456,
        "login": "githubdemo",
        "name": "GitHub Demo",
    }

    email_response = Mock()

    email_response.json.return_value = [
        {
            "email": "githubdemo@example.com",
            "primary": True,
            "verified": False,
        }
    ]

    mock_get.side_effect = [
        profile_response,
        email_response,
    ]

    with pytest.raises(AuthenticationError):

        get_github_profile("mock-github-token")


# ==============================================
# GITHUB USER REGISTRATION TEST
# ==============================================


@patch("users.get_user_by_id")
@patch("users.get_users_container")
def test_login_github_new_user(
    mock_get_container,
    mock_get_user,
):

    container = Mock()

    mock_get_container.return_value = container

    mock_get_user.return_value = None

    container.create_item.side_effect = (
        lambda body: body
    )

    profile = {
        "githubId": "123456",
        "username": "GitHub Demo",
        "email": "githubdemo@example.com",
        "avatarUrl": (
            "https://example.com/avatar.png"
        ),
    }

    result = login_github_user(profile)

    assert result["success"] is True

    assert result["accessToken"]

    assert result["tokenType"] == "Bearer"

    assert result["user"]["provider"] == "github"

    assert result["user"]["username"] == (
        "GitHub Demo"
    )

    assert result["user"]["email"] == (
        "githubdemo@example.com"
    )

    container.create_item.assert_called_once()

    created_user = (
        container.create_item.call_args.kwargs.get(
            "body"
        )
    )

    if created_user is None:

        created_user = (
            container.create_item.call_args.args[0]
        )

    assert created_user["githubId"] == "123456"

    assert created_user["provider"] == "github"

    assert "passwordHash" not in created_user

    assert "passwordHash" not in result["user"]

    expected_id = hashlib.sha256(
        b"github:123456"
    ).hexdigest()

    assert created_user["id"] == expected_id


# ==============================================
# EXISTING GITHUB USER LOGIN TEST
# ==============================================


@patch("users.get_user_by_id")
@patch("users.get_users_container")
def test_login_github_existing_user(
    mock_get_container,
    mock_get_user,
):

    container = Mock()

    mock_get_container.return_value = container

    user_id = hashlib.sha256(
        b"github:123456"
    ).hexdigest()

    existing_user = {
        "id": user_id,
        "githubId": "123456",
        "username": "GitHub Demo",
        "email": "githubdemo@example.com",
        "provider": "github",
        "avatarUrl": (
            "https://example.com/avatar.png"
        ),
        "createdAt": "2026-12-04T00:00:00Z",
        "updatedAt": "2026-12-04T00:00:00Z",
    }

    mock_get_user.return_value = existing_user

    profile = {
        "githubId": "123456",
        "username": "GitHub Demo",
        "email": "githubdemo@example.com",
        "avatarUrl": (
            "https://example.com/avatar.png"
        ),
    }

    result = login_github_user(profile)

    assert result["success"] is True

    assert result["accessToken"]

    assert result["user"]["id"] == user_id

    assert result["user"]["provider"] == "github"

    # Existing users should not be registered again.

    container.create_item.assert_not_called()
