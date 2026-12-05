
import hashlib
import logging
import os

from io import BytesIO
from concurrent.futures import ThreadPoolExecutor

import pandas as pd

from azure.storage.blob import BlobServiceClient

from api import _prepare, get_insights, get_clusters

from cache import (
    get_active_dataset,
    publish_dataset,
    save_result,
    utc_now,
)

from database import get_recipes_container


# Suppress excessive Azure SDK HTTP diagnostic logs.
logging.getLogger("azure").setLevel(logging.WARNING)


def calculate_version(file_bytes):
    """Identify the dataset using its actual contents."""

    return hashlib.sha256(file_bytes).hexdigest()


def save_cleaned_csv(df, version):
    """Save the cleaned dataset to Azure Blob Storage."""

    service = BlobServiceClient.from_connection_string(
        os.environ["AZURE_STORAGE_CONNECTION_STRING"]
    )

    container = os.getenv(
        "AZURE_PROCESSED_CONTAINER",
        "processed",
    )

    client = service.get_blob_client(
        container=container,
        blob=f"{version}/All_Diets_Cleaned.csv",
    )

    client.upload_blob(
        df.to_csv(index=False).encode("utf-8"),
        overwrite=True,
    )

    logging.info("Cleaned CSV uploaded. Version: %s", version)



def save_recipes(df, version):
    """Persist cleaned recipes using concurrent writes."""

    container = get_recipes_container()

    total = len(df)

    logging.info(
        "RECIPE INSERTION STARTED: %s records.",
        total,
    )

    def save_recipe(item):

        index, row = item

        document = {
            "id": f"{version}-{index}",
            "datasetVersion": version,
            "recipe": str(row.recipe),
            "diet": str(row.diet),
            "dietType": str(row.diet),
            "cuisine": str(row.cuisine),
            "protein": float(row.protein),
            "carbs": float(row.carbs),
            "fat": float(row.fat),
        }

        container.upsert_item(body=document)

    records = enumerate(df.itertuples(index=False))

    with ThreadPoolExecutor(max_workers=10) as executor:

        for completed, _ in enumerate(
            executor.map(save_recipe, records),
            start=1,
        ):

            if completed % 500 == 0 or completed == total:

                logging.info(
                    "RECIPE PROGRESS: %s/%s (%.1f%%)",
                    completed,
                    total,
                    completed / total * 100,
                )

    logging.info(
        "RECIPE INSERTION COMPLETE: %s records.",
        total,
    )



def process_dataset(file_bytes):
    """Process and publish a changed dataset."""

    version = calculate_version(file_bytes)

    active = get_active_dataset()

    if active and active["version"] == version:

        logging.info(
            "CACHE SKIP: Dataset contents are unchanged."
        )

        return {
            "status": "skipped",
            "version": version,
        }

    logging.info(
        "PROCESSING STARTED: Dataset version %s",
        version,
    )

    raw = pd.read_csv(BytesIO(file_bytes))

    # Clean the original dataset exactly once
    # during this processing attempt.
    df, cleaning = _prepare(raw)

    if df.empty:
        raise ValueError(
            "The cleaned dataset contains no recipes."
        )

    logging.info(
        "CLEANING COMPLETE: %s input rows, %s output rows.",
        cleaning["rowsIn"],
        cleaning["rowsOut"],
    )

    processed_at = utc_now()

    source = {
        "source": "azure-blob",
        "container": os.getenv(
            "AZURE_STORAGE_CONTAINER", "datasets"
        ),
        "blob": os.getenv(
            "AZURE_STORAGE_BLOB", "All_Diets.csv"
        ),
    }

    prepared = (
        df,
        source,
        cleaning,
        processed_at,
    )

    diets = sorted(df["diet"].unique().tolist())

    save_cleaned_csv(df, version)
    save_recipes(df, version)

    for diet in ["all", *diets]:

        insights = get_insights(
            diet=diet,
            prepared=prepared,
        )

        save_result(
            version=version,
            endpoint="insights",
            diet=diet,
            payload=insights,
        )

        logging.info(
            "INSIGHTS CACHED: Diet=%s", diet
        )

        # Precompute the supported cluster counts.
        for k in range(1, 11):

            clusters = get_clusters(
                k=k,
                diet=diet,
                prepared=prepared,
            )

            save_result(
                version=version,
                endpoint="clusters",
                diet=diet,
                payload=clusters,
                k=k,
            )

        logging.info(
            "CLUSTERS CACHED: Diet=%s", diet
        )

    # Publish only after all writes succeed.
    publish_dataset(
        version=version,
        processed_at=processed_at,
        diets=diets,
        total_records=len(df),
    )

    logging.info(
        "PROCESSING COMPLETE: Dataset version %s",
        version,
    )

    return {
        "status": "processed",
        "version": version,
        "totalRecords": len(df),
        "availableDiets": diets,
        "processedAt": processed_at,
    }
