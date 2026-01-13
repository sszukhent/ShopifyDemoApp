import type {
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useState, useMemo } from "react";
import { useLoaderData, Link, useNavigation } from "react-router";
import { getDashboardMetrics } from "../utils/analytics.server";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";

// Visual progress bar component for health scores
function HealthProgressBar({ score, size = 'medium' }: { score: number; size?: 'small' | 'medium' | 'large' }) {
  const getColor = (s: number) => {
    if (s >= 75) return '#22c55e'; // green
    if (s >= 50) return '#f59e0b'; // amber
    return '#ef4444'; // red
  };

  const heights = { small: '6px', medium: '10px', large: '14px' };

  return (
    <div style={{
      width: '100%',
      backgroundColor: '#e5e7eb',
      borderRadius: '9999px',
      overflow: 'hidden',
      height: heights[size]
    }}>
      <div style={{
        width: `${score}%`,
        backgroundColor: getColor(score),
        height: '100%',
        borderRadius: '9999px',
        transition: 'width 0.3s ease-in-out'
      }} />
    </div>
  );
}

type ProductEdge = {
  node: {
    id: string;
    title: string;
    status: string;
    description: string;
    tags: string[];
    featuredImage: {
      url: string;
    } | null;
    seo: {
      title: string | null;
      description: string | null;
    };
  };
}

type ProductWithHealth = ProductEdge & {
  healthScore: number;
  missingFields: string[];
}

function calculateHealthScore(product: ProductEdge['node']): number {
  let score = 0;

  // Has description? +25 points
  if (product.description && product.description.length > 0) {
    score += 25;
  }

  // Has tags? +25 points
  if (product.tags && product.tags.length > 0) {
    score += 25;
  }

  // Has image? +25 points
  if (product.featuredImage) {
    score += 25;
  }

  // Has SEO description? +25 points
  if (product.seo.description && product.seo.description.length > 0) {
    score += 25;
  }

  return score;
}

function getScoreColor(score: number): 'success' | 'warning' | 'critical' {
  if (score >= 75) return 'success';
  if (score >= 50) return 'warning';
  return 'critical';
}

function getMissingFields(product: ProductEdge['node']): string[] {
  const missing: string[] = [];

  if (!product.description || product.description.length === 0) {
    missing.push('Description');
  }

  if (!product.tags || product.tags.length === 0) {
    missing.push('Tags');
  }

  if (!product.featuredImage) {
    missing.push('Image');
  }

  if (!product.seo.description || product.seo.description.length === 0) {
    missing.push('SEO Description');
  }

  return missing;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);

  const url = new URL(request.url);
  const limit = parseInt(url.searchParams.get('limit') || '10');
  const cursor = url.searchParams.get('cursor') || null;
  const direction = url.searchParams.get('direction') || 'forward';
  const page = parseInt(url.searchParams.get('page') || '1');

  // Get dashboard metrics
  const [metrics, countResponse] = await Promise.all([
    getDashboardMetrics(admin),
    admin.graphql(
      `#graphql
        query {
          productsCount {
            count
          }
        }
      `
    )
  ]);

  const countData = await countResponse.json();
  const totalCount = countData.data.productsCount.count;

  // Existing pagination query...
  const query = direction === 'backward'
    ? `#graphql
        query($last: Int!, $before: String) {
          products(last: $last, before: $before) {
            edges {
              cursor
              node {
                id
                title
                status
                description
                tags
                featuredImage { url }
                seo {
                  title
                  description
                }
              }
            }
            pageInfo {
              hasNextPage
              hasPreviousPage
              endCursor
              startCursor
            }
          }
        }
      `
    : `#graphql
        query($first: Int!, $after: String) {
          products(first: $first, after: $after) {
            edges {
              cursor
              node {
                id
                title
                status
                description
                tags
                featuredImage { url }
                seo {
                  title
                  description
                }
              }
            }
            pageInfo {
              hasNextPage
              hasPreviousPage
              endCursor
              startCursor
            }
          }
        }
      `;

  const variables = direction === 'backward'
    ? { last: limit, before: cursor }
    : { first: limit, after: cursor };

  const response = await admin.graphql(query, { variables });
  const data = await response.json();

  // Pre-compute health scores on server to avoid client-side recalculation
  const productsWithHealth: ProductWithHealth[] = data.data.products.edges.map((edge: ProductEdge) => {
    const score = calculateHealthScore(edge.node);
    const missing = getMissingFields(edge.node);
    return {
      ...edge,
      healthScore: score,
      missingFields: missing
    };
  });

  return {
    products: productsWithHealth,
    pageInfo: data.data.products.pageInfo,
    shop: session.shop,
    currentLimit: limit,
    currentPage: page,
    totalCount,
    metrics,
  };
};

