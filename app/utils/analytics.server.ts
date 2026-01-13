type ProductEdge = {
  node: {
    id: string;
    title: string;
    status: string;
    tags: string[];
    description: string;
    featuredImage: { url: string } | null;
    seo: {
      title: string | null;
      description: string | null;
    };
  };
};

// Cached products with timestamp for request-level caching
let cachedProducts: { data: any[] | null; timestamp: number; fields: string } = {
  data: null,
  timestamp: 0,
  fields: ''
};
const CACHE_TTL = 5000; // 5 second cache for same-request deduplication

// Helper function to fetch all products with pagination
async function fetchAllProducts(admin: any, fields: string, maxProducts = 1000) {
  // Check cache for same fields within TTL (helps with parallel calls on same page)
  const now = Date.now();
  if (cachedProducts.data && cachedProducts.fields === fields && (now - cachedProducts.timestamp) < CACHE_TTL) {
    return cachedProducts.data;
  }

  const allProducts: any[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  const pageSize = 250;

  while (hasNextPage && allProducts.length < maxProducts) {
    const query = `#graphql
      query($first: Int!, $after: String) {
        products(first: $first, after: $after) {
          edges {
            node {
              ${fields}
            }
          }
          pageInfo {
            hasNextPage
            endCursor
          }
        }
      }
    `;

    const response = await admin.graphql(query, {
      variables: { first: pageSize, after: cursor }
    });

    const data = await response.json();
    const edges = data.data.products.edges;

    allProducts.push(...edges);
    hasNextPage = data.data.products.pageInfo.hasNextPage;
    cursor = data.data.products.pageInfo.endCursor;

    // Safety break to avoid infinite loops
    if (!hasNextPage || edges.length === 0) break;
  }

  // Update cache
  cachedProducts = { data: allProducts, timestamp: now, fields };

  return allProducts;
}

// Unified fetch for all analytics - single query gets all needed fields
async function fetchProductsForAnalytics(admin: any) {
  return fetchAllProducts(admin, `
    id
    status
    description
    tags
    featuredImage { url }
    seo {
      description
    }
  `);
}

// Calculate health score for a product (reusable)
function calculateProductHealthScore(product: ProductEdge['node']): number {
  let score = 0;
  if (product.description?.length > 0) score += 25;
  if (product.tags?.length > 0) score += 25;
  if (product.featuredImage) score += 25;
  if (product.seo?.description?.length > 0) score += 25;
  return score;
}

// Get all analytics data in a single call - more efficient for analytics page
export async function getAllAnalytics(admin: any) {
  const products = await fetchProductsForAnalytics(admin);

  // Process all analytics in a single pass over the data
  const tagCounts: Record<string, number> = {};
  let untaggedCount = 0;
  let activeProducts = 0;
  let draftProducts = 0;
  let missingImages = 0;
  let missingTags = 0;
  let missingSEO = 0;
  const scores: number[] = [];

  // Field-specific missing counts for detailed breakdown
  const missingFields = {
    description: 0,
    tags: 0,
    image: 0,
    seo: 0
  };

  for (const edge of products) {
    const product = edge.node;

    // Tag analytics
    if (product.tags.length === 0) {
      untaggedCount++;
      missingTags++;
      missingFields.tags++;
    } else {
      for (const tag of product.tags) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      }
    }

    // Status counts
    if (product.status === 'ACTIVE') activeProducts++;
    else if (product.status === 'DRAFT') draftProducts++;

    // Missing fields
    if (!product.featuredImage) {
      missingImages++;
      missingFields.image++;
    }
    if (!product.seo?.description || product.seo.description.length === 0) {
      missingSEO++;
      missingFields.seo++;
    }
    if (!product.description || product.description.length === 0) {
      missingFields.description++;
    }

    // Health score
    scores.push(calculateProductHealthScore(product));
  }

  const totalProducts = products.length;
  const averageScore = totalProducts > 0
    ? Math.round(scores.reduce((a, b) => a + b, 0) / totalProducts)
    : 0;

  // Tag stats sorted by count
  const tagStats = Object.entries(tagCounts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);

  // Health distribution
  const distribution = {
    excellent: scores.filter(s => s === 100).length,
    good: scores.filter(s => s >= 75 && s < 100).length,
    fair: scores.filter(s => s >= 50 && s < 75).length,
    poor: scores.filter(s => s < 50).length
  };

  return {
    tagData: {
      tagStats,
      totalProducts,
      untaggedCount,
      avgTagsPerProduct: totalProducts > 0
        ? Math.round((Object.values(tagCounts).reduce((a, b) => a + b, 0) / totalProducts) * 10) / 10
        : 0
    },
    healthData: {
      averageScore,
      totalProducts,
      distribution,
      missingFields
    },
    dashboardMetrics: {
      totalProducts,
      activeProducts,
      draftProducts,
      averageScore,
      criticalProducts: distribution.poor,
      missingImages,
      missingTags,
      missingSEO
    }
  };
}

// Legacy individual functions - kept for backward compatibility
// Prefer using getAllAnalytics() for better performance when loading analytics page

export async function getTagAnalytics(admin: any) {
  const { tagData } = await getAllAnalytics(admin);
  return tagData;
}

export async function getHealthTrends(admin: any) {
  const { healthData } = await getAllAnalytics(admin);
  return healthData;
}

export async function getDashboardMetrics(admin: any) {
  const { dashboardMetrics } = await getAllAnalytics(admin);
  return dashboardMetrics;
}
