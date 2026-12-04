import os

from functools import lru_cache
from azure.cosmos import CosmosClient


def required_setting(name):
    """Retrieve a required environment variable."""

    value = os.getenv(name)

    if not value:
        raise RuntimeError(f"{name} is not configured.")

    return value


@lru_cache(maxsize=1)
def get_cosmos_client():
    """Reuse one Cosmos DB client per worker."""

    return CosmosClient(
        url=required_setting("COSMOS_ENDPOINT"),
        credential=required_setting("COSMOS_KEY"),
    )


@lru_cache(maxsize=1)
def get_database():
    """Return the application database."""

    return get_cosmos_client().get_database_client(
        os.getenv("COSMOS_DATABASE", "NutritionalInsights")
    )


def get_users_container():
    return get_database().get_container_client(
        os.getenv("COSMOS_USERS_CONTAINER", "users")
    )


def get_results_container():
    return get_database().get_container_client(
        os.getenv("COSMOS_RESULTS_CONTAINER", "results")
    )


def get_recipes_container():
    return get_database().get_container_client(
        os.getenv("COSMOS_RECIPES_CONTAINER", "recipes")
    )