export default function Index() {
  const { products, shop, pageInfo, currentLimit, totalCount, currentPage, metrics } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [filter, setFilter] = useState<'all' | 'needsWork' | 'good'>("all");

  const isLoading = navigation.state === "loading";

  // Memoize filtered products to prevent recalculation on every render
  const filteredProducts = useMemo(() => {
    return products.filter((product: ProductWithHealth) => {
      if (filter === 'needsWork') {
        return product.healthScore < 75;
      } else if (filter === 'good') {
        return product.healthScore >= 75;
      }
      return true;
    });
  }, [products, filter]);

  // Memoize filter counts to prevent recalculation
  const filterCounts = useMemo(() => {
    const needsWork = products.filter((p: ProductWithHealth) => p.healthScore < 75).length;
    const good = products.filter((p: ProductWithHealth) => p.healthScore >= 75).length;
    return { needsWork, good, all: products.length };
  }, [products]);

  // Calculate completion percentage for visual display
  const completionPercentage = metrics.totalProducts > 0
    ? Math.round(((metrics.totalProducts - metrics.criticalProducts) / metrics.totalProducts) * 100)
    : 100;

  return (
    <s-page heading="Product Health Dashboard">


      <s-stack direction="block" gap="large-200">
        {isLoading && (
          <s-box padding="base" background="subdued">
            <s-stack direction="inline" gap="small" alignItems="center">
              <s-text>Loading...</s-text>
              <div style={{ width: '100px' }}>
                <HealthProgressBar score={50} size="small" />
              </div>
            </s-stack>
          </s-box>
        )}
        {/* Quick Actions Bar */}
        <s-box padding="base" background="subdued" borderRadius="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <s-text type="strong">Quick Actions:</s-text>
            <Link to="/app/bulk-editor">
              <s-button variant="secondary" size="slim">Bulk Editor</s-button>
            </Link>
            <Link to="/app/analytics">
              <s-button variant="secondary" size="slim">View Analytics</s-button>
            </Link>
            {metrics.criticalProducts > 0 && (
              <s-button variant="tertiary" size="slim" onClick={() => setFilter('needsWork')}>
                Fix {metrics.criticalProducts} Critical Products
              </s-button>
            )}
          </s-stack>
        </s-box>

        <s-section heading="Overview">
          <s-stack direction="block" gap="large">
            {/* Top row - Main stats with visual progress */}
            <s-stack direction="inline" gap="large">
              <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                <s-stack direction="block" gap="small">
                  <s-text type="strong">Total Products</s-text>
                  <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{metrics.totalProducts}</s-text>
                  <s-stack direction="inline" gap="small">
                    <s-badge tone="success">{metrics.activeProducts} Active</s-badge>
                    <s-badge>{metrics.draftProducts} Draft</s-badge>
                  </s-stack>
                </s-stack>
              </s-box>

              <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                <s-stack direction="block" gap="small">
                  <s-text type="strong">Average Health Score</s-text>
                  <s-stack direction="inline" alignItems="center" gap="small">
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{metrics.averageScore}</s-text>
                    <s-text color="subdued">/100</s-text>
                    <s-badge tone={getScoreColor(metrics.averageScore)}>
                      {metrics.averageScore >= 75 ? 'Good' : metrics.averageScore >= 50 ? 'Fair' : 'Poor'}
                    </s-badge>
                  </s-stack>
                  <HealthProgressBar score={metrics.averageScore} size="medium" />
                </s-stack>
              </s-box>

              <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                <s-stack direction="block" gap="small">
                  <s-text type="strong">Catalog Completion</s-text>
                  <s-stack direction="inline" alignItems="center" gap="small">
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{completionPercentage}%</s-text>
                    <s-text color="subdued">products healthy</s-text>
                  </s-stack>
                  <HealthProgressBar score={completionPercentage} size="medium" />
                </s-stack>
              </s-box>
            </s-stack>

            {/* Bottom row - Issues that need attention */}
            {(metrics.criticalProducts > 0 || metrics.missingImages > 0 || metrics.missingSEO > 0) && (
              <s-box padding="large" borderWidth="base" borderRadius="base" background="subdued">
                <s-stack direction="block" gap="base">
                  <s-stack direction="inline" alignItems="center" gap="base">
                    <s-text type="strong">Needs Attention</s-text>
                    <s-badge tone="critical">{metrics.criticalProducts + metrics.missingImages + metrics.missingSEO} total issues</s-badge>
                  </s-stack>
                  <s-stack direction="inline" gap="large">
                    {metrics.criticalProducts > 0 && (
                      <s-box padding="base" borderRadius="base" borderWidth="base">
                        <s-stack direction="block" gap="small">
                          <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{metrics.criticalProducts}</s-text>
                          <s-text>Critical (Score &lt; 50)</s-text>
                        </s-stack>
                      </s-box>
                    )}
                    {metrics.missingImages > 0 && (
                      <s-box padding="base" borderRadius="base" borderWidth="base">
                        <s-stack direction="block" gap="small">
                          <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{metrics.missingImages}</s-text>
                          <s-text>Missing Images</s-text>
                        </s-stack>
                      </s-box>
                    )}
                    {metrics.missingSEO > 0 && (
                      <s-box padding="base" borderRadius="base" borderWidth="base">
                        <s-stack direction="block" gap="small">
                          <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{metrics.missingSEO}</s-text>
                          <s-text>Missing SEO</s-text>
                        </s-stack>
                      </s-box>
                    )}
                    {metrics.missingTags > 0 && (
                      <s-box padding="base" borderRadius="base" borderWidth="base">
                        <s-stack direction="block" gap="small">
                          <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{metrics.missingTags}</s-text>
                          <s-text>Untagged</s-text>
                        </s-stack>
                      </s-box>
                    )}
                  </s-stack>
                </s-stack>
              </s-box>
            )}

            {/* Success state when everything is good */}
            {metrics.criticalProducts === 0 && metrics.missingImages === 0 && metrics.missingSEO === 0 && metrics.totalProducts > 0 && (
              <s-box padding="large" borderWidth="base" borderRadius="base" background="subdued">
                <s-stack direction="inline" alignItems="center" gap="base">
                  <s-text type="strong">All products are healthy!</s-text>
                  <s-badge tone="success">No issues found</s-badge>
                </s-stack>
              </s-box>
            )}
          </s-stack>
        </s-section>

        <s-section heading="Product Details">
          <s-stack direction="block" gap="large">
            <s-stack direction="inline" gap="small">
              <s-button onClick={() => setFilter('all')} variant={filter === 'all' ? 'primary' : 'secondary'}>
                All ({filterCounts.all})
              </s-button>
              <s-button onClick={() => setFilter('needsWork')} variant={filter === 'needsWork' ? 'primary' : 'secondary'}>
                Needs Work ({filterCounts.needsWork})
              </s-button>
              <s-button onClick={() => setFilter('good')} variant={filter === 'good' ? 'primary' : 'secondary'}>
                Good ({filterCounts.good})
              </s-button>
            </s-stack>

            {/* Empty state when no products match filter */}
            {filteredProducts.length === 0 && (
              <s-box padding="large" borderWidth="base" borderRadius="base" background="subdued">
                <s-stack direction="block" gap="base" alignItems="center">
                  <s-text type="strong">No products found</s-text>
                  <s-text>
                    {filter === 'needsWork'
                      ? 'Great news! No products need work on this page.'
                      : filter === 'good'
                        ? 'No products with good health scores on this page.'
                        : 'No products to display.'
                    }
                  </s-text>
                  {filter !== 'all' && (
                    <s-button variant="secondary" onClick={() => setFilter('all')}>
                      Show All Products
                    </s-button>
                  )}
                </s-stack>
              </s-box>
            )}

            <s-stack direction="block" gap="base">
              {filteredProducts.map((product: ProductWithHealth) => {
                return (
                  <s-box
                    key={product.node.id}
                    padding="base"
                    borderWidth="base"
                    borderRadius="base"
                    background={product.healthScore < 50 ? "subdued" : undefined}
                  >
                    <s-stack direction="block" gap="base">
                      <s-stack direction="inline" alignItems="center" gap="large">
                        <s-stack direction="block" gap="small" style={{ flex: 1 }}>
                          <s-text style={{ fontWeight: '600' }}>{product.node.title}</s-text>
                          <s-badge tone={product.node.status === 'ACTIVE' ? 'success' : undefined}>
                            {product.node.status}
                          </s-badge>
                        </s-stack>
                        <s-stack direction="block" gap="small" style={{ width: '140px' }}>
                          <s-badge tone={getScoreColor(product.healthScore)}>{product.healthScore}/100</s-badge>
                          <HealthProgressBar score={product.healthScore} size="small" />
                        </s-stack>
                      </s-stack>

                      {product.missingFields.length > 0 && (
                        <s-stack direction="inline" gap="small" alignItems="center">
                          <s-text color="subdued">Missing:</s-text>
                          {product.missingFields.map(field => (
                            <s-badge key={field} tone="warning">{field}</s-badge>
                          ))}
                        </s-stack>
                      )}

                      <s-stack direction="inline" gap="large">
                        <s-link
                          href={`https://${shop}/admin/products/${product.node.id.split('/').pop()}`}
                          target="_blank"
                        >Edit in Shopify</s-link>
                        <Link to={`/app/bulk-editor?search=${encodeURIComponent(product.node.title)}`}>
                          <s-text>Bulk Edit</s-text>
                        </Link>
                      </s-stack>
                    </s-stack>
                  </s-box>
                );
              })}
            </s-stack>

            {/* Pagination controls */}
            <s-box padding="base" background="subdued" borderRadius="base">
              <s-stack direction="block" gap="base">
                <s-stack direction="inline" gap="base" alignItems="center">
                  <s-text style={{ fontWeight: '500' }}>Products per page:</s-text>
                  <s-stack direction="inline" gap="small">
                    <Link to="/app?limit=10">
                      <s-button variant={currentLimit === 10 ? 'primary' : 'secondary'} size="slim">10</s-button>
                    </Link>
                    <Link to="/app?limit=25">
                      <s-button variant={currentLimit === 25 ? 'primary' : 'secondary'} size="slim">25</s-button>
                    </Link>
                    <Link to="/app?limit=50">
                      <s-button variant={currentLimit === 50 ? 'primary' : 'secondary'} size="slim">50</s-button>
                    </Link>
                  </s-stack>
                </s-stack>

                <s-stack direction="inline" gap="base" alignItems="center">
                  {pageInfo.hasPreviousPage ? (
                    <Link to={`/app?limit=${currentLimit}&cursor=${pageInfo.startCursor}&direction=backward&page=${currentPage - 1}`}>
                      <s-button variant="secondary">← Previous</s-button>
                    </Link>
                  ) : (
                    <s-button variant="secondary" disabled>← Previous</s-button>
                  )}

                  <s-text color="subdued">
                    Showing {((currentPage - 1) * currentLimit) + 1}-{Math.min(currentPage * currentLimit, totalCount)} of {totalCount} products
                  </s-text>

                  {pageInfo.hasNextPage ? (
                    <Link to={`/app?limit=${currentLimit}&cursor=${pageInfo.endCursor}&direction=forward&page=${currentPage + 1}`}>
                      <s-button variant="secondary">Next →</s-button>
                    </Link>
                  ) : (
                    <s-button variant="secondary" disabled>Next →</s-button>
                  )}
                </s-stack>
              </s-stack>
            </s-box>
          </s-stack>
        </s-section>
      </s-stack>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
