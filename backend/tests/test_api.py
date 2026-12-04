
import pandas as pd
import pytest

from unittest.mock import patch

from api import get_health, get_insights, get_recipes


def sample_dataset():

    return pd.DataFrame({
        "Recipe_name": [
            "Recipe A",
            "Recipe B",
            "Recipe C",
        ],
        "Diet_type": [
            "Vegan",
            "Paleo",
            "Vegan",
        ],
        "Cuisine_type": [
            "Asian",
            "Italian",
            "Asian",
        ],
        "Protein(g)": [
            20,
            40,
            30,
        ],
        "Carbs(g)": [
            30,
            50,
            40,
        ],
        "Fat(g)": [
            10,
            20,
            15,
        ],
    })


@pytest.fixture(autouse=True)
def isolate_cache():

    with patch("api._cache", {
        "df": None,
        "source": None,
        "cleaning": None,
        "loaded_at": None,
        "loaded_ts": 0.0,
    }):
        yield


def test_health():

    result = get_health()

    assert result["status"] == "healthy"


@patch("api.load_dataset")
def test_get_insights(mock_load):

    mock_load.return_value = (
        sample_dataset(),
        {
            "source": "azure-blob",
            "container": "datasets",
            "blob": "All_Diets.csv",
        },
    )

    result = get_insights()

    assert result["success"] is True

    assert result["metadata"]["dataSource"]["type"] == "azure-blob"

    assert result["summary"]["recipes"] == 3

    assert result["metadata"]["totalRecords"] == 3

    mock_load.assert_called_once()


@patch("api.load_dataset")
def test_get_recipes(mock_load):

    mock_load.return_value = (
        sample_dataset(),
        {"source": "azure-blob"},
    )

    result = get_recipes(page=1, page_size=2)

    assert result["success"] is True

    assert len(result["items"]) == 2

    assert result["page"] == 1

    assert result["pageSize"] == 2

    assert result["totalItems"] == 3

    assert result["totalPages"] == 2

    mock_load.assert_called_once()


def test_invalid_pagination():

    with pytest.raises(ValueError):
        get_recipes(page=0)
