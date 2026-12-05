// Client for the Azure Function API.
// All nutritional API requests include authentication.

export const API_BASE_URL: string = (
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  (process.env.NODE_ENV === "development"
    ? "http://localhost:7071/api"
    : "")
).replace(/\/+$/, "");


// ==============================================
// DATA SOURCE AND METADATA
// ==============================================

export type DataSource = {
  type: "azure-blob" | "local-file" | "cosmos-db";
  account?: string;
  container?: string;
  blob?: string;
  path?: string;
  sizeBytes?: number;
  lastModified?: string | null;
  database?: string;
};

export type Metadata = {
  executionTimeMs: number;
  dataLoadMs: number;
  computeMs: number;
  cacheHit: boolean;
  generatedAt: string;
  datasetLoadedAt: string;
  datasetVersion?: string;
  cachedAt?: string;
  totalRecords: number;
  filteredRecords: number;

  cleaning?: {
    rowsIn: number;
    rowsOut: number;
    rowsWithoutDietDropped: number;
    missingValuesFilled: number;
    duplicatesRemoved: number;
  };

  dataSource: DataSource;
  apiVersion: string;
};


// ==============================================
// FILTERS AND COMMON RESPONSE TYPES
// ==============================================

export type Filters = {
  diet: string;
  search: string;
  availableDiets: string[];
};

type Envelope = {
  metadata: Metadata;
  filters: Filters;
};

export type Macro = {
  protein: number | null;
  carbs: number | null;
  fat: number | null;
};


// ==============================================
// NUTRITIONAL INSIGHTS RESPONSE
// ==============================================

export type InsightsResponse = Envelope & {
  averageMacros: ({
    diet: string;
  } & Macro)[];

  distribution: {
    groupBy: "diet" | "cuisine";
    items: {
      label: string;
      count: number;
    }[];
  };

  scatter: ({
    recipe: string;
    diet: string;
    cuisine: string;
  } & Macro)[];

  correlation: {
    labels: string[];
    matrix: (number | null)[][];
  };

  topCuisines: {
    diet: string;
    cuisine: string;
    count: number;
  }[];

  topProteinRecipes: {
    diet: string;
    recipe: string;
    cuisine: string;
    protein: number;
  }[];

  highestProteinDiet: {
    diet: string;
    avgProtein: number;
  } | null;

  summary: {
    recipes: number;
    diets: number;
    cuisines: number;
    avgProtein?: number;
    avgCarbs?: number;
    avgFat?: number;
  };
};


// ==============================================
// RECIPES RESPONSE
// ==============================================

export type Recipe = {
  recipe: string;
  diet: string;
  cuisine: string;
} & Macro;

export type RecipesResponse = Envelope & {
  items: Recipe[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  sort: string;
  order: "asc" | "desc";
};


// ==============================================
// CLUSTERING RESPONSE
// ==============================================

export type ClustersResponse = Envelope & {
  k: number;

  clusters: {
    id: number;
    name: string;
    size: number;
    centroid: Macro;

    dietMix: {
      diet: string;
      count: number;
    }[];
  }[];

  points: ({
    recipe: string;
    diet: string;
    cluster: number;
  } & Macro)[];

  note?: string;
};


// ==============================================
// API TIMING AND ERROR HANDLING
// ==============================================

export type Timed<T> = {
  data: T;
  roundTripMs: number;
};

export class ApiError extends Error {}


// ==============================================
// AUTHENTICATED API REQUEST
// ==============================================

export async function getJson<T>(
  path: string,
  params: Record<
    string,
    string | number | boolean | undefined
  >,
  signal?: AbortSignal,
): Promise<Timed<T>> {

  // Verify that the API URL is configured.
  if (!API_BASE_URL) {
    throw new ApiError(
      "NEXT_PUBLIC_API_BASE_URL is not set. " +
      "Add it to your build environment.",
    );
  }

  // Build query parameters.
  const qs = new URLSearchParams();

  for (const [k, v] of Object.entries(params)) {
    if (
      v !== undefined &&
      v !== "" &&
      v !== false
    ) {
      qs.set(k, String(v));
    }
  }

  // Construct the complete request URL.
  const url =
    `${API_BASE_URL}/${path}` +
    `${qs.size ? `?${qs}` : ""}`;

  // Measure API round-trip time.
  const started = performance.now();

  // Retrieve the current authentication token.
  const token =
    typeof window !== "undefined"
      ? sessionStorage.getItem(
          "nutrition_access_token",
        )
      : null;

  let res: Response;

  try {

    // Include the JWT in the Authorization header.
    res = await fetch(url, {
      signal,
      cache: "no-store",

      headers: token
        ? {
            Authorization: `Bearer ${token}`,
          }
        : {},
    });

  } catch (e) {

    // Preserve request cancellation behavior.
    if ((e as Error).name === "AbortError") {
      throw e;
    }

    throw new ApiError(
      `Could not reach the API at ${API_BASE_URL}. ` +
      "Check the URL, that the Function App is running, " +
      "and that CORS allows this site.",
    );
  }

  // Handle expired or invalid authentication tokens.
  if (
    res.status === 401 &&
    typeof window !== "undefined"
  ) {

    const currentToken = sessionStorage.getItem(
      "nutrition_access_token",
    );

    // Only clear the session if the rejected token
    // is still the active authentication token.
    if (token && currentToken === token) {

      sessionStorage.removeItem(
        "nutrition_access_token",
      );

      // Notify page.tsx to return to the login screen.
      window.dispatchEvent(
        new Event("nutrition:unauthorized"),
      );
    }
  }

  // Parse the API response.
  const body = await res.json().catch(() => ({}));

  // Handle unsuccessful API responses.
  if (!res.ok) {

    throw new ApiError(
      body?.error
        ? `API error: ${body.error}`
        : `API returned HTTP ${res.status}`,
    );
  }

  // Return the response and measured request time.
  return {
    data: body as T,

    roundTripMs: Math.round(
      performance.now() - started,
    ),
  };
}
