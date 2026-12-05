
"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import "@/lib/chartSetup";

import type {
  ClustersResponse,
  InsightsResponse,
  Metadata,
  RecipesResponse,
} from "@/lib/api";

import type { User } from "@/lib/auth";

import { titleCase } from "@/lib/theme";
import { useEndpoint } from "@/lib/useEndpoint";


// ============================================================
// CHART COMPONENTS
// ============================================================

const MacroBarChart = dynamic(
  () => import("./charts/MacroBarChart"),
  { ssr: false }
);

const ProteinCarbScatter = dynamic(
  () => import("./charts/ProteinCarbScatter"),
  { ssr: false }
);

const CorrelationHeatmap = dynamic(
  () => import("./charts/CorrelationHeatmap"),
  { ssr: false }
);

const DistributionPie = dynamic(
  () => import("./charts/DistributionPie"),
  { ssr: false }
);

const DEFAULT_DIETS = [
  "dash",
  "keto",
  "mediterranean",
  "paleo",
  "vegan",
];

type DashboardProps = {
  user: User;
  onLogout: () => void;
};


// ============================================================
// CHART CARD
// ============================================================

function ChartCard({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg bg-white p-4 shadow-lg">
      <h3 className="font-semibold">{title}</h3>

      <p className="text-sm text-gray-600">
        {text}
      </p>

      <div className="relative mt-2 h-48 w-full">
        {children}
      </div>
    </div>
  );
}


// ============================================================
// CACHE AND API METADATA
// ============================================================

function RunInfo({
  endpoint,
  meta,
  roundTripMs,
}: {
  endpoint: string;
  meta?: Metadata;
  roundTripMs?: number;
}) {
  if (!meta) return null;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm shadow-sm">

      <h3 className="mb-3 font-semibold">
        API Response — /{endpoint}
      </h3>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

        <div>
          <p className="text-gray-600">Execution Time</p>
          <p className="font-semibold">
            {meta.executionTimeMs} ms
          </p>
        </div>

        <div>
          <p className="text-gray-600">Compute Time</p>
          <p className="font-semibold">
            {meta.computeMs} ms
          </p>
        </div>

        <div>
          <p className="text-gray-600">Cache Status</p>
          <p
            className={
              meta.cacheHit
                ? "font-semibold text-green-600"
                : "font-semibold text-orange-600"
            }
          >
            {meta.cacheHit ? "Cache Hit" : "Cache Miss"}
          </p>
        </div>

        <div>
          <p className="text-gray-600">Round Trip</p>
          <p className="font-semibold">
            {roundTripMs ?? 0} ms
          </p>
        </div>

        <div>
          <p className="text-gray-600">Data Source</p>
          <p className="font-semibold">
            {meta.dataSource.type === "cosmos-db"
              ? "Azure Cosmos DB"
              : meta.dataSource.type}
          </p>
        </div>

        <div>
          <p className="text-gray-600">Matching Records</p>
          <p className="font-semibold">
            {meta.filteredRecords.toLocaleString()}
          </p>
        </div>

        <div>
          <p className="text-gray-600">Total Records</p>
          <p className="font-semibold">
            {meta.totalRecords.toLocaleString()}
          </p>
        </div>

        <div>
          <p className="text-gray-600">API Version</p>
          <p className="font-semibold">
            {meta.apiVersion}
          </p>
        </div>

      </div>

      {meta.datasetVersion && (
        <div className="mt-4 border-t border-gray-200 pt-3">
          <p className="text-gray-600">
            Dataset Version
          </p>

          <p className="break-all font-mono text-xs">
            {meta.datasetVersion}
          </p>
        </div>
      )}

      <div className="mt-3 text-xs text-gray-600">
        Processed at:{" "}
        {new Date(meta.generatedAt).toLocaleString()}
      </div>

      {meta.cachedAt && (
        <div className="mt-1 text-xs text-gray-600">
          Cached at:{" "}
          {new Date(meta.cachedAt).toLocaleString()}
        </div>
      )}

    </div>
  );
}


