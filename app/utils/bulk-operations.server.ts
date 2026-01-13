// Batch size for concurrent operations (Shopify rate limiting consideration)
const BATCH_SIZE = 10;

// Helper to process items in batches with controlled concurrency
async function processBatches<T, R>(
  items: T[],
  processor: (item: T) => Promise<R>,
  batchSize = BATCH_SIZE
): Promise<R[]> {
  const results: R[] = [];

  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map(processor));
    results.push(...batchResults);
  }

  return results;
}

export async function bulkUpdateTags(
  admin: any,
  productIds: string[],
  tags: string,
  actionType: 'add' | 'remove' | 'replace'
) {
  const tagArray = tags.split(',').map(t => t.trim()).filter(t => t.length > 0);

  // For replace action, we don't need to fetch current tags
  if (actionType === 'replace') {
    const results = await processBatches(productIds, async (productId) => {
      const updateResponse = await admin.graphql(
        `#graphql
          mutation($input: ProductInput!) {
            productUpdate(input: $input) {
              product { id tags }
              userErrors { field message }
            }
          }
        `,
        { variables: { input: { id: productId, tags: tagArray } } }
      );
      const result = await updateResponse.json();
      return {
        success: !result.data.productUpdate.userErrors.length,
        productId,
        errors: result.data.productUpdate.userErrors
      };
    });
    return results;
  }

  // For add/remove, batch fetch products to get current tags
  // Handle pagination for large product sets
  const productsMap = new Map<string, string[]>();

  // Split product IDs into chunks for query (max ~100 per query for URL length)
  const chunkSize = 100;
  for (let i = 0; i < productIds.length; i += chunkSize) {
    const chunk = productIds.slice(i, i + chunkSize);
    const productIdsParam = chunk.map(id => `id:${id.split('/').pop()}`).join(' OR ');

    const batchFetchResponse = await admin.graphql(
      `#graphql
        query($query: String!) {
          products(first: 250, query: $query) {
            edges {
              node {
                id
                tags
              }
            }
          }
        }
      `,
      { variables: { query: productIdsParam } }
    );

    const batchData = await batchFetchResponse.json();
    batchData.data.products.edges.forEach((edge: any) => {
      productsMap.set(edge.node.id, edge.node.tags);
    });
  }

  // Process updates with controlled concurrency
  const results = await processBatches(productIds, async (productId) => {
    const currentTags = productsMap.get(productId) || [];

    // Calculate new tags based on action
    let newTags: string[];
    if (actionType === 'add') {
      newTags = [...new Set([...currentTags, ...tagArray])];
    } else { // remove
      newTags = currentTags.filter((tag: string) => !tagArray.includes(tag));
    }

    // Skip update if tags haven't changed
    if (JSON.stringify(currentTags.sort()) === JSON.stringify(newTags.sort())) {
      return { success: true, productId, errors: [], skipped: true };
    }

    const updateResponse = await admin.graphql(
      `#graphql
        mutation($input: ProductInput!) {
          productUpdate(input: $input) {
            product { id tags }
            userErrors { field message }
          }
        }
      `,
      { variables: { input: { id: productId, tags: newTags } } }
    );

    const result = await updateResponse.json();
    return {
      success: !result.data.productUpdate.userErrors.length,
      productId,
      errors: result.data.productUpdate.userErrors
    };
  });

  return results;
}

export async function getProductsForBulkEdit(admin: any, searchQuery?: string, maxProducts = 500) {
  const allProducts: any[] = [];
  let hasNextPage = true;
  let cursor: string | null = null;
  const pageSize = 250;

  while (hasNextPage && allProducts.length < maxProducts) {
    const query = searchQuery
      ? `#graphql
          query($query: String!, $first: Int!, $after: String) {
            products(first: $first, after: $after, query: $query) {
              edges {
                node {
                  id
                  title
                  tags
                  status
                }
              }
              pageInfo {
                hasNextPage
                endCursor
              }
            }
          }
        `
      : `#graphql
          query($first: Int!, $after: String) {
            products(first: $first, after: $after) {
              edges {
                node {
                  id
                  title
                  tags
                  status
                }
              }
              pageInfo {
                hasNextPage
                endCursor
              }
            }
          }
        `;

    const variables = searchQuery
      ? { query: searchQuery, first: pageSize, after: cursor }
      : { first: pageSize, after: cursor };

    const response = await admin.graphql(query, { variables });
    const data = await response.json();

    allProducts.push(...data.data.products.edges);
    hasNextPage = data.data.products.pageInfo.hasNextPage;
    cursor = data.data.products.pageInfo.endCursor;

    if (!hasNextPage || data.data.products.edges.length === 0) break;
  }

  return allProducts;
}

