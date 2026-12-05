
import time

from copy import deepcopy

from cache import (
    CacheNotReadyError,
    get_active_dataset,
    read_document,
    result_id,
)

from database import get_recipes_container


def require_active_dataset():
    """Retrieve the currently published dataset."""

    active = get_active_dataset()

    if not active:
        raise CacheNotReadyError(
            "The dataset has not been processed yet."
        )

    return active


def normalize_diet(diet, active):
    """Validate and normalize a diet filter."""

    diet = str(diet or "all").strip().lower()

    available = active["availableDiets"]

    if diet != "all" and diet not in available:
        raise ValueError(f"Unsupported diet: {diet}")

    return diet


def parse_integer(value, name, minimum, maximum=None):
    """Validate an integer request parameter."""

    try:
        number = int(value)
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be an integer.")

    if number < minimum:
        raise ValueError(
            f"{name} must be at least {minimum}."
        )

    if maximum is not None and number > maximum:
        raise ValueError(
            f"{name} must not exceed {maximum}."
        )

    return number


def cached_metadata(active, started, filtered_records):
    """Describe a response retrieved from Cosmos DB."""

    elapsed = round(
        (time.perf_counter() - started) * 1000,
        2,
    )

    return {
        "executionTimeMs": elapsed,
        "dataLoadMs": elapsed,
        "computeMs": 0,
        "cacheHit": True,
        "generatedAt": active["processedAt"],
        "datasetLoadedAt": active["processedAt"],
        "datasetVersion": active["version"],
        "totalRecords": active["totalRecords"],
        "filteredRecords": filtered_records,
        "dataSource": {
            "type": "cosmos-db",
            "database": "NutritionalInsights",
        },
        "apiVersion": "3.0",
    }


def retrieve_result(endpoint, diet="all", k=None):
    """Read a precomputed visualization result."""

    started = time.perf_counter()

    active = require_active_dataset()

    diet = normalize_diet(diet, active)

    document_id = result_id(
        active["version"],
        endpoint,
        diet,
        k,
    )

    document = read_document(document_id)

    if not document:
        raise CacheNotReadyError(
            "The requested cached result is unavailable."
        )

    payload = deepcopy(document["payload"])

    original_metadata = payload.get("metadata", {})

    metadata = cached_metadata(
        active,
        started,
        original_metadata.get(
            "filteredRecords",
            active["totalRecords"],
        ),
    )

    payload["metadata"] = {
        **original_metadata,
        **metadata,
    }

    payload["metadata"]["cachedAt"] = document.get(
        "cachedAt"
    )

    return payload


def get_cached_insights(diet="all"):
    """Retrieve cached nutritional insights."""

    return retrieve_result(
        endpoint="insights",
        diet=diet,
    )


def get_cached_clusters(k=3, diet="all"):
    """Retrieve precomputed clustering results."""

    k = parse_integer(k, "k", 1, 10)

    return retrieve_result(
        endpoint="clusters",
        diet=diet,
        k=k,
    )


def get_cached_health():
    """Report API and dataset readiness."""

    active = get_active_dataset()

    return {
        "success": True,
        "status": "healthy",
        "cacheReady": active is not None,
        "datasetVersion": (
            active["version"] if active else None
        ),
        "processedAt": (
            active["processedAt"] if active else None
        ),
        "totalRecords": (
            active["totalRecords"] if active else 0
        ),
        "availableDiets": (
            active["availableDiets"] if active else []
        ),
        "dataSource": "cosmos-db",
        "apiVersion": "3.0",
    }


def get_cached_recipes(
    diet="all",
    search="",
    page=1,
    page_size=10,
    sort="recipe",
    order="asc",
):
    """Query stored recipes with filtering and pagination."""

    started = time.perf_counter()

    active = require_active_dataset()

    diet = normalize_diet(diet, active)

    search = str(search or "").strip()

    page = parse_integer(page, "page", 1)

    page_size = parse_integer(
        page_size,
        "pageSize",
        1,
        100,
    )

    allowed_sort_fields = {
        "recipe": "c.recipe",
        "diet": "c.diet",
        "cuisine": "c.cuisine",
        "protein": "c.protein",
        "carbs": "c.carbs",
        "fat": "c.fat",
    }

    sort = str(sort).lower()

    if sort not in allowed_sort_fields:
        raise ValueError("Unsupported sort field.")

    order = str(order).lower()

    if order not in ("asc", "desc"):
        raise ValueError("Unsupported sort order.")

    conditions = [
        "c.datasetVersion = @version"
    ]

    parameters = [
        {
            "name": "@version",
            "value": active["version"],
        }
    ]

    if diet != "all":
        conditions.append("c.dietType = @diet")

        parameters.append({
            "name": "@diet",
            "value": diet,
        })

    if search:
        conditions.append(
            "("
            "CONTAINS(c.recipe, @search, true) "
            "OR CONTAINS(c.cuisine, @search, true) "
            "OR CONTAINS(c.diet, @search, true)"
            ")"
        )

        parameters.append({
            "name": "@search",
            "value": search,
        })

    where_clause = " AND ".join(conditions)

    container = get_recipes_container()

    query_options = (
        {"partition_key": diet}
        if diet != "all"
        else {"enable_cross_partition_query": True}
    )

    count_query = (
        f"SELECT VALUE COUNT(1) FROM c "
        f"WHERE {where_clause}"
    )

    counts = list(
        container.query_items(
            query=count_query,
            parameters=parameters,
            **query_options,
        )
    )

    total_items = int(counts[0]) if counts else 0

    total_pages = (
        total_items + page_size - 1
    ) // page_size

    offset = (page - 1) * page_size

    sort_field = allowed_sort_fields[sort]

    recipe_query = (
        "SELECT c.recipe, c.diet, c.cuisine, "
        "c.protein, c.carbs, c.fat "
        "FROM c "
        f"WHERE {where_clause} "
        f"ORDER BY {sort_field} {order.upper()} "
        "OFFSET @offset LIMIT @limit"
    )

    recipe_parameters = parameters + [
        {
            "name": "@offset",
            "value": offset,
        },
        {
            "name": "@limit",
            "value": page_size,
        },
    ]

    items = list(
        container.query_items(
            query=recipe_query,
            parameters=recipe_parameters,
            **query_options,
        )
    )

    return {
        "success": True,
        "items": items,
        "page": page,
        "pageSize": page_size,
        "totalItems": total_items,
        "totalPages": total_pages,
        "sort": sort,
        "order": order,
        "filters": {
            "diet": diet,
            "search": search,
            "availableDiets": active["availableDiets"],
        },
        "metadata": cached_metadata(
            active,
            started,
            total_items,
        ),
    }
