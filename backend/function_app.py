
import json
import logging

import azure.functions as func

from auth import (
    AuthenticationError,
    authenticate_request,
)

from users import (
    UserAlreadyExistsError,
    register_user,
    login_user,
    get_user_profile,
)

from cache import CacheNotReadyError

from cached_api import (
    get_cached_health,
    get_cached_insights,
    get_cached_recipes,
    get_cached_clusters,
)

from processor import process_dataset

import os
import secrets

from http.cookies import SimpleCookie

from oauth import (
    generate_state,
    validate_state,
    build_authorization_url,
    exchange_code,
    get_github_profile,
)

from users import login_github_user

app = func.FunctionApp(
    http_auth_level=func.AuthLevel.ANONYMOUS
)


def oauth_cookie(state="", max_age=600):

    cookie = SimpleCookie()

    cookie["oauth_state"] = state

    cookie["oauth_state"]["path"] = "/api/auth/github"
    cookie["oauth_state"]["httponly"] = True
    cookie["oauth_state"]["samesite"] = "Lax"
    cookie["oauth_state"]["max-age"] = max_age

    callback_url = os.getenv(
        "GITHUB_CALLBACK_URL",
        "",
    )

    if callback_url.startswith("https://"):
        cookie["oauth_state"]["secure"] = True

    return cookie["oauth_state"].OutputString()


def read_oauth_state(req):

    cookie = SimpleCookie()

    cookie.load(
        req.headers.get("Cookie", "")
    )

    state = cookie.get("oauth_state")

    return state.value if state else None