export async function bulkUpdateMetafields(
  admin: any,
  productIds: string[],
  namespace: string,
  key: string,
  value: string,
  type: string
) {
  // Use batched metafieldsSet mutation - can set up to 25 metafields per call
  const METAFIELD_BATCH_SIZE = 25;
  const results: Array<{ success: boolean; productId: string; errors: any[] }> = [];

  for (let i = 0; i < productIds.length; i += METAFIELD_BATCH_SIZE) {
    const batch = productIds.slice(i, i + METAFIELD_BATCH_SIZE);

    // Create metafield inputs for all products in batch
    const metafieldInputs = batch.map(productId => ({
      ownerId: productId,
      namespace: namespace,
      key: key,
      value: value,
      type: type
    }));

    const response = await admin.graphql(
      `#graphql
        mutation($metafields: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $metafields) {
            metafields {
              id
              namespace
              key
              value
              ownerType
            }
            userErrors {
              field
              message
            }
          }
        }
      `,
      { variables: { metafields: metafieldInputs } }
    );

    const result = await response.json();
    const userErrors = result.data.metafieldsSet.userErrors || [];
    const successMetafields = result.data.metafieldsSet.metafields || [];

    // Map results back to product IDs
    batch.forEach((productId, index) => {
      // Check if there's a corresponding metafield created
      const hasMetafield = successMetafields.some((mf: any) =>
        mf && mf.namespace === namespace && mf.key === key
      );

      // Check for errors related to this product
      const productErrors = userErrors.filter((err: any) =>
        err.field && err.field.includes(`metafields.${index}`)
      );

      results.push({
        success: productErrors.length === 0 && (hasMetafield || userErrors.length === 0),
        productId,
        errors: productErrors
      });
    });
  }

  return results;
}

// Preview function - shows what changes would be made without applying them
export async function previewTagChanges(
  admin: any,
  productIds: string[],
  tags: string,
  actionType: 'add' | 'remove' | 'replace'
) {
  const tagArray = tags.split(',').map(t => t.trim()).filter(t => t.length > 0);

  if (actionType === 'replace') {
    return productIds.map(id => ({
      productId: id,
      currentTags: [],
      newTags: tagArray,
      changes: { added: tagArray, removed: [] }
    }));
  }

  // Fetch current tags
  const productsMap = new Map<string, string[]>();
  const chunkSize = 100;

  for (let i = 0; i < productIds.length; i += chunkSize) {
    const chunk = productIds.slice(i, i + chunkSize);
    const productIdsParam = chunk.map(id => `id:${id.split('/').pop()}`).join(' OR ');

    const response = await admin.graphql(
      `#graphql
        query($query: String!) {
          products(first: 250, query: $query) {
            edges {
              node { id tags title }
            }
          }
        }
      `,
      { variables: { query: productIdsParam } }
    );

    const data = await response.json();
    data.data.products.edges.forEach((edge: any) => {
      productsMap.set(edge.node.id, edge.node.tags);
    });
  }

  return productIds.map(productId => {
    const currentTags = productsMap.get(productId) || [];
    let newTags: string[];
    let added: string[] = [];
    let removed: string[] = [];

    if (actionType === 'add') {
      added = tagArray.filter(t => !currentTags.includes(t));
      newTags = [...new Set([...currentTags, ...tagArray])];
    } else { // remove
      removed = tagArray.filter(t => currentTags.includes(t));
      newTags = currentTags.filter(t => !tagArray.includes(t));
    }

    return {
      productId,
      currentTags,
      newTags,
      changes: { added, removed }
    };
  });
}
