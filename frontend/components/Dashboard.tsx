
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


// ==============================================
// CHART COMPONENTS
// ==============================================

const MacroBarChart = dynamic(
  () => import("./charts/MacroBarChart"),
  { ssr: false },
);

const ProteinCarbScatter = dynamic(
  () => import("./charts/ProteinCarbScatter"),
  { ssr: false },
);

const CorrelationHeatmap = dynamic(
  () => import("./charts/CorrelationHeatmap"),
  { ssr: false },
);

const DistributionPie = dynamic(
  () => import("./charts/DistributionPie"),
  { ssr: false },
);

const DEFAULT_DIETS = [
  "dash",
  "keto",
  "mediterranean",
  "paleo",
  "vegan",
];


// ==============================================
// DASHBOARD PROPERTIES
// ==============================================

type DashboardProps = {
  user: User;
  onLogout: () => void;
};


// ==============================================
// CHART CARD
// ==============================================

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
      <h3 className="font-semibold">
        {title}
      </h3>

      <p className="text-sm text-gray-600">
        {text}
      </p>

      <div className="relative mt-2 h-48 w-full">
        {children}
      </div>
    </div>
  );
}


// ==============================================
// API EXECUTION AND CACHE METADATA
// ==============================================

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

  const src = meta.dataSource;

  const source =
    src.type === "cosmos-db"
      ? `Cosmos DB / ${src.database ?? "NutritionalInsights"}`
      : src.type === "azure-blob"
        ? `${src.account}/${src.container}/${src.blob}`
        : src.path ?? "Unknown";

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3 text-sm">

      <div className="flex flex-wrap items-center gap-3">

        <span className="font-mono font-semibold">
          /{endpoint}
        </span>

        <span
          className={
            meta.cacheHit
              ? "font-semibold text-green-700"
              : "font-semibold text-orange-600"
          }
        >
          {meta.cacheHit
            ? "Cache hit"
            : "Cache miss"}
        </span>

        <span>
          Execution: {meta.executionTimeMs} ms
        </span>

        <span>
          Compute: {meta.computeMs} ms
        </span>

        <span>
          Round trip: {roundTripMs ?? 0} ms
        </span>

      </div>

      <div className="mt-2 text-gray-600">
        {meta.filteredRecords.toLocaleString()} of{" "}
        {meta.totalRecords.toLocaleString()} records
        {" · "}
        Source: {source}
      </div>

      {meta.datasetVersion && (
        <div className="mt-1 break-all text-xs text-gray-500">
          Dataset version: {meta.datasetVersion}
        </div>
      )}

      <div className="mt-1 text-xs text-gray-500">
        Generated:{" "}
        {new Date(meta.generatedAt).toLocaleString()}
      </div>

      {meta.cachedAt && (
        <div className="mt-1 text-xs text-gray-500">
          Cached at:{" "}
          {new Date(meta.cachedAt).toLocaleString()}
        </div>
      )}

    </div>
  );
}


// ==============================================
// MAIN DASHBOARD
// ==============================================