// ============================================================
// MAIN DASHBOARD
// ============================================================

export default function Dashboard({
  user,
  onLogout,
}: DashboardProps) {

  const [diet, setDiet] = useState("all");

  const [searchInput, setSearchInput] = useState("");

  const [search, setSearch] = useState("");

  const [page, setPage] = useState(1);

  const [view, setView] = useState<
    "recipes" | "clusters"
  >("recipes");


  const insights =
    useEndpoint<InsightsResponse>("insights");

  const recipes =
    useEndpoint<RecipesResponse>("recipes");

  const clusters =
    useEndpoint<ClustersResponse>("clusters");


  const { load: loadInsights } = insights;
  const { load: loadRecipes } = recipes;
  const { load: loadClusters } = clusters;


  // Wait until the user finishes typing.

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);
  }, [searchInput]);


  // Retrieve precomputed nutritional insights.

  useEffect(() => {
    loadInsights({ diet });
  }, [diet, loadInsights]);


  // Retrieve filtered and paginated recipes.

  useEffect(() => {
    loadRecipes({
      diet,
      search,
      page,
      pageSize: 10,
    });
  }, [diet, search, page, loadRecipes]);


  const I = insights.data;

  const diets =
    I?.filters.availableDiets ?? DEFAULT_DIETS;

  const totalPages =
    recipes.data?.totalPages ?? 1;

  const error =
    insights.error ||
    (view === "recipes"
      ? recipes.error
      : clusters.error);


  function chartBody(node: React.ReactNode) {
    if (!I) {
      return (
        <div className="flex h-full items-center justify-center rounded bg-gray-100 text-sm text-gray-500">
          Loading chart...
        </div>
      );
    }

    if (I.summary.recipes === 0) {
      return (
        <p className="pt-16 text-center text-sm text-gray-500">
          No recipes match.
        </p>
      );
    }

    return node;
  }


  // Generate pagination buttons.

  const pageButtons: (number | "…")[] = [];

  for (let p = 1; p <= totalPages; p++) {
    if (
      p === 1 ||
      p === totalPages ||
      Math.abs(p - page) <= 1
    ) {
      pageButtons.push(p);
    } else if (
      pageButtons[pageButtons.length - 1] !== "…"
    ) {
      pageButtons.push("…");
    }
  }


  return (
    <div className="flex min-h-screen flex-col bg-gray-100 text-gray-900">

      {/* ====================================================
          HEADER
      ==================================================== */}

      <header className="bg-blue-600 p-4 text-white">

        <div className="flex flex-wrap items-center justify-between gap-4">

          <h1 className="text-3xl font-semibold">
            Nutritional Insights
          </h1>

          <div className="flex items-center gap-4">

            <div className="text-right">
              <p className="font-semibold">
                {user.username}
              </p>

              <p className="text-xs text-blue-100">
                {user.provider === "github"
                  ? "GitHub Account"
                  : "Email Account"}
              </p>
            </div>

            <button
              onClick={onLogout}
              className="rounded border border-white px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Logout
            </button>

          </div>

        </div>

      </header>


      <main className="container mx-auto flex-1 p-6">

        {error && (
          <div
            role="alert"
            className="mb-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </div>
        )}


        {/* ==================================================
            EXPLORE NUTRITIONAL INSIGHTS
        ================================================== */}

        <section className="mb-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Explore Nutritional Insights
          </h2>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">

            <ChartCard
              title="Bar Chart"
              text="Average macronutrient content by diet type."
            >
              {chartBody(
                I && (
                  <MacroBarChart
                    data={I.averageMacros}
                  />
                )
              )}
            </ChartCard>

            <ChartCard
              title="Scatter Plot"
              text="Nutrient relationships (e.g., protein vs carbs)."
            >
              {chartBody(
                I && (
                  <ProteinCarbScatter
                    data={I.scatter}
                  />
                )
              )}
            </ChartCard>

            <ChartCard
              title="Heatmap"
              text="Nutrient correlations."
            >
              {chartBody(
                I && (
                  <CorrelationHeatmap
                    data={I.correlation}
                  />
                )
              )}
            </ChartCard>

            <ChartCard
              title="Pie Chart"
              text={
                I?.distribution.groupBy === "cuisine"
                  ? `${titleCase(diet)} recipes by cuisine.`
                  : "Recipe distribution by diet type."
              }
            >
              {chartBody(
                I && (
                  <DistributionPie
                    data={I.distribution}
                    selectedDiet={diet}
                  />
                )
              )}
            </ChartCard>

          </div>

        </section>


        {/* ==================================================
            FILTERS AND DATA INTERACTION
        ================================================== */}

        <section className="mb-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Filters and Data Interaction
          </h2>

          <div className="flex flex-wrap gap-4">

            <input
              type="text"
              aria-label="Search recipes"
              placeholder="Search by Keyword"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setView("recipes");
              }}
              className="w-full rounded border border-gray-300 bg-white p-2 sm:w-auto"
            />

            <select
              aria-label="Diet type"
              value={diet}
              onChange={(e) => {
                setDiet(e.target.value);
                setPage(1);
                setView("recipes");
              }}
              className="w-full rounded border border-gray-300 bg-white p-2 sm:w-auto"
            >

              <option value="all">
                All Diet Types
              </option>

              {diets.map((d) => (
                <option key={d} value={d}>
                  {titleCase(d)}
                </option>
              ))}

            </select>

          </div>

        </section>


        {/* ==================================================
            API DATA INTERACTION
        ================================================== */}

        <section className="mb-8">

          <h2 className="mb-4 text-2xl font-semibold">
            API Data Interaction
          </h2>

          <div className="flex flex-wrap gap-4">

            <button
              disabled={insights.loading}
              onClick={() => loadInsights({ diet })}
              className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {insights.loading
                ? "Loading..."
                : "Get Nutritional Insights"}
            </button>

            <button
              disabled={recipes.loading}
              onClick={() => {
                setView("recipes");

                loadRecipes({
                  diet,
                  search,
                  page,
                  pageSize: 10,
                });
              }}
              className="rounded bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-60"
            >
              {recipes.loading
                ? "Loading..."
                : "Get Recipes"}
            </button>

            <button
              disabled={clusters.loading}
              onClick={() => {
                setView("clusters");

                loadClusters({
                  diet,
                  k: 3,
                });
              }}
              className="rounded bg-purple-600 px-4 py-2 text-white hover:bg-purple-700 disabled:opacity-60"
            >
              {clusters.loading
                ? "Loading..."
                : "Get Clusters"}
            </button>

          </div>


          {/* Persistent cache metadata */}

          <div className="mt-4 space-y-4">

            <RunInfo
              endpoint="insights"
              meta={I?.metadata}
              roundTripMs={insights.roundTripMs}
            />

            {view === "recipes" ? (
              <RunInfo
                endpoint="recipes"
                meta={recipes.data?.metadata}
                roundTripMs={recipes.roundTripMs}
              />
            ) : (
              <RunInfo
                endpoint="clusters"
                meta={clusters.data?.metadata}
                roundTripMs={clusters.roundTripMs}
              />
            )}

          </div>


          {/* Recipe and clustering results */}

          <div className="mt-4 overflow-x-auto rounded-lg bg-white p-4 shadow-lg">

            {view === "recipes" && recipes.data && (
              <>

                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">

                  <h3 className="font-semibold">
                    Recipe Results
                  </h3>

                  <p className="text-sm text-gray-600">
                    {recipes.data.totalItems.toLocaleString()} matching recipes
                  </p>

                </div>

                <table className="w-full text-left text-sm">

                  <thead className="bg-gray-100 text-gray-600">
                    <tr>
                      <th className="p-3">Recipe</th>
                      <th className="p-3">Diet</th>
                      <th className="p-3">Cuisine</th>

                      <th className="p-3 text-right">
                        Protein (g)
                      </th>

                      <th className="p-3 text-right">
                        Carbs (g)
                      </th>

                      <th className="p-3 text-right">
                        Fat (g)
                      </th>
                    </tr>
                  </thead>

                  <tbody>

                    {recipes.data.items.map((r, i) => (
                      <tr
                        key={i}
                        className="border-t border-gray-200 hover:bg-gray-50"
                      >

                        <td className="p-3">
                          {r.recipe}
                        </td>

                        <td className="p-3">
                          {titleCase(r.diet)}
                        </td>

                        <td className="p-3">
                          {titleCase(r.cuisine)}
                        </td>

                        <td className="p-3 text-right">
                          {r.protein?.toFixed(1)}
                        </td>

                        <td className="p-3 text-right">
                          {r.carbs?.toFixed(1)}
                        </td>

                        <td className="p-3 text-right">
                          {r.fat?.toFixed(1)}
                        </td>

                      </tr>
                    ))}

                    {!recipes.data.items.length && (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-4 text-center text-gray-500"
                        >
                          No recipes match.
                        </td>
                      </tr>
                    )}

                  </tbody>

                </table>

              </>
            )}


            {view === "clusters" && clusters.data && (
              <>

                <h3 className="mb-4 font-semibold">
                  Clustering Results
                </h3>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">

                  {clusters.data.clusters.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg border border-gray-200 bg-gray-50 p-4"
                    >

                      <h4 className="font-semibold text-purple-700">
                        {c.name || `Cluster ${c.id}`}
                      </h4>

                      <p className="mb-3 text-sm text-gray-600">
                        {c.size} recipes
                      </p>

                      <div className="space-y-1 text-sm">

                        <p>
                          Protein:{" "}
                          {c.centroid?.protein?.toFixed(1) ?? "N/A"} g
                        </p>

                        <p>
                          Carbs:{" "}
                          {c.centroid?.carbs?.toFixed(1) ?? "N/A"} g
                        </p>

                        <p>
                          Fat:{" "}
                          {c.centroid?.fat?.toFixed(1) ?? "N/A"} g
                        </p>

                      </div>

                      {!!c.dietMix?.length && (
                        <p className="mt-3 text-xs text-gray-600">
                          Common diets:{" "}
                          {c.dietMix
                            .slice(0, 2)
                            .map((d) => titleCase(d.diet))
                            .join(", ")}
                        </p>
                      )}

                    </div>
                  ))}

                </div>

                {clusters.data.note && (
                  <p className="mt-4 text-sm text-gray-600">
                    {clusters.data.note}
                  </p>
                )}

              </>
            )}

            {((view === "recipes" && !recipes.data) ||
              (view === "clusters" && !clusters.data)) && (
              <p className="text-sm text-gray-500">
                {error
                  ? "Unable to retrieve results."
                  : "Loading..."}
              </p>
            )}

          </div>

        </section>


        {/* ==================================================
            SECURITY AND COMPLIANCE
        ================================================== */}

        <section className="mt-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Security &amp; Compliance
          </h2>

          <div className="rounded-lg bg-white p-4 shadow-lg">

            <h3 className="mb-2 font-semibold">
              Security Status
            </h3>

            <div className="space-y-1 text-sm text-gray-600">

              <p>
                Database Encryption:{" "}
                <span className="font-semibold text-green-600">
                  Enabled at Rest
                </span>
              </p>

              <p>
                Password Protection:{" "}
                <span className="font-semibold text-green-600">
                  bcrypt Hashing
                </span>
              </p>

              <p>
                Access Control:{" "}
                <span className="font-semibold text-green-600">
                  JWT Authentication
                </span>
              </p>

              <p>
                Transport Security:{" "}
                <span className="font-semibold">
                  HTTPS in Production
                </span>
              </p>

              <p>
                GDPR Compliance:{" "}
                <span className="text-gray-500">
                  Not independently assessed
                </span>
              </p>

            </div>

          </div>

        </section>


        {/* ==================================================
            OAUTH AND 2FA INTEGRATION
        ================================================== */}

        <section className="mt-8">

          <h2 className="mb-4 text-2xl font-semibold">
            OAuth &amp; 2FA Integration
          </h2>

          <div className="rounded-lg bg-white p-4 shadow-lg">

            <h3 className="mb-2 font-semibold">
              Secure Login
            </h3>

            <p className="mb-4 text-sm text-gray-600">
              Signed in as{" "}
              <strong>{user.username}</strong>
              {" "}using{" "}
              {user.provider === "github"
                ? "GitHub OAuth."
                : "email and password."}
            </p>

            <div className="flex flex-wrap gap-4">

              <button
                disabled
                title="Google OAuth is not configured"
                className="cursor-not-allowed rounded bg-blue-600 px-4 py-2 text-white opacity-50"
              >
                Login with Google
              </button>

              <button
                onClick={onLogout}
                className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
              >
                {user.provider === "github"
                  ? "Switch Account"
                  : "Switch to GitHub Login"}
              </button>

            </div>

            <p className="mt-2 text-xs text-gray-500">
              GitHub authentication is supported.
              Google authentication is not configured.
              Switching accounts returns you to the login page.
            </p>

            <div className="mt-4">

              <label
                htmlFor="2fa"
                className="block text-sm text-gray-600"
              >
                Enter 2FA Code
              </label>

              <input
                id="2fa"
                type="text"
                disabled
                placeholder="2FA is not configured"
                className="w-full cursor-not-allowed rounded border border-gray-300 bg-gray-100 p-2"
              />

            </div>

          </div>

        </section>


        {/* ==================================================
            CLOUD RESOURCE CLEANUP
        ================================================== */}

        <section className="mt-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Cloud Resource Cleanup
          </h2>

          <div className="rounded-lg bg-white p-4 shadow-lg">

            <p className="mb-3 text-sm text-gray-600">
              Ensure that cloud resources are efficiently
              managed and cleaned up when no longer required.
            </p>

            <a
              href="https://portal.azure.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block rounded bg-red-600 px-4 py-2 text-white hover:bg-red-700"
            >
              Manage Cloud Resources
            </a>

            <p className="mt-2 text-xs text-gray-500">
              Resource cleanup requires authorized
              administrator access through Azure Portal.
            </p>

          </div>

        </section>


        {/* ==================================================
            PAGINATION
        ================================================== */}

        <section className="mt-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Pagination
          </h2>

          <div className="mt-4 flex flex-wrap justify-center gap-2">

            <button
              disabled={
                page <= 1 ||
                view !== "recipes" ||
                recipes.loading
              }
              onClick={() => setPage(page - 1)}
              className="rounded bg-gray-300 px-3 py-1 hover:bg-gray-400 disabled:opacity-50"
            >
              Previous
            </button>

            {pageButtons.map((p, i) =>
              p === "…" ? (
                <span
                  key={`gap-${i}`}
                  className="px-1 py-1"
                >
                  …
                </span>
              ) : (
                <button
                  key={p}
                  aria-current={
                    p === page ? "page" : undefined
                  }
                  disabled={
                    view !== "recipes" ||
                    recipes.loading
                  }
                  onClick={() => setPage(p)}
                  className={`rounded px-3 py-1 disabled:opacity-50 ${
                    p === page
                      ? "bg-blue-600 text-white"
                      : "bg-gray-300 hover:bg-gray-400"
                  }`}
                >
                  {p}
                </button>
              )
            )}

            <button
              disabled={
                page >= totalPages ||
                view !== "recipes" ||
                recipes.loading
              }
              onClick={() => setPage(page + 1)}
              className="rounded bg-gray-300 px-3 py-1 hover:bg-gray-400 disabled:opacity-50"
            >
              Next
            </button>

          </div>

          {view === "recipes" && (
            <p className="mt-3 text-center text-sm text-gray-600">
              Page {totalPages === 0 ? 0 : page} of {totalPages}
            </p>
          )}

        </section>

      </main>


      {/* ====================================================
          FOOTER
      ==================================================== */}

      <footer className="mt-10 bg-blue-600 p-4 text-center text-white">

        <p>
          &copy; {new Date().getFullYear()} Nutritional
          Insights. All Rights Reserved.
        </p>

      </footer>

    </div>
  );
}
