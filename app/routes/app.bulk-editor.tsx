import { useEffect, useState, useMemo } from "react";
import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useNavigation, Link } from "react-router";
import { authenticate } from "../shopify.server";
import { bulkUpdateMetafields, bulkUpdateTags, getProductsForBulkEdit } from "../utils/bulk-operations.server";

// Progress indicator component for bulk operations
function OperationProgress({ current, total, isActive }: { current: number; total: number; isActive: boolean }) {
  const percentage = total > 0 ? Math.round((current / total) * 100) : 0;

  if (!isActive) return null;

  return (
    <div style={{
      width: '100%',
      padding: '12px',
      backgroundColor: '#f3f4f6',
      borderRadius: '8px',
      marginBottom: '12px'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
        <span>Processing {current} of {total} products...</span>
        <span>{percentage}%</span>
      </div>
      <div style={{
        width: '100%',
        height: '8px',
        backgroundColor: '#e5e7eb',
        borderRadius: '9999px',
        overflow: 'hidden'
      }}>
        <div style={{
          width: `${percentage}%`,
          height: '100%',
          backgroundColor: '#3b82f6',
          borderRadius: '9999px',
          transition: 'width 0.3s ease-in-out'
        }} />
      </div>
    </div>
  );
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  const url = new URL(request.url);
  const searchQuery = url.searchParams.get('search') || '';

  const products = await getProductsForBulkEdit(admin, searchQuery || undefined);

  return {
    products,
    searchQuery
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  const formData = await request.formData();
  const operationType = formData.get('operationType') as string;

  if (operationType === 'tags') {
    const productIds = JSON.parse(formData.get('productIds') as string);
    const tags = formData.get('tags') as string;
    const actionType = formData.get('actionType') as 'add' | 'remove' | 'replace';

    const results = await bulkUpdateTags(admin, productIds, tags, actionType);
    return { success: true, results, operationType: 'tags' };
  }

  if (operationType === 'metafields') {
    const productIds = JSON.parse(formData.get('productIds') as string);
    const namespace = formData.get('namespace') as string;
    const key = formData.get('key') as string;
    const value = formData.get('value') as string;
    const type = formData.get('type') as string;

    const results = await bulkUpdateMetafields(admin, productIds, namespace, key, value, type);
    return { success: true, results, operationType: 'metafields' };
  }

  return { success: false };
};

// Component for product selection UI (DRY principle)
function ProductSelectionSection({
  products,
  selectedProducts,
  onSelectionChange,
  searchTerm,
  onSearchChange,
  isSearching,
  maxDisplay = 50
}: {
  products: any[];
  selectedProducts: string[];
  onSelectionChange: (ids: string[]) => void;
  searchTerm: string;
  onSearchChange: (term: string) => void;
  isSearching: boolean;
  maxDisplay?: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const displayedProducts = showAll ? products : products.slice(0, maxDisplay);
  const hasMore = products.length > maxDisplay;

  // Quick filter by tag
  const uniqueTags = useMemo(() => {
    const tags = new Set<string>();
    products.forEach((edge: any) => {
      edge.node.tags?.forEach((tag: string) => tags.add(tag));
    });
    return Array.from(tags).sort().slice(0, 10);
  }, [products]);

  return (
    <s-section heading="Select Products">
      <s-stack direction="block" gap="large">
        <s-stack direction="block" gap="base">
          <s-text type="strong">Search Products</s-text>
          <s-stack direction="inline" gap="base" alignItems="center">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search by title, tag, or status..."
              style={{
                padding: '10px 12px',
                borderRadius: '6px',
                border: '1px solid #d1d5db',
                flex: 1,
                fontSize: '14px'
              }}
            />
            {isSearching && <s-text color="subdued">Searching...</s-text>}
          </s-stack>

          {/* Quick tag filters */}
          {uniqueTags.length > 0 && !searchTerm && (
            <s-stack direction="inline" gap="small" alignItems="center">
              <s-text color="subdued">Quick filters:</s-text>
              {uniqueTags.slice(0, 5).map(tag => (
                <s-button
                  key={tag}
                  variant="tertiary"
                  size="slim"
                  onClick={() => onSearchChange(`tag:${tag}`)}
                >
                  {tag}
                </s-button>
              ))}
            </s-stack>
          )}

          <s-stack direction="inline" gap="base" alignItems="center">
            <s-badge>{products.length} products found</s-badge>
            {searchTerm && (
              <s-button variant="tertiary" size="slim" onClick={() => onSearchChange('')}>
                Clear search
              </s-button>
            )}
          </s-stack>
        </s-stack>

        {/* Selection controls */}
        <s-box padding="base" background="subdued" borderRadius="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <input
              type="checkbox"
              style={{ width: '18px', height: '18px' }}
              checked={selectedProducts.length === products.length && products.length > 0}
              onChange={(e) => {
                if (e.target.checked) {
                  onSelectionChange(products.map((edge: any) => edge.node.id));
                } else {
                  onSelectionChange([]);
                }
              }}
            />
            <s-text style={{ fontWeight: '500' }}>Select All ({products.length})</s-text>
            <s-text color="subdued">|</s-text>
            <s-badge tone={selectedProducts.length > 0 ? 'success' : undefined}>
              {selectedProducts.length} selected
            </s-badge>
            {selectedProducts.length > 0 && (
              <s-button
                variant="tertiary"
                onClick={() => onSelectionChange([])}
                size="slim"
              >
                Clear selection
              </s-button>
            )}
          </s-stack>
        </s-box>

        {/* Empty state */}
        {products.length === 0 && (
          <s-box padding="large" borderWidth="base" borderRadius="base" background="subdued">
            <s-stack direction="block" gap="base" alignItems="center">
              <s-text type="strong">No products found</s-text>
              <s-text color="subdued">Try adjusting your search terms</s-text>
              {searchTerm && (
                <s-button variant="secondary" onClick={() => onSearchChange('')}>
                  Clear Search
                </s-button>
              )}
            </s-stack>
          </s-box>
        )}

        {/* Product list */}
        <s-stack direction="block" gap="base">
          {displayedProducts.map((edge: any) => (
            <s-box
              key={edge.node.id}
              padding="base"
              borderWidth="base"
              borderRadius="base"
              background={selectedProducts.includes(edge.node.id) ? "subdued" : undefined}
            >
              <s-stack direction="inline" alignItems="center" gap="base">
                <input
                  type="checkbox"
                  style={{ width: '18px', height: '18px' }}
                  checked={selectedProducts.includes(edge.node.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      onSelectionChange([...selectedProducts, edge.node.id]);
                    } else {
                      onSelectionChange(selectedProducts.filter(id => id !== edge.node.id));
                    }
                  }}
                />
                <s-stack direction="block" gap="small" style={{ flex: 1 }}>
                  <s-text style={{ fontWeight: '500' }}>{edge.node.title}</s-text>
                  <s-stack direction="inline" gap="small">
                    <s-badge tone={edge.node.status === 'ACTIVE' ? 'success' : undefined}>
                      {edge.node.status}
                    </s-badge>
                    {edge.node.tags && edge.node.tags.length > 0 && (
                      <s-text color="subdued" style={{ fontSize: '13px' }}>
                        {edge.node.tags.slice(0, 3).join(', ')}
                        {edge.node.tags.length > 3 && ` +${edge.node.tags.length - 3} more`}
                      </s-text>
                    )}
                  </s-stack>
                </s-stack>
              </s-stack>
            </s-box>
          ))}
        </s-stack>

        {/* Show more button */}
        {hasMore && (
          <s-box padding="small">
            <s-button variant="tertiary" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show Less' : `Show All ${products.length} Products`}
            </s-button>
          </s-box>
        )}
      </s-stack>
    </s-section>
  );
}

export default function BulkEditor() {
  const loaderData = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const searchFetcher = useFetcher<typeof loader>();
  const navigation = useNavigation();

  // Use search results if available, otherwise use loader data
  const products = searchFetcher.data?.products || loaderData.products;
  const searchQuery = searchFetcher.data?.searchQuery || loaderData.searchQuery;

  // UI  and Tag states
  const [activeTab, setActiveTab] = useState<'tags' | 'metafields'>('tags');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [tagAction, setTagAction] = useState<'add' | 'remove' | 'replace'>('add');
  const [tagInput, setTagInput] = useState('');
  const [searchTerm, setSearchTerm] = useState(searchQuery || '');

  // Metafield states
  const [metafieldNamespace, setMetafieldNamespace] = useState('custom');
  const [metafieldKey, setMetafieldKey] = useState('');
  const [metafieldValue, setMetafieldValue] = useState('');
  const [metafieldType, setMetafieldType] = useState('single_line_text_field');

  const isLoading = navigation.state === "loading";
  const isSearching = searchFetcher.state === "loading";
  const isSubmitting = fetcher.state === "submitting";

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm !== searchQuery) {
        searchFetcher.load(`/app/bulk-editor?search=${encodeURIComponent(searchTerm)}`);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [searchTerm, searchQuery]);

  // Clear selection when switching tabs to prevent confusion
  useEffect(() => {
    setSelectedProducts([]);
  }, [activeTab]);

  // Calculate operation results
  const operationResults = useMemo(() => {
    if (!fetcher.data?.results) return null;

    const results = fetcher.data.results;
    const successCount = results.filter((r: any) => r.success).length;
    const failCount = results.length - successCount;

    return { successCount, failCount, results };
  }, [fetcher.data]);

  const handleTagUpdate = () => {
    fetcher.submit(
      {
        operationType: 'tags',
        productIds: JSON.stringify(selectedProducts),
        tags: tagInput,
        actionType: tagAction
      },
      { method: 'POST' }
    );
  };

  const handleMetafieldUpdate = () => {
    fetcher.submit(
      {
        operationType: 'metafields',
        productIds: JSON.stringify(selectedProducts),
        namespace: metafieldNamespace,
        key: metafieldKey,
        value: metafieldValue,
        type: metafieldType
      },
      { method: 'POST' }
    );
  };


  // Validation helpers
  const tagValidation = useMemo(() => {
    const trimmedTags = tagInput.trim();
    if (!trimmedTags) return { valid: false, message: 'Enter at least one tag' };
    const tags = trimmedTags.split(',').map(t => t.trim()).filter(t => t);
    if (tags.length === 0) return { valid: false, message: 'Enter at least one tag' };
    if (tags.some(t => t.length > 255)) return { valid: false, message: 'Tags must be under 255 characters' };
    return { valid: true, message: `${tags.length} tag(s) will be ${tagAction === 'add' ? 'added' : tagAction === 'remove' ? 'removed' : 'set'}` };
  }, [tagInput, tagAction]);

  const metafieldValidation = useMemo(() => {
    if (!metafieldNamespace.trim()) return { valid: false, message: 'Namespace is required' };
    if (!metafieldKey.trim()) return { valid: false, message: 'Key is required' };
    if (!metafieldValue.trim()) return { valid: false, message: 'Value is required' };
    if (!/^[a-z0-9_]+$/.test(metafieldNamespace)) return { valid: false, message: 'Namespace must be lowercase letters, numbers, or underscores' };
    if (!/^[a-z0-9_]+$/.test(metafieldKey)) return { valid: false, message: 'Key must be lowercase letters, numbers, or underscores' };
    return { valid: true, message: `Metafield ${metafieldNamespace}.${metafieldKey} will be set` };
  }, [metafieldNamespace, metafieldKey, metafieldValue]);

  return (
    <s-page heading="Bulk Editor">

      <s-stack direction="block" gap="large-200">
        {isLoading && (
          <s-box padding="base" background="subdued">
            <s-text>Loading products...</s-text>
          </s-box>
        )}
        {/* Quick Navigation */}
        <s-box padding="base" background="subdued" borderRadius="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <s-text type="strong">Quick Actions:</s-text>
            <Link to="/app">
              <s-button variant="secondary" size="slim">Dashboard</s-button>
            </Link>
            <Link to="/app/analytics">
              <s-button variant="secondary" size="slim">Analytics</s-button>
            </Link>
          </s-stack>
        </s-box>

        {/* Operation in progress indicator */}
        <OperationProgress
          current={isSubmitting ? selectedProducts.length : 0}
          total={selectedProducts.length}
          isActive={isSubmitting}
        />

        {/* Tab buttons */}
        <s-stack direction="inline" gap="small">
          <s-button
            onClick={() => setActiveTab('tags')}
            variant={activeTab === 'tags' ? 'primary' : 'secondary'}
          >
            Tag Manager
          </s-button>
          <s-button
            onClick={() => setActiveTab('metafields')}
            variant={activeTab === 'metafields' ? 'primary' : 'secondary'}
          >
            Metafield Manager
          </s-button>
        </s-stack>

        {activeTab === 'tags' && (
          <s-stack direction="block" gap="large">
            <ProductSelectionSection
              products={products}
              selectedProducts={selectedProducts}
              onSelectionChange={setSelectedProducts}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              isSearching={isSearching}
            />

            {selectedProducts.length > 0 && (
              <s-section heading="Tag Actions">
                <s-stack direction="block" gap="large">
                  {/* Warning for replace action */}
                  {tagAction === 'replace' && (
                    <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
                      <s-text type="strong">Warning:</s-text>
                      <s-text> Replace will remove ALL existing tags and set only the new ones.</s-text>
                    </s-box>
                  )}

                  <s-stack direction="inline" gap="large" alignItems="start">
                    <s-stack direction="block" gap="small">
                      <s-text type="strong">Action</s-text>
                      <select
                        value={tagAction}
                        onChange={(e) => setTagAction(e.target.value as 'add' | 'remove' | 'replace')}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '6px',
                          border: '1px solid #d1d5db',
                          minWidth: '180px',
                          fontSize: '14px'
                        }}
                        disabled={isSubmitting}
                      >
                        <option value="add">Add tags</option>
                        <option value="remove">Remove tags</option>
                        <option value="replace">Replace all tags</option>
                      </select>
                    </s-stack>

                    <s-stack direction="block" gap="small" style={{ flex: 1 }}>
                      <s-text type="strong">Tags</s-text>
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        placeholder="Enter tags (comma separated)"
                        style={{
                          padding: '10px 12px',
                          borderRadius: '6px',
                          border: tagValidation.valid || !tagInput ? '1px solid #d1d5db' : '1px solid #ef4444',
                          width: '100%',
                          fontSize: '14px'
                        }}
                        disabled={isSubmitting}
                      />
                      <s-text color={tagValidation.valid ? 'subdued' : undefined} style={{ fontSize: '13px', color: tagValidation.valid ? undefined : '#ef4444' }}>
                        {tagInput ? tagValidation.message : 'Example: summer, sale, featured'}
                      </s-text>
                    </s-stack>
                  </s-stack>

                  {/* Preview of changes */}
                  {tagValidation.valid && (
                    <s-box padding="base" background="subdued" borderRadius="base">
                      <s-stack direction="inline" gap="base" alignItems="center">
                        <s-text style={{ fontWeight: '500' }}>Preview:</s-text>
                        <s-text>
                          {tagAction === 'add' && `Adding tags to ${selectedProducts.length} products`}
                          {tagAction === 'remove' && `Removing tags from ${selectedProducts.length} products`}
                          {tagAction === 'replace' && `Replacing all tags on ${selectedProducts.length} products`}
                        </s-text>
                      </s-stack>
                    </s-box>
                  )}

                  <s-stack direction="inline" gap="base" alignItems="center">
                    <s-button
                      variant="primary"
                      disabled={!tagValidation.valid || isSubmitting}
                      onClick={handleTagUpdate}
                    >
                      {isSubmitting
                        ? `Updating ${selectedProducts.length} products...`
                        : `${tagAction === 'add' ? 'Add' : tagAction === 'remove' ? 'Remove' : 'Replace'} Tags`
                      }
                    </s-button>
                    {selectedProducts.length > 10 && !isSubmitting && (
                      <s-text color="subdued" style={{ fontSize: '13px' }}>
                        This may take a moment for {selectedProducts.length} products
                      </s-text>
                    )}
                  </s-stack>

                  {operationResults && fetcher.data?.operationType === 'tags' && (
                    <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
                      <s-stack direction="block" gap="small">
                        <s-stack direction="inline" gap="base" alignItems="center">
                          <s-badge tone={operationResults.failCount > 0 ? "warning" : "success"}>
                            {operationResults.failCount > 0 ? 'Partial Success' : 'Success'}
                          </s-badge>
                          <s-text style={{ fontWeight: '500' }}>
                            {operationResults.successCount === operationResults.results.length
                              ? `Updated ${operationResults.successCount} products`
                              : `${operationResults.successCount} succeeded, ${operationResults.failCount} failed`
                            }
                          </s-text>
                        </s-stack>
                        {operationResults.failCount > 0 && (
                          <s-text color="subdued">Some products could not be updated. Check Shopify admin for details.</s-text>
                        )}
                      </s-stack>
                    </s-box>
                  )}

                  {/* Action description */}
                  <s-box padding="base" background="subdued" borderRadius="base">
                    <s-stack direction="block" gap="small">
                      {tagAction === 'add' && (
                        <s-text color="subdued">Tags will be added to existing tags on selected products</s-text>
                      )}
                      {tagAction === 'remove' && (
                        <s-text color="subdued">Tags will be removed from selected products if they exist</s-text>
                      )}
                      {tagAction === 'replace' && (
                        <s-text color="subdued">All existing tags will be replaced with the new tags</s-text>
                      )}
                    </s-stack>
                  </s-box>
                </s-stack>
              </s-section>
            )}
          </s-stack>
        )}

        {activeTab === 'metafields' && (
          <s-stack direction="block" gap="large">
            <ProductSelectionSection
              products={products}
              selectedProducts={selectedProducts}
              onSelectionChange={setSelectedProducts}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              isSearching={isSearching}
            />

            {selectedProducts.length > 0 && (
              <s-section heading="Metafield Configuration">
                <s-stack direction="block" gap="large">
                  <s-box padding="base" background="subdued" borderRadius="base">
                    <s-text>
                      Apply a metafield to <strong>{selectedProducts.length}</strong> selected product{selectedProducts.length !== 1 ? 's' : ''}
                    </s-text>
                  </s-box>

                  <s-stack direction="block" gap="large">
                    <s-stack direction="inline" gap="large" alignItems="start">
                      <s-stack direction="block" gap="small">
                        <s-text type="strong">Namespace</s-text>
                        <input
                          type="text"
                          value={metafieldNamespace}
                          onChange={(e) => setMetafieldNamespace(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                          placeholder="e.g., custom"
                          style={{
                            padding: '10px 12px',
                            borderRadius: '6px',
                            border: metafieldNamespace && !/^[a-z0-9_]+$/.test(metafieldNamespace) ? '1px solid #ef4444' : '1px solid #d1d5db',
                            minWidth: '200px',
                            fontSize: '14px'
                          }}
                          disabled={isSubmitting}
                        />
                        <s-text color="subdued" style={{ fontSize: '12px' }}>lowercase, numbers, underscores</s-text>
                      </s-stack>

                      <s-stack direction="block" gap="small">
                        <s-text type="strong">Key</s-text>
                        <input
                          type="text"
                          value={metafieldKey}
                          onChange={(e) => setMetafieldKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                          placeholder="e.g., care_instructions"
                          style={{
                            padding: '10px 12px',
                            borderRadius: '6px',
                            border: metafieldKey && !/^[a-z0-9_]+$/.test(metafieldKey) ? '1px solid #ef4444' : '1px solid #d1d5db',
                            minWidth: '200px',
                            fontSize: '14px'
                          }}
                          disabled={isSubmitting}
                        />
                        <s-text color="subdued" style={{ fontSize: '12px' }}>lowercase, numbers, underscores</s-text>
                      </s-stack>

                      <s-stack direction="block" gap="small">
                        <s-text type="strong">Type</s-text>
                        <select
                          value={metafieldType}
                          onChange={(e) => setMetafieldType(e.target.value)}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '6px',
                            border: '1px solid #d1d5db',
                            minWidth: '200px',
                            fontSize: '14px'
                          }}
                          disabled={isSubmitting}
                        >
                          <option value="single_line_text_field">Single line text</option>
                          <option value="multi_line_text_field">Multi-line text</option>
                          <option value="number_integer">Number (integer)</option>
                          <option value="number_decimal">Number (decimal)</option>
                          <option value="boolean">Boolean (true/false)</option>
                          <option value="date">Date</option>
                          <option value="url">URL</option>
                          <option value="json">JSON</option>
                        </select>
                      </s-stack>
                    </s-stack>

                    <s-stack direction="block" gap="small">
                      <s-text type="strong">Value</s-text>
                      <textarea
                        value={metafieldValue}
                        onChange={(e) => setMetafieldValue(e.target.value)}
                        placeholder={
                          metafieldType === 'boolean' ? 'true or false' :
                            metafieldType === 'number_integer' ? 'Enter a whole number' :
                              metafieldType === 'number_decimal' ? 'Enter a decimal number' :
                                metafieldType === 'date' ? 'YYYY-MM-DD format' :
                                  metafieldType === 'url' ? 'https://example.com' :
                                    metafieldType === 'json' ? '{"key": "value"}' :
                                      'Enter the metafield value...'
                        }
                        rows={3}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '6px',
                          border: '1px solid #d1d5db',
                          width: '100%',
                          fontFamily: 'inherit',
                          fontSize: '14px',
                          resize: 'vertical'
                        }}
                        disabled={isSubmitting}
                      />
                    </s-stack>
                  </s-stack>

                  {/* Validation message */}
                  <s-box padding="base" borderRadius="base" background="subdued">
                    <s-text style={{ color: metafieldValidation.valid ? '#16a34a' : '#6b7280' }}>
                      {metafieldValidation.message}
                    </s-text>
                  </s-box>

                  {/* Preview */}
                  {metafieldValidation.valid && (
                    <s-box padding="base" background="subdued" borderRadius="base">
                      <s-stack direction="block" gap="small">
                        <s-text style={{ fontWeight: '500' }}>Preview:</s-text>
                        <s-text>
                          Will set <code style={{ background: '#e5e7eb', padding: '2px 6px', borderRadius: '4px' }}>{metafieldNamespace}.{metafieldKey}</code> = <code style={{ background: '#e5e7eb', padding: '2px 6px', borderRadius: '4px' }}>{metafieldValue.length > 50 ? metafieldValue.substring(0, 50) + '...' : metafieldValue}</code>
                        </s-text>
                        <s-text color="subdued">Type: {metafieldType.replace(/_/g, ' ')}</s-text>
                      </s-stack>
                    </s-box>
                  )}

                  <s-stack direction="inline" gap="base" alignItems="center">
                    <s-button
                      variant="primary"
                      disabled={!metafieldValidation.valid || isSubmitting}
                      onClick={handleMetafieldUpdate}
                    >
                      {isSubmitting
                        ? `Applying to ${selectedProducts.length} products...`
                        : `Apply Metafield`
                      }
                    </s-button>
                    {selectedProducts.length > 10 && !isSubmitting && (
                      <s-text color="subdued" style={{ fontSize: '13px' }}>
                        This may take a moment for {selectedProducts.length} products
                      </s-text>
                    )}
                  </s-stack>

                  {operationResults && fetcher.data?.operationType === 'metafields' && (
                    <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
                      <s-stack direction="block" gap="small">
                        <s-stack direction="inline" gap="base" alignItems="center">
                          <s-badge tone={operationResults.failCount > 0 ? "warning" : "success"}>
                            {operationResults.failCount > 0 ? 'Partial Success' : 'Success'}
                          </s-badge>
                          <s-text style={{ fontWeight: '500' }}>
                            {operationResults.successCount === operationResults.results.length
                              ? `Applied metafield to ${operationResults.successCount} products`
                              : `${operationResults.successCount} succeeded, ${operationResults.failCount} failed`
                            }
                          </s-text>
                        </s-stack>
                        {operationResults.failCount > 0 && (
                          <s-text color="subdued">Some products could not be updated. Check Shopify admin for details.</s-text>
                        )}
                      </s-stack>
                    </s-box>
                  )}
                </s-stack>
              </s-section>
            )}
          </s-stack>
        )}
      </s-stack>
    </s-page>
  );
}
