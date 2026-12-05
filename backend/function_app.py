
import json
import logging

import azure.functions as func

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
    """Convert a Python dictionary into an HTTP response."""

    return func.HttpResponse(
        json.dumps(data, allow_nan=False),
        status_code=status_code,
        mimetype="application/json",
        headers={
            "Cache-Control": "no-store",
        },
    )


def execute_request(handler):
    """Handle common API responses and exceptions."""

    try:
        return create_response(handler())

    except ValueError as error:
        return create_response(
            {
                "success": False,
                "error": str(error),
            },
            400,
        )

    except CacheNotReadyError as error:
        return create_response(
            {
                "success": False,
                "error": str(error),
            },
            503,
        )

    except Exception:
        logging.exception("API request failed.")

        return create_response(
            {
                "success": False,
                "error": "An internal server error occurred.",
            },
            500,
        )


@app.route(
    route="health",
    methods=["GET"],
)
def health(req: func.HttpRequest) -> func.HttpResponse:

    return execute_request(get_cached_health)


@app.route(
    route="insights",
    methods=["GET"],
)
def insights(req: func.HttpRequest) -> func.HttpResponse:

    return execute_request(
        lambda: get_cached_insights(
            diet=req.params.get("diet", "all"),
        )
    )


@app.route(
    route="recipes",
    methods=["GET"],
)
def recipes(req: func.HttpRequest) -> func.HttpResponse:

    return execute_request(
        lambda: get_cached_recipes(
            diet=req.params.get("diet", "all"),
            search=req.params.get("search", ""),
            page=req.params.get("page", "1"),
            page_size=req.params.get("pageSize", "10"),
            sort=req.params.get("sort", "recipe"),
            order=req.params.get("order", "asc"),
        )
    )


@app.route(
    route="clusters",
    methods=["GET"],
)
def clusters(req: func.HttpRequest) -> func.HttpResponse:

    return execute_request(
        lambda: get_cached_clusters(
            k=req.params.get("k", "3"),
            diet=req.params.get("diet", "all"),
        )
    )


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
