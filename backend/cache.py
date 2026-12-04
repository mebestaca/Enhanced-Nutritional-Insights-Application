
from datetime import datetime, timezone

from azure.cosmos.exceptions import CosmosResourceNotFoundError

from database import get_results_container


class CacheNotReadyError(RuntimeError):
    """Raised when no processed dataset is available."""


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def read_document(document_id):
    container = get_results_container()

    try:
        return container.read_item(
            item=document_id,
            partition_key=document_id,
        )

    except CosmosResourceNotFoundError:
        return None


def write_document(document):
    return get_results_container().upsert_item(
        body=document
    )


def get_active_dataset():
    """Retrieve the currently published dataset version."""

    return read_document("active-dataset")


def publish_dataset(version, processed_at, diets, total_records):
    """Publish a dataset after processing has completed."""

    return write_document({
        "id": "active-dataset",
        "version": version,
        "processedAt": processed_at,
        "availableDiets": diets,
        "totalRecords": total_records,
    })


def result_id(version, endpoint, diet="all", k=None):
    """Create a unique identifier for a cached result."""

    identifier = f"{version}-{endpoint}-{diet}"

    if k is not None:
        identifier += f"-{k}"

    return identifier


def save_result(version, endpoint, diet, payload, k=None):
    identifier = result_id(version, endpoint, diet, k)

    return write_document({
        "id": identifier,
        "datasetVersion": version,
        "endpoint": endpoint,
        "diet": diet,
        "k": k,
        "cachedAt": utc_now(),
        "payload": payload,
    })


def get_cached_result(endpoint, diet="all", k=None):
    """Retrieve an already calculated visualization."""

    active = get_active_dataset()

    if active is None:
        raise CacheNotReadyError(
            "The dataset has not been processed yet."
        )

    diet = (diet or "all").strip().lower() or "all"

    identifier = result_id(
        active["version"],
        endpoint,
        diet,
        k,
    )

    document = read_document(identifier)

    if document is None:
        raise CacheNotReadyError(
            "No cached result exists for these parameters."
        )

    return document
