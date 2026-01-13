import type { LoaderFunctionArgs } from "react-router";
import { useState, useMemo } from "react";
import { useLoaderData, useNavigation, Link } from "react-router";
import { authenticate } from "../shopify.server";
import { getAllAnalytics } from "../utils/analytics.server";

type TagStat = {
  tag: string;
  count: number;
};

// Visual progress bar component
function ProgressBar({
  value,
  max,
  color = '#3b82f6',
  showLabel = false,
  height = '12px'
}: {
  value: number;
  max: number;
  color?: string;
  showLabel?: boolean;
  height?: string;
}) {
  const percentage = max > 0 ? (value / max) * 100 : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}>
      <div style={{
        flex: 1,
        backgroundColor: '#e5e7eb',
        borderRadius: '9999px',
        overflow: 'hidden',
        height
      }}>
        <div style={{
          width: `${percentage}%`,
          backgroundColor: color,
          height: '100%',
          borderRadius: '9999px',
          transition: 'width 0.3s ease-in-out'
        }} />
      </div>
      {showLabel && <span style={{ minWidth: '45px', textAlign: 'right' }}>{percentage.toFixed(0)}%</span>}
    </div>
  );
}

// Health score visual bar
function HealthBar({ score }: { score: number }) {
  const getColor = (s: number) => {
    if (s >= 75) return '#22c55e';
    if (s >= 50) return '#f59e0b';
    return '#ef4444';
  };

  return (
    <div style={{
      width: '100%',
      backgroundColor: '#e5e7eb',
      borderRadius: '9999px',
      overflow: 'hidden',
      height: '20px',
      position: 'relative'
    }}>
      <div style={{
        width: `${score}%`,
        backgroundColor: getColor(score),
        height: '100%',
        borderRadius: '9999px',
        transition: 'width 0.3s ease-in-out'
      }} />
      <span style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        transform: 'translate(-50%, -50%)',
        fontWeight: 'bold',
        fontSize: '12px',
        color: score > 50 ? 'white' : '#374151'
      }}>
        {score}/100
      </span>
    </div>
  );
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  // Single optimized call gets all analytics data
  const { tagData, healthData } = await getAllAnalytics(admin);

  return {
    tagData,
    healthData,
  };
};

