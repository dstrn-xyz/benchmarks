/*
 * copyright 2019-2026 dstrn
 * licensed under the apache license, version 2.0
 * https://www.apache.org/licenses/LICENSE-2.0
 */

export const ssrData = {
  pageTitle: 'benchmark catalog',
  subtitle: 'server rendered template benchmark',
  items: Array.from({ length: 100 }, (_, i) => ({
    id: i + 1,
    name: `product item ${i + 1}`,
    price: (10 + (i % 90) + 0.99).toFixed(2),
    inStock: i % 3 !== 0,
    featured: i % 7 === 0,
    category: ['hardware', 'peripherals', 'storage', 'audio'][i % 4],
    tags: [`tag-${(i % 5) + 1}`, `spec-${(i % 3) + 1}`]
  }))
};