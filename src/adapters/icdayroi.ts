import { cleanText, createStorefrontAdapter } from './storefront'

/** ICDayRoi runs on Sapo (formerly Bizweb). */
export const icdayroiAdapter = createStorefrontAdapter({
  shop: 'icdayroi',
  displayName: 'ICDayRoi',
  baseUrl: 'https://icdayroi.com',
  searchPath: (query) => `/search?query=${encodeURIComponent(query)}`,
  cardSelectors: ['.product-loop-grid', '.loop-grid, .item_product_main, .product-box'],
  readCard(card) {
    const linkEl =
      card.find('.item-title a').first().length > 0
        ? card.find('.item-title a').first()
        : card.find('h3 a, .product-name a').first()

    const priceText =
      card.find('.price-box .special-price .price').first().text().trim() ||
      card.find('.price-box .regular-price .price').first().text().trim() ||
      card.find('.price-box .price').first().text().trim() ||
      card.find('.price').first().text().trim()

    const formId = card.find('form[id^="product-actions-"]').first().attr('id') || ''
    const formProductId = formId.match(/product-actions-(\d+)/)?.[1]
    const variantId =
      card.find('input[name="variantId"]').first().attr('value')?.trim() || undefined

    const imgEl = card.find('.thumb-wrapper img, .product-thumbnail img, img').first()

    return {
      href: linkEl.attr('href'),
      title: cleanText(linkEl.text() || linkEl.attr('title')),
      priceText,
      variantId,
      productId: formProductId,
      canAddToCart:
        Boolean(variantId) || card.find('button.add_to_cart, .btn_buy').length > 0,
      imageSrc: imgEl.attr('src') || imgEl.attr('data-src')
    }
  },
  customerGlobal: 'Bizweb',
  productJsonSuffix: '.json',
  addToCartVariantField: 'variantId'
})