def oauth_popup_response(payload, status_code=200):

    frontend_url = os.getenv(
        "FRONTEND_URL",
        "http://localhost:3000",
    ).rstrip("/")

    message = json.dumps({
        "type": "github-oauth",
        "payload": payload,
    }).replace("<", "\\u003c")

    target_origin = json.dumps(
        frontend_url
    ).replace("<", "\\u003c")

    nonce = secrets.token_urlsafe(24)

    html = f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>GitHub Authentication</title>
    </head>
    <body>
        <h2 id="status">
            Completing authentication...
        </h2>

        <script nonce="{nonce}">
            const message = {message};

            if (window.opener) {{
                window.opener.postMessage(
                    message,
                    {target_origin}
                );

                window.close();
            }} else {{
                document.getElementById(
                    "status"
                ).textContent = message.payload.success
                    ? "Authentication successful. Close this window."
                    : "Authentication failed.";
            }}
        </script>
    </body>
    </html>
    """

    return func.HttpResponse(
        html,
        status_code=status_code,
        mimetype="text/html",
        headers={
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Set-Cookie": oauth_cookie(
                max_age=0
            ),
            "Content-Security-Policy": (
                "default-src 'none'; "
                f"script-src 'nonce-{nonce}'; "
                "frame-ancestors 'none'; "
                "base-uri 'none'"
            ),
        },
    )


def create_response(data, status_code=200):

    return func.HttpResponse(
        json.dumps(data, allow_nan=False),
        status_code=status_code,
        mimetype="application/json",
        headers={
            "Cache-Control": "no-store",
        },
    )


def execute_request(handler, success_status=200):

    try:
        return create_response(
            handler(),
            success_status,
        )

    except AuthenticationError as error:
        return create_response(
            {
                "success": False,
                "error": str(error),
            },
            401,
        )

    except UserAlreadyExistsError as error:
        return create_response(
            {
                "success": False,
                "error": str(error),
            },
            409,
        )

    except CacheNotReadyError as error:
        return create_response(
            {
                "success": False,
                "error": str(error),
            },
            503,
        )

    except ValueError as error:
        return create_response(
            {
                "success": False,
                "error": str(error),
            },
            400,
        )

    except Exception:
        logging.exception("API request failed.")

        return create_response(
            {
                "success": False,
                "error": (
                    "An internal server error occurred."
                ),
            },
            500,
        )


def execute_protected(req, handler):

    def protected_handler():

        claims = authenticate_request(req)

        return handler(claims)

    return execute_request(protected_handler)


def read_json(req):

    try:
        data = req.get_json()

    except ValueError:
        raise ValueError(
            "A valid JSON request body is required."
        )

    if not isinstance(data, dict):
        raise ValueError(
            "Request body must be a JSON object."
        )

    return data


# ==============================================
# AUTHENTICATION ENDPOINTS
# ==============================================


@app.route(
    route="auth/register",
    methods=["POST"],
)
def register(req: func.HttpRequest):

    def handler():

        data = read_json(req)

        return register_user(
            username=data.get("username"),
            email=data.get("email"),
            password=data.get("password"),
        )

    return execute_request(
        handler,
        success_status=201,
    )


@app.route(
    route="auth/login",
    methods=["POST"],
)
def login(req: func.HttpRequest):

    def handler():

        data = read_json(req)

        return login_user(
            email=data.get("email"),
            password=data.get("password"),
        )

    return execute_request(handler)


@app.route(
    route="auth/me",
    methods=["GET"],
)
def me(req: func.HttpRequest):

    return execute_protected(
        req,
        lambda claims: get_user_profile(
            claims["sub"]
        ),
    )


# ==============================================
# GITHUB OAUTH ENDPOINTS
# ==============================================


@app.route(
    route="auth/github",
    methods=["GET"],
)
def github_login(req: func.HttpRequest):

    try:

        state = generate_state()

        authorization_url = (
            build_authorization_url(state)
        )

        return func.HttpResponse(
            status_code=302,
            headers={
                "Location": authorization_url,
                "Set-Cookie": oauth_cookie(state),
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
            },
        )

    except Exception:

        logging.exception(
            "Unable to start GitHub OAuth."
        )

        return create_response(
            {
                "success": False,
                "error": (
                    "Unable to start GitHub login."
                ),
            },
            500,
        )


@app.route(
    route="auth/github/callback",
    methods=["GET"],
)
def github_callback(req: func.HttpRequest):

    try:

        expected_state = read_oauth_state(req)

        received_state = req.params.get("state")

        validate_state(
            expected_state,
            received_state,
        )

        if req.params.get("error"):
            raise AuthenticationError(
                "GitHub authorization was cancelled."
            )

        code = req.params.get("code")

        github_token = exchange_code(code)

        profile = get_github_profile(
            github_token
        )

        result = login_github_user(profile)

        return oauth_popup_response(result)

    except AuthenticationError as error:

        return oauth_popup_response(
            {
                "success": False,
                "error": str(error),
            },
            401,
        )

    except Exception:

        logging.exception(
            "GitHub OAuth callback failed."
        )

        return oauth_popup_response(
            {
                "success": False,
                "error": "GitHub login failed.",
            },
            500,
        )


# ==============================================
# HEALTH ENDPOINT
# ==============================================


@app.route(
    route="health",
    methods=["GET"],
)
def health(req: func.HttpRequest):

    return execute_request(get_cached_health)


# ==============================================
# PROTECTED NUTRITIONAL ENDPOINTS
# ==============================================


@app.route(
    route="insights",
    methods=["GET"],
)
def insights(req: func.HttpRequest):

    return execute_protected(
        req,
        lambda claims: get_cached_insights(
            diet=req.params.get("diet", "all"),
        ),
    )


@app.route(
    route="recipes",
    methods=["GET"],
)
def recipes(req: func.HttpRequest):

    return execute_protected(
        req,
        lambda claims: get_cached_recipes(
            diet=req.params.get("diet", "all"),
            search=req.params.get("search", ""),
            page=req.params.get("page", "1"),
            page_size=req.params.get(
                "pageSize",
                "10",
            ),
            sort=req.params.get("sort", "recipe"),
            order=req.params.get("order", "asc"),
        ),
    )


@app.route(
    route="clusters",
    methods=["GET"],
)
def clusters(req: func.HttpRequest):

    return execute_protected(
        req,
        lambda claims: get_cached_clusters(
            k=req.params.get("k", "3"),
            diet=req.params.get("diet", "all"),
        ),
    )


# ==============================================
# DATASET PROCESSING
# ==============================================


@app.blob_trigger(
    arg_name="dataset",
    path="datasets/All_Diets.csv",
    connection="AZURE_STORAGE_CONNECTION_STRING",
)
def process_diet_dataset(dataset: func.InputStream):

    logging.info(
        "Blob trigger activated: %s",
        dataset.name,
    )

    result = process_dataset(dataset.read())

    logging.info(
        "Dataset processing status: %s",
        result["status"],
    )