export default function Dashboard({
  user,
  onLogout,
}: DashboardProps) {

  // --------------------------------------------
  // STATE MANAGEMENT
  // --------------------------------------------

  const [diet, setDiet] = useState("all");

  const [searchInput, setSearchInput] =
    useState("");

  const [search, setSearch] = useState("");

  const [page, setPage] = useState(1);

  const [view, setView] = useState<
    "recipes" | "clusters"
  >("recipes");


  // --------------------------------------------
  // API ENDPOINTS
  // --------------------------------------------

  const insights =
    useEndpoint<InsightsResponse>("insights");

  const recipes =
    useEndpoint<RecipesResponse>("recipes");

  const clusters =
    useEndpoint<ClustersResponse>("clusters");

  const { load: loadInsights } = insights;
  const { load: loadRecipes } = recipes;
  const { load: loadClusters } = clusters;


  // --------------------------------------------
  // DEBOUNCED KEYWORD SEARCH
  // --------------------------------------------

  useEffect(() => {

    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);

  }, [searchInput]);


  // --------------------------------------------
  // LOAD PRECOMPUTED VISUALIZATIONS
  // --------------------------------------------

  useEffect(() => {

    loadInsights({ diet });

  }, [diet, loadInsights]);


  // --------------------------------------------
  // LOAD FILTERED AND PAGINATED RECIPES
  // --------------------------------------------

  useEffect(() => {

    loadRecipes({
      diet,
      search,
      page,
      pageSize: 10,
    });

  }, [diet, search, page, loadRecipes]);


  // --------------------------------------------
  // RESPONSE DATA
  // --------------------------------------------

  const I = insights.data;

  const diets =
    I?.filters.availableDiets ?? DEFAULT_DIETS;

  const totalPages =
    recipes.data?.totalPages ?? 1;

  const error =
    insights.error ||
    (
      view === "recipes"
        ? recipes.error
        : clusters.error
    );


  // --------------------------------------------
  // CHART LOADING STATE
  // --------------------------------------------

  const chartBody = (
    node: React.ReactNode,
  ) =>

    !I ? (

      <div className="h-full animate-pulse rounded bg-gray-100" />

    ) : I.summary.recipes === 0 ? (

      <p className="pt-16 text-center text-sm text-gray-500">
        No recipes match.
      </p>

    ) : (

      node

    );


  // --------------------------------------------
  // PAGINATION BUTTONS
  // --------------------------------------------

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


  // ============================================
  // DASHBOARD INTERFACE
  // ============================================

  return (

    <div className="flex min-h-screen flex-col bg-gray-100 text-gray-900">

      {/* ====================================== */}
      {/* HEADER AND AUTHENTICATED USER          */}
      {/* ====================================== */}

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
                  ? "GitHub account"
                  : "Email account"}
              </p>

            </div>

            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-white px-4 py-2 text-sm font-medium hover:bg-blue-700"
            >
              Logout
            </button>

          </div>

        </div>

      </header>


      <main className="container mx-auto flex-1 p-6">

        {/* ==================================== */}
        {/* ERROR MESSAGE                       */}
        {/* ==================================== */}

        {error && (

          <div
            role="alert"
            className="mb-6 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </div>

        )}


        {/* ==================================== */}
        {/* NUTRITIONAL VISUALIZATIONS           */}
        {/* ==================================== */}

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
                ),
              )}

            </ChartCard>


            <ChartCard
              title="Scatter Plot"
              text="Nutrient relationships (protein vs carbs)."
            >

              {chartBody(
                I && (
                  <ProteinCarbScatter
                    data={I.scatter}
                  />
                ),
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
                ),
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
                ),
              )}

            </ChartCard>

          </div>

        </section>


        {/* ==================================== */}
        {/* FILTERS AND KEYWORD SEARCH           */}
        {/* ==================================== */}

        <section className="mb-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Filters and Data Interaction
          </h2>

          <div className="flex flex-wrap gap-4">

            <input
              type="text"
              placeholder="Search recipes by keyword"
              aria-label="Search recipes by keyword"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setView("recipes");
              }}
              className="w-full rounded border border-gray-300 bg-white p-2 sm:w-auto"
            />

            <select
              aria-label="Filter by diet type"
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

          <p className="mt-2 text-sm text-gray-500">
            Diet filters apply to visualizations and recipes.
            Keyword searches apply to recipe results.
          </p>

        </section>


        {/* ==================================== */}
        {/* API DATA INTERACTION                */}
        {/* ==================================== */}

        <section className="mb-8">

          <h2 className="mb-4 text-2xl font-semibold">
            API Data Interaction
          </h2>

          <div className="flex flex-wrap gap-4">

            <button
              type="button"
              className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-60"
              disabled={insights.loading}
              onClick={() => loadInsights({ diet })}
            >

              {insights.loading
                ? "Loading…"
                : "Get Nutritional Insights"}

            </button>


            <button
              type="button"
              className="rounded bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-60"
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
            >

              {recipes.loading
                ? "Loading…"
                : "Get Recipes"}

            </button>


            <button
              type="button"
              className="rounded bg-purple-600 px-4 py-2 text-white hover:bg-purple-700 disabled:opacity-60"
              disabled={clusters.loading}
              onClick={() => {

                setView("clusters");

                loadClusters({
                  diet,
                  k: 3,
                });

              }}
            >

              {clusters.loading
                ? "Loading…"
                : "Get Clusters"}

            </button>

          </div>


          {/* ================================== */}
          {/* API METADATA                      */}
          {/* ================================== */}

          <div className="mt-4 space-y-2">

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


          {/* ================================== */}
          {/* RECIPES AND CLUSTER RESULTS       */}
          {/* ================================== */}

          <div className="mt-4 overflow-x-auto rounded-lg bg-white p-4 shadow-lg">

            {view === "recipes" &&
              recipes.data && (

              <>

                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">

                  <h3 className="text-lg font-semibold">
                    Recipe Results
                  </h3>

                  <p className="text-sm text-gray-600">

                    {recipes.data.totalItems.toLocaleString()}{" "}
                    matching recipes

                  </p>

                </div>

                <table className="w-full text-left text-sm">

                  <thead className="text-gray-600">

                    <tr>

                      <th className="p-2">
                        Recipe
                      </th>

                      <th className="p-2">
                        Diet
                      </th>

                      <th className="p-2">
                        Cuisine
                      </th>

                      <th className="p-2 text-right">
                        Protein (g)
                      </th>

                      <th className="p-2 text-right">
                        Carbs (g)
                      </th>

                      <th className="p-2 text-right">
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

                        <td className="p-2">
                          {r.recipe}
                        </td>

                        <td className="p-2">
                          {titleCase(r.diet)}
                        </td>

                        <td className="p-2">
                          {titleCase(r.cuisine)}
                        </td>

                        <td className="p-2 text-right">
                          {r.protein?.toFixed(1)}
                        </td>

                        <td className="p-2 text-right">
                          {r.carbs?.toFixed(1)}
                        </td>

                        <td className="p-2 text-right">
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
                          No recipes match your search.
                        </td>

                      </tr>

                    )}

                  </tbody>

                </table>

              </>

            )}


            {/* ================================ */}
            {/* CLUSTER RESULTS                  */}
            {/* ================================ */}

            {view === "clusters" &&
              clusters.data && (

              <>

                <h3 className="mb-4 text-lg font-semibold">
                  Nutritional Clusters
                </h3>

                <ul className="space-y-3 text-sm">

                  {clusters.data.clusters.map((c) => (

                    <li
                      key={c.id}
                      className="rounded-lg border border-gray-200 p-3"
                    >

                      <strong>
                        {c.name ?? `Cluster ${c.id}`}
                      </strong>

                      {" — "}

                      {c.size} recipes

                      {" · avg "}

                      {Math.round(
                        c.centroid.protein ?? 0,
                      )}{" "}
                      g protein,

                      {" "}

                      {Math.round(
                        c.centroid.carbs ?? 0,
                      )}{" "}
                      g carbs,

                      {" "}

                      {Math.round(
                        c.centroid.fat ?? 0,
                      )}{" "}
                      g fat

                      {c.dietMix?.length > 0 && (

                        <>

                          {" · mostly "}

                          {c.dietMix
                            .slice(0, 2)
                            .map((d) =>
                              titleCase(d.diet),
                            )
                            .join(" and ")}

                        </>

                      )}

                    </li>

                  ))}


                  {!clusters.data.clusters.length && (

                    <li className="text-gray-500">

                      {clusters.data.note ??
                        "No recipes match."}

                    </li>

                  )}

                </ul>

              </>

            )}


            {/* ================================ */}
            {/* LOADING STATE                    */}
            {/* ================================ */}

            {(
              (view === "recipes" && !recipes.data) ||
              (view === "clusters" && !clusters.data)
            ) && (

              <p className="text-sm text-gray-500">
                {error
                  ? "Unable to load results."
                  : "Loading…"}
              </p>

            )}

          </div>

        </section>


        {/* ==================================== */}
        {/* PAGINATION                          */}
        {/* ==================================== */}

        {view === "recipes" && (

          <section className="mb-8">

            <h2 className="mb-4 text-2xl font-semibold">
              Pagination
            </h2>

            <p className="text-center text-sm text-gray-600">

              {totalPages > 0
                ? `Page ${page} of ${totalPages}`
                : "No matching recipes"}

            </p>

            <div className="mt-4 flex flex-wrap justify-center gap-2">

              <button
                type="button"
                className="rounded bg-gray-300 px-3 py-1 hover:bg-gray-400 disabled:opacity-50"
                disabled={
                  page <= 1 ||
                  recipes.loading
                }
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>


              {pageButtons.map((p, i) =>

                p === "…" ? (

                  <span
                    key={`gap${i}`}
                    className="px-1 py-1"
                  >
                    …
                  </span>

                ) : (

                  <button
                    type="button"
                    key={p}
                    aria-current={
                      p === page
                        ? "page"
                        : undefined
                    }
                    disabled={recipes.loading}
                    onClick={() => setPage(p)}
                    className={`rounded px-3 py-1 disabled:opacity-50 ${
                      p === page
                        ? "bg-blue-600 text-white"
                        : "bg-gray-300 hover:bg-gray-400"
                    }`}
                  >
                    {p}
                  </button>

                ),

              )}


              <button
                type="button"
                className="rounded bg-gray-300 px-3 py-1 hover:bg-gray-400 disabled:opacity-50"
                disabled={
                  page >= totalPages ||
                  recipes.loading
                }
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>

            </div>

          </section>

        )}


        {/* ==================================== */}
        {/* SECURITY AND AUTHENTICATION         */}
        {/* ==================================== */}

        <section className="mt-8">

          <h2 className="mb-4 text-2xl font-semibold">
            Security &amp; Authentication
          </h2>

          <div className="grid gap-4 rounded-lg bg-white p-4 shadow-lg sm:grid-cols-3">

            <div>

              <h3 className="font-semibold">
                Database Encryption
              </h3>

              <p className="text-sm text-gray-600">
                Azure Cosmos DB encryption at rest
              </p>

            </div>


            <div>

              <h3 className="font-semibold">
                Access Control
              </h3>

              <p className="text-sm text-gray-600">
                JWT-protected nutritional API endpoints
              </p>

            </div>


            <div>

              <h3 className="font-semibold">
                Authentication Provider
              </h3>

              <p className="text-sm font-medium text-green-700">

                {user.provider === "github"
                  ? "GitHub OAuth"
                  : "Email and password"}

              </p>

            </div>

          </div>

        </section>

      </main>


      {/* ====================================== */}
      {/* FOOTER                                */}
      {/* ====================================== */}

      <footer className="mt-10 bg-blue-600 p-4 text-center text-white">

        <p>
          &copy; {new Date().getFullYear()}{" "}
          Nutritional Insights. All Rights Reserved.
        </p>

      </footer>

    </div>

  );
}
