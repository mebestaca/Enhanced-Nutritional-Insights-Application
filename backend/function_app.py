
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


app = func.FunctionApp(
    http_auth_level=func.AuthLevel.ANONYMOUS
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
