import { cleanText, createStorefrontAdapter } from './storefront'

/** Điện Tử Tuyết Nga runs on Haravan. */
export const tuyetngaAdapter = createStorefrontAdapter({
  shop: 'tuyetnga',
  displayName: 'Điện Tử Tuyết Nga',
  baseUrl: 'https://dientutuyetnga.com',
  searchPath: (query) => `/search?type=product&q=${encodeURIComponent(query)}`,
  cardSelectors: ['.product-item', '.product-item-loop, .product-block, .pro-loop'],
  readCard(card) {
    const linkEl =
      card.find('.ProductDetails a').first().length > 0
        ? card.find('.ProductDetails a').first()
        : card.find('h3 a, .pro-name a, a[href*="/products/"]').first()

    const imgEl = card.find('.ProductImage img, img').first()

    const priceText =
      card.find('.ProductPrice .special-price .price').first().text().trim() ||
      card.find('.ProductPrice .price').first().text().trim() ||
      card.find('.pro-price').first().text().trim()

    const variantId =
      card.find('.ProductActionAdd a[data-id]').first().attr('data-id')?.trim() ||
      card.find('input[name="id"]').first().attr('value')?.trim() ||
      undefined

    return {
      href: linkEl.attr('href'),
      title: cleanText(
        linkEl.text() || linkEl.attr('title') || imgEl.attr('title') || imgEl.attr('alt')
      ),
      priceText,
      variantId,
      canAddToCart: Boolean(variantId),
      imageSrc: imgEl.attr('src') || imgEl.attr('data-src')
    }
  },
  customerGlobal: 'Haravan',
  productJsonSuffix: '.js',
  addToCartVariantField: 'id'
})