export default function Analytics() {
  const { tagData, healthData } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const [activeTab, setActiveTab] = useState<'tags' | 'health'>('tags');
  const [showAllTags, setShowAllTags] = useState(false);

  const isLoading = navigation.state === "loading";

  // Memoize computed values
  const tagCoverage = useMemo(() => {
    return tagData.totalProducts > 0
      ? Math.round(((tagData.totalProducts - tagData.untaggedCount) / tagData.totalProducts) * 100)
      : 0;
  }, [tagData]);

  const healthyProductsPercentage = useMemo(() => {
    return healthData.totalProducts > 0
      ? Math.round(((healthData.distribution.excellent + healthData.distribution.good) / healthData.totalProducts) * 100)
      : 0;
  }, [healthData]);

  // Get max tag count for relative bar sizing
  const maxTagCount = useMemo(() => {
    return tagData.tagStats.length > 0 ? tagData.tagStats[0].count : 1;
  }, [tagData.tagStats]);

  const displayedTags = showAllTags ? tagData.tagStats : tagData.tagStats.slice(0, 15);

  return (
    <s-page heading="Product Analytics">

      <s-stack direction="block" gap="large-200">
        {isLoading && (
          <s-box padding="base" background="subdued" >
            <s-text>Loading analytics...</s-text>
          </s-box>
        )}
        {/* Quick Navigation */}
        <s-box padding="base" background="subdued" borderRadius="base">
          <s-stack direction="inline" gap="base" alignItems="center">
            <s-text type="strong">Quick Actions:</s-text>
            <Link to="/app">
              <s-button variant="secondary" size="slim">Dashboard</s-button>
            </Link>
            <Link to="/app/bulk-editor">
              <s-button variant="secondary" size="slim">Bulk Editor</s-button>
            </Link>
          </s-stack>
        </s-box>

        {/* Tab buttons */}
        <s-stack direction="inline" gap="small">
          <s-button
            onClick={() => setActiveTab('tags')}
            variant={activeTab === 'tags' ? 'primary' : 'secondary'}
          >
            Tag Analytics
          </s-button>
          <s-button
            onClick={() => setActiveTab('health')}
            variant={activeTab === 'health' ? 'primary' : 'secondary'}
          >
            Health Trends
          </s-button>
        </s-stack>

        {/* Tag Analytics Tab */}
        {activeTab === 'tags' && (
          <s-stack direction="block" gap="large-200">
            <s-section heading="Tag Overview">
              <s-stack direction="inline" gap="large">
                <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                  <s-stack direction="block" gap="small">
                    <s-text type="strong">Total Products</s-text>
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{tagData.totalProducts}</s-text>
                  </s-stack>
                </s-box>
                <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                  <s-stack direction="block" gap="small">
                    <s-text type="strong">Unique Tags</s-text>
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{tagData.tagStats.length}</s-text>
                    <s-text color="subdued">Avg {tagData.avgTagsPerProduct} tags/product</s-text>
                  </s-stack>
                </s-box>
                <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                  <s-stack direction="block" gap="small">
                    <s-text type="strong">Tag Coverage</s-text>
                    <s-stack direction="inline" alignItems="center" gap="small">
                      <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{tagCoverage}%</s-text>
                      <s-badge tone={tagCoverage >= 90 ? 'success' : tagCoverage >= 70 ? 'warning' : 'critical'}>
                        {tagCoverage >= 90 ? 'Great' : tagCoverage >= 70 ? 'OK' : 'Low'}
                      </s-badge>
                    </s-stack>
                    <ProgressBar value={tagCoverage} max={100} color={tagCoverage >= 90 ? '#22c55e' : tagCoverage >= 70 ? '#f59e0b' : '#ef4444'} />
                  </s-stack>
                </s-box>
                <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill"
                  background={tagData.untaggedCount > 0 ? "subdued" : "subdued"}>
                  <s-stack direction="block" gap="small">
                    <s-text type="strong">Untagged Products</s-text>
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{tagData.untaggedCount}</s-text>
                    {tagData.untaggedCount > 0 ? (
                      <Link to="/app/bulk-editor">
                        <s-button variant="tertiary" size="slim">Add tags in Bulk Editor</s-button>
                      </Link>
                    ) : (
                      <s-badge tone="success">All products tagged!</s-badge>
                    )}
                  </s-stack>
                </s-box>
              </s-stack>
            </s-section>

            <s-section heading="Tag Distribution">
              <s-stack direction="block" gap="base">
                {displayedTags.map((stat: TagStat, index: number) => {
                  const percentage = ((stat.count / tagData.totalProducts) * 100).toFixed(1);
                  const barColor = index < 3 ? '#3b82f6' : index < 10 ? '#6b7280' : '#9ca3af';
                  return (
                    <s-box
                      key={stat.tag}
                      padding="base"
                      borderWidth="base"
                      borderRadius="base"
                    >
                      <s-stack direction="block" gap="small">
                        <s-stack direction="inline" alignItems="center" gap="base">
                          <s-text style={{ minWidth: '36px', fontWeight: index < 3 ? '600' : 'normal', color: index < 3 ? '#1f2937' : '#6b7280' }}>
                            #{index + 1}
                          </s-text>
                          <s-text style={{ flex: 1, fontWeight: index < 3 ? '600' : 'normal' }}>
                            {stat.tag}
                          </s-text>
                          <s-badge tone={index < 3 ? 'info' : undefined}>{stat.count}</s-badge>
                          <s-text style={{ minWidth: '60px', textAlign: 'right' }} color="subdued">{percentage}%</s-text>
                        </s-stack>
                        <ProgressBar value={stat.count} max={maxTagCount} color={barColor} height="8px" />
                      </s-stack>
                    </s-box>
                  );
                })}

                {tagData.tagStats.length > 15 && (
                  <s-box padding="small">
                    <s-button
                      variant="tertiary"
                      onClick={() => setShowAllTags(!showAllTags)}
                    >
                      {showAllTags ? `Show Less` : `Show All ${tagData.tagStats.length} Tags`}
                    </s-button>
                  </s-box>
                )}
              </s-stack>
            </s-section>
          </s-stack>
        )}

        {/* Health Trends Tab */}
        {activeTab === 'health' && (
          <s-stack direction="block" gap="large-200">
            <s-section heading="Health Score Overview">
              <s-stack direction="inline" gap="large">
                <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                  <s-stack direction="block" gap="small">
                    <s-text type="strong">Total Products</s-text>
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{healthData.totalProducts}</s-text>
                  </s-stack>
                </s-box>
                <s-box padding="large" borderWidth="base" borderRadius="base" style={{ flex: 2 }}>
                  <s-stack direction="block" gap="base">
                    <s-text type="strong">Average Health Score</s-text>
                    <HealthBar score={healthData.averageScore} />
                    <s-badge tone={
                      healthData.averageScore >= 75 ? 'success' :
                        healthData.averageScore >= 50 ? 'warning' : 'critical'
                    }>
                      {healthData.averageScore >= 75 ? 'Good' :
                        healthData.averageScore >= 50 ? 'Fair' : 'Needs Work'}
                    </s-badge>
                  </s-stack>
                </s-box>
                <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                  <s-stack direction="block" gap="small">
                    <s-text type="strong">Healthy Products</s-text>
                    <s-text style={{ fontSize: '28px', fontWeight: '600' }}>{healthyProductsPercentage}%</s-text>
                    <s-text color="subdued">(Score 75+)</s-text>
                  </s-stack>
                </s-box>
              </s-stack>
            </s-section>

            <s-section heading="Health Score Distribution">
              <s-stack direction="block" gap="large">
                {/* Visual bar chart representation */}
                <s-box padding="large" borderWidth="base" borderRadius="base">
                  <s-stack direction="block" gap="large">
                    <s-stack direction="inline" alignItems="end" gap="base" style={{ height: '140px' }}>
                      {[
                        { label: 'Excellent', count: healthData.distribution.excellent, color: '#22c55e' },
                        { label: 'Good', count: healthData.distribution.good, color: '#84cc16' },
                        { label: 'Fair', count: healthData.distribution.fair, color: '#f59e0b' },
                        { label: 'Poor', count: healthData.distribution.poor, color: '#ef4444' }
                      ].map((item) => {
                        const maxCount = Math.max(
                          healthData.distribution.excellent,
                          healthData.distribution.good,
                          healthData.distribution.fair,
                          healthData.distribution.poor,
                          1
                        );
                        const barHeight = maxCount > 0 ? (item.count / maxCount) * 100 : 0;
                        return (
                          <div key={item.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: '8px' }}>
                            <s-text style={{ fontWeight: '600', fontSize: '16px' }}>{item.count}</s-text>
                            <div style={{
                              width: '70%',
                              height: `${Math.max(barHeight, 5)}%`,
                              backgroundColor: item.color,
                              borderRadius: '6px 6px 0 0',
                              minHeight: '8px',
                              transition: 'height 0.3s ease-in-out'
                            }} />
                          </div>
                        );
                      })}
                    </s-stack>
                    <s-stack direction="inline" gap="base">
                      <div style={{ flex: 1, textAlign: 'center' }}><s-text style={{ fontWeight: '500' }}>Excellent</s-text></div>
                      <div style={{ flex: 1, textAlign: 'center' }}><s-text style={{ fontWeight: '500' }}>Good</s-text></div>
                      <div style={{ flex: 1, textAlign: 'center' }}><s-text style={{ fontWeight: '500' }}>Fair</s-text></div>
                      <div style={{ flex: 1, textAlign: 'center' }}><s-text style={{ fontWeight: '500' }}>Poor</s-text></div>
                    </s-stack>
                  </s-stack>
                </s-box>

                {/* Detailed breakdown */}
                <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
                  <s-stack direction="inline" alignItems="center" gap="large">
                    <s-text style={{ flex: 1, minWidth: '200px' }}><strong>Excellent (100)</strong> - All fields complete</s-text>
                    <div style={{ flex: 2 }}>
                      <ProgressBar
                        value={healthData.distribution.excellent}
                        max={healthData.totalProducts}
                        color="#22c55e"
                        showLabel
                      />
                    </div>
                    <s-badge tone="success">{healthData.distribution.excellent}</s-badge>
                  </s-stack>
                </s-box>

                <s-box padding="base" borderWidth="base" borderRadius="base">
                  <s-stack direction="inline" alignItems="center" gap="large">
                    <s-text style={{ flex: 1, minWidth: '200px' }}><strong>Good (75-99)</strong> - Most fields complete</s-text>
                    <div style={{ flex: 2 }}>
                      <ProgressBar
                        value={healthData.distribution.good}
                        max={healthData.totalProducts}
                        color="#84cc16"
                        showLabel
                      />
                    </div>
                    <s-badge>{healthData.distribution.good}</s-badge>
                  </s-stack>
                </s-box>

                <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
                  <s-stack direction="inline" alignItems="center" gap="large">
                    <s-text style={{ flex: 1, minWidth: '200px' }}><strong>Fair (50-74)</strong> - Some fields missing</s-text>
                    <div style={{ flex: 2 }}>
                      <ProgressBar
                        value={healthData.distribution.fair}
                        max={healthData.totalProducts}
                        color="#f59e0b"
                        showLabel
                      />
                    </div>
                    <s-badge tone="warning">{healthData.distribution.fair}</s-badge>
                  </s-stack>
                </s-box>

                <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
                  <s-stack direction="inline" alignItems="center" gap="large">
                    <s-text style={{ flex: 1, minWidth: '200px' }}><strong>Poor (&lt;50)</strong> - Needs immediate attention</s-text>
                    <div style={{ flex: 2 }}>
                      <ProgressBar
                        value={healthData.distribution.poor}
                        max={healthData.totalProducts}
                        color="#ef4444"
                        showLabel
                      />
                    </div>
                    <s-badge tone="critical">{healthData.distribution.poor}</s-badge>
                  </s-stack>
                </s-box>

                {/* Actionable insight */}
                {healthData.distribution.poor > 0 && (
                  <s-box padding="large" borderWidth="base" borderRadius="base" background="subdued">
                    <s-stack direction="block" gap="base">
                      <s-text type="strong">Recommended Action</s-text>
                      <s-text>
                        You have {healthData.distribution.poor} products with poor health scores.
                        Focus on adding missing descriptions, images, tags, and SEO metadata.
                      </s-text>
                      <s-stack direction="inline" gap="base">
                        <Link to="/app?filter=needsWork">
                          <s-button variant="primary">View Products Needing Work</s-button>
                        </Link>
                        <Link to="/app/bulk-editor">
                          <s-button variant="secondary">Bulk Editor</s-button>
                        </Link>
                      </s-stack>
                    </s-stack>
                  </s-box>
                )}
              </s-stack>
            </s-section>

            {/* Missing fields breakdown */}
            {healthData.missingFields && (
              <s-section heading="Missing Fields Breakdown">
                <s-stack direction="inline" gap="large">
                  <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                    <s-stack direction="block" gap="small">
                      <s-text type="strong">Missing Description</s-text>
                      <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{healthData.missingFields.description}</s-text>
                      <ProgressBar
                        value={healthData.missingFields.description}
                        max={healthData.totalProducts}
                        color="#f59e0b"
                      />
                    </s-stack>
                  </s-box>
                  <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                    <s-stack direction="block" gap="small">
                      <s-text type="strong">Missing Image</s-text>
                      <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{healthData.missingFields.image}</s-text>
                      <ProgressBar
                        value={healthData.missingFields.image}
                        max={healthData.totalProducts}
                        color="#f59e0b"
                      />
                    </s-stack>
                  </s-box>
                  <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                    <s-stack direction="block" gap="small">
                      <s-text type="strong">Missing Tags</s-text>
                      <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{healthData.missingFields.tags}</s-text>
                      <ProgressBar
                        value={healthData.missingFields.tags}
                        max={healthData.totalProducts}
                        color="#f59e0b"
                      />
                    </s-stack>
                  </s-box>
                  <s-box padding="large" borderWidth="base" borderRadius="base" inlineSize="fill">
                    <s-stack direction="block" gap="small">
                      <s-text type="strong">Missing SEO</s-text>
                      <s-text style={{ fontSize: '24px', fontWeight: '600' }}>{healthData.missingFields.seo}</s-text>
                      <ProgressBar
                        value={healthData.missingFields.seo}
                        max={healthData.totalProducts}
                        color="#f59e0b"
                      />
                    </s-stack>
                  </s-box>
                </s-stack>
              </s-section>
            )}
          </s-stack>
        )}
      </s-stack>
    </s-page>
  );
}
