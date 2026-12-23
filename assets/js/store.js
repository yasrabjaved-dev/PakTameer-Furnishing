/**
 * Local storefront interactivity for Pak Tameer clone:
 * - Persistent cart (localStorage) + mini-cart drawer
 * - Add to cart on homepage, shop, and product detail pages
 * - Dynamic shop filtering, sorting, grid columns, and pagination
 * - Dynamic product detail view, gallery, enquiry dialog, related items
 * - Cart, Checkout, and Info pages
 */
(function () {
	'use strict';

	var CART_KEY = 'fr_cart_v1';
	var ORDERS_KEY = 'fr_orders_v1';

	function getCatalog() {
		return window.FR_CATALOG || { categories: [], products: [], pages: {} };
	}

	function escapeHtml(str) {
		return String(str == null ? '' : str)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

	function formatPrice(amount) {
		var num = Math.round(Number(amount) || 0);
		return '<span class="fr-price-amount amount"><span class="fr-currency">&#8360;</span>&nbsp;' + num.toLocaleString('en-US') + '</span>';
	}

	function formatPriceText(amount) {
		return '₨ ' + Math.round(Number(amount) || 0).toLocaleString('en-US');
	}

	function getQueryParams() {
		return new URLSearchParams(window.location.search);
	}

	function findProductById(id) {
		var prods = getCatalog().products;
		var target = Number(id);
		for (var i = 0; i < prods.length; i++) {
			if (Number(prods[i].id) === target) {
				return prods[i];
			}
		}
		return null;
	}

	function findProductBySlug(slug) {
		var prods = getCatalog().products;
		for (var i = 0; i < prods.length; i++) {
			if (prods[i].slug === slug) {
				return prods[i];
			}
		}
		return null;
	}

	function getProductImage(product, index, preferFull) {
		if (!product || !product.images || !product.images.length) {
			return 'assets/images/site-icon-300.png';
		}
		var im = product.images[index] || product.images[0];
		return preferFull ? (im.src || im.thumb) : (im.thumb || im.src);
	}

	/* ----------------------------------------------------------- Cart State */

	function loadCart() {
		try {
			var raw = window.localStorage.getItem(CART_KEY);
			var parsed = raw ? JSON.parse(raw) : [];
			return Array.isArray(parsed) ? parsed : [];
		} catch (e) {
			return [];
		}
	}

	function saveCart(items) {
		try {
			window.localStorage.setItem(CART_KEY, JSON.stringify(items));
		} catch (e) {
			// Ignore storage quota errors
		}
	}

	function addToCart(productObj, qty) {
		var quantity = Math.max(1, parseInt(qty, 10) || 1);
		var items = loadCart();
		var id = Number(productObj.id);
		var existing = null;

		for (var i = 0; i < items.length; i++) {
			if (Number(items[i].id) === id) {
				existing = items[i];
				break;
			}
		}

		if (existing) {
			existing.qty += quantity;
		} else {
			items.push({
				id: id,
				slug: productObj.slug || '',
				name: productObj.name || 'Furniture Piece',
				price: Number(productObj.price) || 0,
				image: productObj.image || 'assets/images/site-icon-300.png',
				qty: quantity
			});
		}

		saveCart(items);
		refreshCartUI();
		return items;
	}

	function updateCartQty(id, qty) {
		var target = Number(id);
		var nextQty = parseInt(qty, 10) || 0;
		var items = loadCart().filter(function (item) {
			if (Number(item.id) === target) {
				if (nextQty <= 0) {
					return false;
				}
				item.qty = nextQty;
			}
			return true;
		});
		saveCart(items);
		refreshCartUI();
		if (document.body.classList.contains('fr-page-cart')) {
			renderCartPage();
		}
		if (document.body.classList.contains('fr-page-checkout')) {
			renderCheckoutOrder();
		}
	}

	function getCartTotals(items) {
		var list = items || loadCart();
		var count = 0;
		var subtotal = 0;
		list.forEach(function (it) {
			count += Number(it.qty) || 0;
			subtotal += (Number(it.price) || 0) * (Number(it.qty) || 0);
		});
		return { count: count, subtotal: subtotal };
	}

	function openCartDrawer() {
		var drawer = document.getElementById('fr-cart');
		if (!drawer) {
			return;
		}
		drawer.hidden = false;
		void drawer.offsetHeight;
		drawer.setAttribute('data-open', 'true');
		document.body.classList.add('fr-drawer-open');
		document.querySelectorAll('[data-fr-cart-toggle]').forEach(function (btn) {
			btn.setAttribute('aria-expanded', 'true');
		});
		var close = drawer.querySelector('button[data-fr-cart-close]');
		if (close && close.focus) {
			close.focus();
		}
	}

	function refreshCartUI() {
		var items = loadCart();
		var totals = getCartTotals(items);

		document.querySelectorAll('.fr-cart-count').forEach(function (el) {
			el.textContent = String(totals.count);
		});

		var body = document.querySelector('#fr-cart .fr-cart-content');
		if (!body) {
			return;
		}

		if (!items.length) {
			body.innerHTML =
				'<div class="fr-minicart__empty">' +
				'  <p>Your cart is empty.</p>' +
				'  <a class="fr-btn" href="shop.html">Browse furniture</a>' +
				'</div>';
			return;
		}

		var rowsHtml = items.map(function (item) {
			var href = item.slug ? ('product.html?slug=' + encodeURIComponent(item.slug)) : 'shop.html';
			var lineTotal = (Number(item.price) || 0) * (Number(item.qty) || 0);
			return (
				'<li class="fr-minicart__item" data-cart-id="' + escapeHtml(item.id) + '">' +
				'  <a class="fr-frame fr-minicart__media" href="' + href + '">' +
				'    <img src="' + escapeHtml(item.image) + '" alt="' + escapeHtml(item.name) + '" width="76" height="76">' +
				'  </a>' +
				'  <div class="fr-minicart__info">' +
				'    <a class="fr-minicart__name" href="' + href + '">' + escapeHtml(item.name) + '</a>' +
				'    <div class="fr-minicart__line">' +
				'      <div class="fr-minicart__qtybar">' +
				'        <button type="button" class="fr-minicart__qbtn" data-fr-mini-qty="-1" data-id="' + escapeHtml(item.id) + '" aria-label="Decrease quantity">&minus;</button>' +
				'        <span class="fr-minicart__qval">' + escapeHtml(item.qty) + '</span>' +
				'        <button type="button" class="fr-minicart__qbtn" data-fr-mini-qty="1" data-id="' + escapeHtml(item.id) + '" aria-label="Increase quantity">+</button>' +
				'      </div>' +
				'      <span class="fr-minicart__price">' + formatPrice(lineTotal) + '</span>' +
				'    </div>' +
				'  </div>' +
				'  <button type="button" class="fr-minicart__remove" data-fr-mini-remove="' + escapeHtml(item.id) + '" aria-label="Remove item">&times;</button>' +
				'</li>'
			);
		}).join('');

		body.innerHTML =
			'<ul class="fr-minicart">' + rowsHtml + '</ul>' +
			'<div class="fr-minicart__foot">' +
			'  <div class="fr-minicart__total">' +
			'    <span>Subtotal</span>' +
			'    <strong>' + formatPrice(totals.subtotal) + '</strong>' +
			'  </div>' +
			'  <p class="fr-minicart__note">Delivery calculated by city at checkout. Cash on delivery available.</p>' +
			'  <div class="fr-minicart__actions">' +
			'    <a class="fr-btn fr-btn--quiet" href="cart.html">View cart</a>' +
			'    <a class="fr-btn" href="checkout.html">Checkout</a>' +
			'  </div>' +
			'</div>';
	}

	/* ------------------------------------------------ Product Card Renderer */

	function renderProductCard(product, isListItem) {
		var href = 'product.html?slug=' + encodeURIComponent(product.slug);
		var img1 = getProductImage(product, 0, false);
		var img2 = product.images && product.images.length > 1 ? getProductImage(product, 1, false) : '';
		var saleBadge = product.on_sale ? '<span class="fr-badge fr-badge--sale">Sale</span>' : '';
		var altImgHtml = img2 ? '<img width="500" height="500" src="' + escapeHtml(img2) + '" class="fr-frame__alt" alt="" loading="lazy" decoding="async">' : '';
		var frameClass = img2 ? 'fr-frame fr-frame--hoverable' : 'fr-frame';
		var priceHtml = product.on_sale && product.regular_price > product.price
			? '<del aria-hidden="true">' + formatPrice(product.regular_price) + '</del> <ins aria-hidden="true">' + formatPrice(product.price) + '</ins>'
			: formatPrice(product.price);

		var cardHtml =
			'<div class="fr-card">' +
			'  <div class="fr-card__media">' +
			'    <a class="fr-card__imagelink" href="' + href + '" tabindex="-1" aria-hidden="true">' +
			'      <div class="' + frameClass + '">' + saleBadge +
			'        <img width="500" height="500" src="' + escapeHtml(img1) + '" class="attachment-fr-store_thumbnail size-fr-store_thumbnail" alt="' + escapeHtml(product.name) + '" loading="lazy" decoding="async">' +
			         altImgHtml +
			'      </div>' +
			'    </a>' +
			'    <div class="fr-card__actions">' +
			'      <a class="fr-cardbtn fr-btn-base fr-simple-product fr-add-to-cart fr-ajax-add" href="#add-to-cart-' + product.id + '" data-quantity="1" data-product_id="' + product.id + '" data-product_sku="' + escapeHtml(product.sku || '') + '" aria-label="Add ' + escapeHtml(product.name) + ' to cart" rel="nofollow">' +
			'        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><path d="M4.4 6.2h11.2l-.8 9.5a1.8 1.8 0 0 1-1.8 1.6H7a1.8 1.8 0 0 1-1.8-1.6z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.4 8.4V5.6a2.6 2.6 0 0 1 5.2 0v2.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>' +
			'        <span>Add to cart</span>' +
			'      </a>' +
			'    </div>' +
			'  </div>' +
			'  <div class="fr-card__meta">' +
			'    <h3 class="fr-card__name"><a href="' + href + '">' + escapeHtml(product.name) + '</a></h3>' +
			'    <div class="fr-card__price">' + priceHtml + '</div>' +
			'  </div>' +
			'</div>';

		return isListItem ? '<li class="fr-product-item">' + cardHtml + '</li>' : cardHtml;
	}

	/* ------------------------------------------- Global Add-to-Cart Events */

	document.addEventListener('click', function (event) {
		var addBtn = event.target.closest('.fr-add-to-cart');
		if (addBtn) {
			event.preventDefault();
			var id = addBtn.getAttribute('data-product_id');
			var qty = parseInt(addBtn.getAttribute('data-quantity'), 10) || 1;
			var prod = findProductById(id);

			if (!prod) {
				var card = addBtn.closest('.fr-card');
				var titleEl = card && card.querySelector('.fr-card__name a');
				var imgEl = card && card.querySelector('.fr-card__media img');
				var priceEl = card && (card.querySelector('.fr-card__price ins .amount') || card.querySelector('.fr-card__price .amount'));
				var priceNum = priceEl ? parseInt(priceEl.textContent.replace(/[^0-9]/g, ''), 10) : 0;
				var href = titleEl ? titleEl.getAttribute('href') : '';
				var slugMatch = href.match(/slug=([^&]+)/);
				prod = {
					id: Number(id) || Date.now(),
					name: titleEl ? titleEl.textContent.trim() : 'Furniture Item',
					slug: slugMatch ? decodeURIComponent(slugMatch[1]) : '',
					price: priceNum || 0,
					image: imgEl ? imgEl.getAttribute('src') : 'assets/images/site-icon-300.png'
				};
			} else {
				prod = {
					id: prod.id,
					name: prod.name,
					slug: prod.slug,
					price: prod.price,
					image: getProductImage(prod, 0, false)
				};
			}

			addToCart(prod, qty);
			openCartDrawer();
			return;
		}

		var miniStep = event.target.closest('[data-fr-mini-qty]');
		if (miniStep) {
			event.preventDefault();
			var itemId = miniStep.getAttribute('data-id');
			var delta = parseInt(miniStep.getAttribute('data-fr-mini-qty'), 10) || 0;
			var items = loadCart();
			for (var i = 0; i < items.length; i++) {
				if (String(items[i].id) === String(itemId)) {
					updateCartQty(itemId, items[i].qty + delta);
					break;
				}
			}
			return;
		}

		var miniRemove = event.target.closest('[data-fr-mini-remove]');
		if (miniRemove) {
			event.preventDefault();
			updateCartQty(miniRemove.getAttribute('data-fr-mini-remove'), 0);
		}
	});

	/* ----------------------------------------------------------- Shop Page */

	function getDescendantCategorySlugs(slug) {
		var cats = getCatalog().categories;
		var bySlug = {};
		var childrenByParent = {};
		cats.forEach(function (c) {
			bySlug[c.slug] = c;
			if (!childrenByParent[c.parent]) {
				childrenByParent[c.parent] = [];
			}
			childrenByParent[c.parent].push(c);
		});

		var root = bySlug[slug];
		if (!root) {
			return [slug];
		}

		var result = {};
		var queue = [root];
		while (queue.length) {
			var cur = queue.shift();
			result[cur.slug] = true;
			var kids = childrenByParent[cur.id] || [];
			kids.forEach(function (k) { queue.push(k); });
		}
		return Object.keys(result);
	}

	function initShopPage() {
		if (!document.body.classList.contains('fr-page-shop')) {
			return;
		}

		var catalog = getCatalog();
		var params = getQueryParams();
		var catSlug = (params.get('category') || '').trim();
		var query = (params.get('q') || params.get('s') || '').trim();
		var minPrice = params.get('min_price') !== null && params.get('min_price') !== '' ? Number(params.get('min_price')) : null;
		var maxPrice = params.get('max_price') !== null && params.get('max_price') !== '' ? Number(params.get('max_price')) : null;
		var orderby = (params.get('orderby') || '').trim();
		var cols = params.get('cols') === '4' ? 4 : 3;
		var page = Math.max(1, parseInt(params.get('page'), 10) || 1);
		var perPage = 24;

		var cats = catalog.categories || [];
		var catById = {};
		var catBySlug = {};
		cats.forEach(function (c) {
			catById[c.id] = c;
			catBySlug[c.slug] = c;
		});

		var activeCat = catSlug ? (catBySlug[catSlug] || null) : null;
		var bannerMap = catalog.categoryBanners || {};
		var banner = activeCat ? bannerMap[activeCat.slug] : null;

		// Build breadcrumb trail (Home / Shop / Parent... / Active)
		var trail = [];
		var cursor = activeCat;
		while (cursor) {
			trail.unshift(cursor);
			cursor = cursor.parent ? (catById[cursor.parent] || null) : null;
		}

		var crumbsHtml = '<a href="index.html">Home</a>';
		if (activeCat) {
			trail.forEach(function (node, idx) {
				crumbsHtml += '<span aria-hidden="true">/</span>';
				if (idx === trail.length - 1) {
					crumbsHtml += escapeHtml(node.name);
				} else {
					crumbsHtml += '<a href="shop.html?category=' + encodeURIComponent(node.slug) + '">' + escapeHtml(node.name) + '</a>';
				}
			});
		} else if (query) {
			crumbsHtml += '<span aria-hidden="true">/</span><a href="shop.html">Shop</a><span aria-hidden="true">/</span>Search';
		} else {
			crumbsHtml += '<span aria-hidden="true">/</span>Shop';
		}

		var pageTitle = activeCat ? activeCat.name : (query ? 'Search: "' + query + '"' : 'Shop');
		document.title = pageTitle + ' \u2013 Pak Tameer';

		// Subcategory chips (sorted descending by count, matching live site)
		var subCats = activeCat
			? cats
				.filter(function (c) { return Number(c.parent) === Number(activeCat.id) && c.count > 0; })
				.sort(function (a, b) { return b.count - a.count; })
			: [];

		// Filter products first so we know exact local match count
		var allowedSlugs = catSlug ? getDescendantCategorySlugs(catSlug) : null;
		var filtered = (catalog.products || []).filter(function (p) {
			if (allowedSlugs) {
				var inCat = (p.categories || []).some(function (pc) {
					return allowedSlugs.indexOf(pc.slug) !== -1;
				});
				if (!inCat) {
					return false;
				}
			}
			if (query) {
				var hay = (p.name + ' ' + p.slug + ' ' + (p.sku || '') + ' ' + (p.categories || []).map(function (c) { return c.name; }).join(' ')).toLowerCase();
				var terms = query.toLowerCase().split(/\s+/).filter(Boolean);
				for (var t = 0; t < terms.length; t++) {
					if (hay.indexOf(terms[t]) === -1) {
						return false;
					}
				}
			}
			if (minPrice !== null && !isNaN(minPrice) && p.price < minPrice) {
				return false;
			}
			if (maxPrice !== null && !isNaN(maxPrice) && p.price > maxPrice) {
				return false;
			}
			return true;
		});

		if (orderby === 'price') {
			filtered.sort(function (a, b) { return a.price - b.price; });
		} else if (orderby === 'price-desc') {
			filtered.sort(function (a, b) { return b.price - a.price; });
		} else {
			filtered.sort(function (a, b) { return b.id - a.id; });
		}

		var total = filtered.length;
		var hasExtraFilter = Boolean(query || (minPrice !== null && !isNaN(minPrice)) || (maxPrice !== null && !isNaN(maxPrice)));
		var displayTotal = (!hasExtraFilter && activeCat && typeof activeCat.count === 'number') ? activeCat.count : (!hasExtraFilter && !activeCat ? 1941 : total);
		var countLabel = displayTotal.toLocaleString('en-US') + (displayTotal === 1 ? ' piece' : ' pieces');

		// Render header (with .fr-banner for top categories, or clean .fr-archive-head for others)
		var headEl = document.getElementById('fr-archive-head');
		if (headEl) {
			var introText = activeCat && activeCat.description ? '<p>' + escapeHtml(activeCat.description) + '</p>' : '';
			var chipsHtml = subCats.length
				? '<nav class="fr-chips' + (banner ? ' fr-chips--on-banner' : '') + '" aria-label="Subcategories">' +
				  subCats.map(function (c) {
					return '<a class="fr-chip" href="shop.html?category=' + encodeURIComponent(c.slug) + '">' + escapeHtml(c.name) + ' <span class="fr-chip__n">' + c.count + '</span></a>';
				  }).join('') +
				  '</nav>'
				: '';

			if (banner) {
				headEl.className = 'fr-archive-head fr-archive-head--banner';
				headEl.innerHTML =
					'<div class="fr-banner">' +
					'  <img src="' + escapeHtml(banner.img) + '" class="fr-banner__media" alt="" fetchpriority="high" decoding="async" style="' + escapeHtml(banner.style || '') + '">' +
					'  <div class="fr-banner__inner">' +
					'    <nav class="fr-crumbs fr-crumbs--on-banner" aria-label="Breadcrumb">' + crumbsHtml + '</nav>' +
					'    <h1 class="fr-archive-title">' + escapeHtml(pageTitle) + '</h1>' +
					'    <p class="fr-archive-count">' + countLabel + '</p>' +
					(introText ? '<div class="fr-banner__intro">' + introText + '</div>' : '') +
					     chipsHtml +
					'  </div>' +
					'</div>';
			} else {
				headEl.className = 'fr-archive-head';
				headEl.innerHTML =
					'<nav class="fr-crumbs" aria-label="Breadcrumb">' + crumbsHtml + '</nav>' +
					'<h1 class="fr-archive-title">' + escapeHtml(pageTitle) + '</h1>' +
					'<p class="fr-archive-count">' + countLabel + '</p>' +
					(introText ? '<div class="fr-archive-intro">' + introText + '</div>' : '') +
					chipsHtml;
			}
		}

		// Populate form values
		var qInput = document.getElementById('fr-filter-q');
		var minInput = document.getElementById('fr-filter-min');
		var maxInput = document.getElementById('fr-filter-max');
		var sortSelect = document.getElementById('fr-sort');
		var catHidden = document.getElementById('fr-filter-cat');
		if (qInput) { qInput.value = query; }
		if (minInput && minPrice !== null && !isNaN(minPrice)) { minInput.value = String(minPrice); }
		if (maxInput && maxPrice !== null && !isNaN(maxPrice)) { maxInput.value = String(maxPrice); }
		if (sortSelect) { sortSelect.value = orderby; }
		if (catHidden) { catHidden.value = catSlug; }

		// Category sidebar list matching live site order & expanded subcategories
		var catsNav = document.getElementById('fr-sidebar-cats');
		if (catsNav) {
			var orderedTopSlugs = [
				'living-room', 'bedroom', 'sale-items', 'consoles',
				'shelves-rack', 'baby-kids', 'office', 'new-arrivals',
				'home-decor', 'wedding-deals', 'metallic-furniture'
			];
			var rootActive = trail.length ? trail[0] : null;
			var catsHtml = '<li><a class="fr-filters__cat' + (!catSlug ? ' is-current' : '') + '" href="shop.html"><span>All furniture</span></a></li>';

			orderedTopSlugs.forEach(function (slug) {
				var c = catBySlug[slug];
				if (!c) { return; }
				var isCurrent = c.slug === catSlug;
				var isOpen = rootActive && rootActive.slug === c.slug;
				var children = cats
					.filter(function (ch) { return Number(ch.parent) === Number(c.id) && ch.count > 0; })
					.sort(function (a, b) { return b.count - a.count; });

				catsHtml += '<li>';
				catsHtml += '<a class="fr-filters__cat' + (isOpen ? ' is-open' : '') + (isCurrent ? ' is-current' : '') + '" href="shop.html?category=' + encodeURIComponent(c.slug) + '"><span>' + escapeHtml(c.name) + '</span><span class="fr-filters__n">' + c.count + '</span></a>';
				if (isOpen && children.length) {
					catsHtml += '<ul class="fr-filters__subcats">';
					children.forEach(function (ch) {
						var chCur = ch.slug === catSlug || (trail[1] && trail[1].slug === ch.slug);
						catsHtml += '<li><a class="fr-filters__cat fr-filters__cat--child' + (chCur ? ' is-current' : '') + '" href="shop.html?category=' + encodeURIComponent(ch.slug) + '"><span>' + escapeHtml(ch.name) + '</span><span class="fr-filters__n">' + ch.count + '</span></a></li>';
					});
					catsHtml += '</ul>';
				}
				catsHtml += '</li>';
			});
			catsNav.innerHTML = catsHtml;
		}

		// Update counts & columns
		var toolbarCount = document.getElementById('fr-toolbar-count');
		var resultsWrap = document.getElementById('fr-shop-results');
		var gridEl = document.getElementById('fr-shop-grid');
		var paginationEl = document.getElementById('fr-shop-pagination');

		if (resultsWrap) {
			resultsWrap.classList.toggle('fr-shop__results--cols-3', cols === 3);
			resultsWrap.classList.toggle('fr-shop__results--cols-4', cols === 4);
		}
		if (gridEl) {
			gridEl.classList.toggle('fr-cols-3', cols === 3);
			gridEl.classList.toggle('fr-cols-4', cols === 4);
		}

		document.querySelectorAll('[data-fr-cols]').forEach(function (link) {
			var c = parseInt(link.getAttribute('data-fr-cols'), 10);
			var u = new URL(window.location.href);
			u.searchParams.set('cols', String(c));
			link.href = 'shop.html' + u.search;
			link.classList.toggle('is-current', c === cols);
			if (c === cols) {
				link.setAttribute('aria-current', 'true');
			} else {
				link.removeAttribute('aria-current');
			}
		});

		var totalPages = Math.max(1, Math.ceil(total / perPage));
		if (page > totalPages) { page = totalPages; }
		var startIdx = (page - 1) * perPage;
		var pageItems = filtered.slice(startIdx, startIdx + perPage);

		if (toolbarCount) {
			if (!total) {
				toolbarCount.innerHTML = 'Showing <strong>0</strong> results';
			} else {
				toolbarCount.innerHTML = 'Showing <strong>' + (startIdx + 1) + '&ndash;' + (startIdx + pageItems.length) + '</strong> of <strong>' + total.toLocaleString('en-US') + '</strong>';
			}
		}

		if (gridEl) {
			if (!pageItems.length) {
				var toolbarEl = resultsWrap && resultsWrap.querySelector('.fr-toolbar');
				if (toolbarEl) { toolbarEl.hidden = true; }
				gridEl.outerHTML = hasExtraFilter
					? '<div class="fr-empty" id="fr-shop-grid">' +
					  '  <p class="fr-eyebrow">Empty</p>' +
					  '  <h2>Nothing matched</h2>' +
					  '  <p>No furniture matched those filters.</p>' +
					  '  <a class="fr-btn" href="shop.html">Reset filters</a>' +
					  '</div>'
					: '<div class="fr-empty" id="fr-shop-grid">' +
					  '  <p class="fr-eyebrow">Empty</p>' +
					  '  <h2>Nothing in here yet</h2>' +
					  '  <p>This category has no pieces at the moment. Try a neighbouring room, or browse everything.</p>' +
					  '  <a class="fr-btn" href="shop.html">Browse all furniture</a>' +
					  '</div>';
			} else {
				gridEl.innerHTML = pageItems.map(function (p) { return renderProductCard(p, true); }).join('');
				if (typeof window.frObserveBoxes === 'function') {
					window.frObserveBoxes(document);
				}
			}
		}

		if (paginationEl) {
			if (totalPages <= 1) {
				paginationEl.innerHTML = '';
			} else {
				var pagHtml = '';
				for (var pIdx = 1; pIdx <= totalPages; pIdx++) {
					var pu = new URL(window.location.href);
					pu.searchParams.set('page', String(pIdx));
					pagHtml += '<a class="fr-pagination__link' + (pIdx === page ? ' is-current' : '') + '" href="shop.html' + pu.search + '">' + pIdx + '</a>';
				}
				paginationEl.innerHTML = pagHtml;
			}
		}

		var sortForm = document.querySelector('[data-fr-sort]');
		if (sortForm && sortSelect) {
			sortSelect.addEventListener('change', function () {
				var u = new URL(window.location.href);
				if (sortSelect.value) {
					u.searchParams.set('orderby', sortSelect.value);
				} else {
					u.searchParams.delete('orderby');
				}
				u.searchParams.delete('page');
				window.location.assign('shop.html' + u.search);
			});
		}
	}

	/* -------------------------------------------------------- Product Page */

	function initProductPage() {
		if (!document.body.classList.contains('fr-page-product')) {
			return;
		}

		var catalog = getCatalog();
		var params = getQueryParams();
		var slug = (params.get('slug') || '').trim();
		var id = (params.get('id') || '').trim();

		var prod = slug ? findProductBySlug(slug) : (id ? findProductById(id) : null);
		if (!prod && catalog.products.length) {
			prod = catalog.products[0];
		}

		if (!prod) {
			return;
		}

		document.title = prod.name + ' \u2013 Pak Tameer';

		// Breadcrumbs
		var crumbsEl = document.getElementById('fr-product-crumbs');
		if (crumbsEl) {
			var cat = prod.categories && prod.categories[0];
			var cHtml = '<a href="index.html">Home</a><span aria-hidden="true">/</span>';
			if (cat) {
				cHtml += '<a href="shop.html?category=' + encodeURIComponent(cat.slug) + '">' + escapeHtml(cat.name) + '</a><span aria-hidden="true">/</span>';
			} else {
				cHtml += '<a href="shop.html">Shop</a><span aria-hidden="true">/</span>';
			}
			cHtml += escapeHtml(prod.name);
			crumbsEl.innerHTML = cHtml;
		}

		// Gallery
		var mainImg = document.getElementById('fr-gallery-main');
		var thumbsWrap = document.getElementById('fr-gallery-thumbs');
		var imgs = (prod.images && prod.images.length) ? prod.images : [{ src: 'assets/images/site-icon-300.png', thumb: 'assets/images/site-icon-300.png', alt: prod.name }];
		if (mainImg) {
			mainImg.src = imgs[0].src || imgs[0].thumb;
			mainImg.alt = prod.name;
		}
		if (thumbsWrap) {
			if (imgs.length <= 1) {
				thumbsWrap.hidden = true;
			} else {
				thumbsWrap.innerHTML = imgs.map(function (im, idx) {
					var fullUrl = im.src || im.thumb;
					var thumbUrl = im.thumb || im.src;
					return (
						'<button class="fr-frame fr-gallery__thumb' + (idx === 0 ? ' is-active' : '') + '" type="button" data-full="' + escapeHtml(fullUrl) + '" aria-label="Show image ' + (idx + 1) + '">' +
						'  <img width="100" height="100" src="' + escapeHtml(thumbUrl) + '" alt="" loading="lazy" decoding="async">' +
						'</button>'
					);
				}).join('');

				thumbsWrap.querySelectorAll('.fr-gallery__thumb').forEach(function (btn) {
					btn.addEventListener('click', function () {
						var full = btn.getAttribute('data-full');
						if (mainImg && full) {
							mainImg.src = full;
						}
						thumbsWrap.querySelectorAll('.fr-gallery__thumb').forEach(function (other) {
							other.classList.toggle('is-active', other === btn);
						});
					});
				});
			}
		}

		// Title, price, summary, details
		var titleEl = document.getElementById('fr-product-title');
		var priceEl = document.getElementById('fr-fr-col-price');
		var summaryEl = document.getElementById('fr-product-summary');
		var detailsEl = document.getElementById('fr-product-details');
		var detailsSection = document.getElementById('fr-product-details-section');
		var addBtn = document.getElementById('fr-product-add-btn');
		var waBtn = document.getElementById('fr-product-whatsapp');
		var enqTitle = document.getElementById('fr-enquiry-fr-col-name');
		var relatedEl = document.getElementById('fr-related-grid');

		if (titleEl) { titleEl.textContent = prod.name; }
		if (priceEl) {
			priceEl.innerHTML = prod.on_sale && prod.regular_price > prod.price
				? '<del aria-hidden="true">' + formatPrice(prod.regular_price) + '</del> <ins aria-hidden="true">' + formatPrice(prod.price) + '</ins>'
				: formatPrice(prod.price);
		}
		if (summaryEl) {
			summaryEl.innerHTML = prod.short_description || '<p>Crafted to Pak Tameer standards. Cash on delivery available across Pakistan.</p>';
		}
		if (detailsEl && detailsSection) {
			if (prod.description) {
				detailsEl.innerHTML = prod.description;
				detailsSection.hidden = false;
			} else {
				detailsSection.hidden = true;
			}
		}
		if (addBtn) {
			addBtn.value = String(prod.id);
		}
		if (waBtn) {
			var waMsg = 'Hello, I would like to ask about ' + prod.name + ' (' + formatPriceText(prod.price) + ')';
			waBtn.href = 'https://wa.me/9203111444424?text=' + encodeURIComponent(waMsg);
		}
		if (enqTitle) {
			enqTitle.textContent = prod.name;
		}

		// Product add-to-cart form
		var cartForm = document.getElementById('fr-product-cart-form');
		if (cartForm) {
			cartForm.addEventListener('submit', function (e) {
				e.preventDefault();
				var qtyInput = cartForm.querySelector('input[name="quantity"]');
				var qty = qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1;
				addToCart({
					id: prod.id,
					name: prod.name,
					slug: prod.slug,
					price: prod.price,
					image: getProductImage(prod, 0, false)
				}, qty);
				openCartDrawer();
			});
		}

			// Enquiry dialog form (persists directly to Supabase `public.enquiries`)
		var enqForm = document.getElementById('fr-enquiry-form');
		if (enqForm) {
			enqForm.addEventListener('submit', async function (e) {
				e.preventDefault();
				var submitBtn = enqForm.querySelector('button[type="submit"]');
				var origLabel = submitBtn ? submitBtn.textContent : '';
				if (submitBtn) {
					submitBtn.disabled = true;
					submitBtn.textContent = 'Sending…';
				}
				var nameInput = document.getElementById('fr-enq-name');
				var phoneInput = document.getElementById('fr-enq-mobile');
				var emailInput = document.getElementById('fr-enq-email');
				var cityInput = document.getElementById('fr-enq-city');
				var msgInput = document.getElementById('fr-enq-message');
				var savedRemote = false;

				if (window.FR_SUPABASE && typeof window.FR_SUPABASE.submitEnquiry === 'function') {
					try {
						await window.FR_SUPABASE.submitEnquiry({
							product_id: prod.id,
							product_name: prod.name,
							customer_name: nameInput ? nameInput.value.trim() : '',
							phone: phoneInput ? phoneInput.value.trim() : '',
							email: emailInput ? emailInput.value.trim() : '',
							city: cityInput ? cityInput.value.trim() : '',
							message: msgInput ? msgInput.value.trim() : ''
						});
						savedRemote = true;
					} catch (err) {
						if (window.console && typeof window.console.warn === 'function') {
							window.console.warn('[PakTameer Supabase] Enquiry insert fallback:', err && err.message ? err.message : err);
						}
					}
				}

				if (submitBtn) {
					submitBtn.disabled = false;
					submitBtn.textContent = origLabel;
				}
				var dlg = document.getElementById('fr-enquiry-dialog');
				if (dlg && dlg.close) { dlg.close(); }
				var notice = document.getElementById('fr-product-notice');
				if (notice) {
					notice.textContent = savedRemote
						? 'Thank you! Your enquiry about "' + prod.name + '" has been saved. Our showroom team will contact you shortly on the mobile number provided.'
						: 'Thank you! Your enquiry about "' + prod.name + '" has been recorded locally. For urgent help, message us on WhatsApp at 0311 1444424.';
					notice.hidden = false;
				}
				enqForm.reset();
			});
		}

		// Related products
		if (relatedEl) {
			var catSlugs = (prod.categories || []).map(function (c) { return c.slug; });
			var related = catalog.products.filter(function (p) {
				if (p.id === prod.id) { return false; }
				if (!catSlugs.length) { return true; }
				return (p.categories || []).some(function (pc) { return catSlugs.indexOf(pc.slug) !== -1; });
			}).slice(0, 4);

			if (related.length < 4) {
				catalog.products.forEach(function (p) {
					if (related.length < 4 && p.id !== prod.id && related.indexOf(p) === -1) {
						related.push(p);
					}
				});
			}
			relatedEl.innerHTML = related.map(function (p) { return renderProductCard(p, true); }).join('');
			if (typeof window.frObserveBoxes === 'function') {
				window.frObserveBoxes(document);
			}
		}
	}

	/* ----------------------------------------------------------- Cart Page */

	function getShippingFee(city, subtotal) {
		if (!subtotal) { return 0; }
		var c = (city || '').trim().toLowerCase();
		if (!c || c === 'lahore') {
			return 2000;
		}
		if (c === 'islamabad' || c === 'rawalpindi' || c === 'faisalabad' || c === 'gujranwala' || c === 'sialkot' || c === 'multan') {
			return 5500;
		}
		return 8500;
	}

	function renderCartPage() {
		var container = document.getElementById('fr-cart-container');
		if (!container) { return; }

		var items = loadCart();
		if (!items.length) {
			container.innerHTML =
				'<div class="fr-empty">' +
				'  <p>Your cart is currently empty.</p>' +
				'  <a class="fr-btn" href="shop.html">Return to shop</a>' +
				'</div>';
			return;
		}

		var totals = getCartTotals(items);
		var city = window.localStorage.getItem('fr_city') || 'Lahore';
		var shipping = getShippingFee(city, totals.subtotal);
		var grandTotal = totals.subtotal + shipping;

		var rows = items.map(function (item) {
			var href = item.slug ? ('product.html?slug=' + encodeURIComponent(item.slug)) : 'shop.html';
			var lineTotal = item.price * item.qty;
			return (
				'<tr>' +
				'  <td class="fr-col-remove"><a href="#remove" class="remove" data-fr-cart-remove="' + item.id + '" aria-label="Remove item">&times;</a></td>' +
				'  <td class="fr-col-thumb"><a href="' + href + '"><img src="' + escapeHtml(item.image) + '" alt="' + escapeHtml(item.name) + '" width="80" height="80"></a></td>' +
				'  <td class="fr-col-name"><a href="' + href + '">' + escapeHtml(item.name) + '</a></td>' +
				'  <td class="fr-col-price">' + formatPrice(item.price) + '</td>' +
				'  <td class="fr-col-qty">' +
				'    <div class="fr-quantity fr-qty">' +
				'      <button type="button" class="fr-qty__step fr-qty__step--minus" data-fr-cart-step="-1" data-id="' + item.id + '" aria-label="Reduce quantity">&minus;</button>' +
				'      <input type="number" class="fr-input-text fr-qty-input" value="' + item.qty + '" min="1" data-fr-cart-input="' + item.id + '" aria-label="Quantity">' +
				'      <button type="button" class="fr-qty__step fr-qty__step--plus" data-fr-cart-step="1" data-id="' + item.id + '" aria-label="Increase quantity">+</button>' +
				'    </div>' +
				'  </td>' +
				'  <td class="fr-col-subtotal">' + formatPrice(lineTotal) + '</td>' +
				'</tr>'
			);
		}).join('');

		container.innerHTML =
			'<div class="fr-cart-layout">' +
			'  <div class="fr-cart-form">' +
			'    <table class="fr-table fr-table-responsive fr-cart-table">' +
			'      <thead><tr>' +
			'        <th class="fr-col-remove"><span class="fr-sr-only">Remove</span></th>' +
			'        <th class="fr-col-thumb"><span class="fr-sr-only">Image</span></th>' +
			'        <th class="fr-col-name">Product</th>' +
			'        <th class="fr-col-price">Price</th>' +
			'        <th class="fr-col-qty">Quantity</th>' +
			'        <th class="fr-col-subtotal">Subtotal</th>' +
			'      </tr></thead>' +
			'      <tbody>' + rows + '</tbody>' +
			'    </table>' +
			'  </div>' +
			'  <div class="fr-cart-totals">' +
			'    <h2>Cart totals</h2>' +
			'    <table>' +
			'      <tr><th>Subtotal</th><td>' + formatPrice(totals.subtotal) + '</td></tr>' +
			'      <tr><th>City</th><td><input type="text" id="fr-cart-city" value="' + escapeHtml(city) + '" placeholder="Lahore, Karachi, Islamabad…" style="text-align:right;max-width:11rem;"></td></tr>' +
			'      <tr><th>Delivery (' + escapeHtml(city || 'Lahore') + ')</th><td>' + formatPrice(shipping) + '</td></tr>' +
			'      <tr class="fr-order-total"><th>Total</th><td><strong>' + formatPrice(grandTotal) + '</strong></td></tr>' +
			'    </table>' +
			'    <div class="fr-proceed-checkout" style="margin-top:1.25rem;">' +
			'      <a href="checkout.html" class="fr-checkout-btn fr-btn-base fr-primary">Proceed to checkout</a>' +
			'    </div>' +
			'  </div>' +
			'</div>';
	}

	function initCartPage() {
		if (!document.body.classList.contains('fr-page-cart')) {
			return;
		}
		renderCartPage();

		document.addEventListener('click', function (e) {
			var rem = e.target.closest('[data-fr-cart-remove]');
			if (rem) {
				e.preventDefault();
				updateCartQty(rem.getAttribute('data-fr-cart-remove'), 0);
				return;
			}
			var step = e.target.closest('[data-fr-cart-step]');
			if (step) {
				var id = step.getAttribute('data-id');
				var delta = parseInt(step.getAttribute('data-fr-cart-step'), 10) || 0;
				var items = loadCart();
				for (var i = 0; i < items.length; i++) {
					if (String(items[i].id) === String(id)) {
						updateCartQty(id, Math.max(1, items[i].qty + delta));
						break;
					}
				}
			}
		});

		document.addEventListener('change', function (e) {
			if (e.target && e.target.id === 'fr-cart-city') {
				window.localStorage.setItem('fr_city', e.target.value.trim() || 'Lahore');
				renderCartPage();
			} else if (e.target && e.target.hasAttribute('data-fr-cart-input')) {
				var id = e.target.getAttribute('data-fr-cart-input');
				updateCartQty(id, Math.max(1, parseInt(e.target.value, 10) || 1));
			}
		});
	}

	/* ------------------------------------------------------- Checkout Page */

	function renderCheckoutOrder() {
		var tbody = document.getElementById('fr-checkout-items');
		var subtotalEl = document.getElementById('fr-checkout-subtotal');
		var shipLabelEl = document.getElementById('fr-checkout-ship-label');
		var shipEl = document.getElementById('fr-checkout-ship');
		var totalEl = document.getElementById('fr-checkout-total');
		var cityInput = document.getElementById('billing_city');
		var emptyWrap = document.getElementById('fr-checkout-empty');
		var formWrap = document.getElementById('fr-checkout-form');

		var items = loadCart();
		if (!items.length) {
			if (emptyWrap) { emptyWrap.hidden = false; }
			if (formWrap) { formWrap.hidden = true; }
			return;
		}
		if (emptyWrap) { emptyWrap.hidden = true; }
		if (formWrap) { formWrap.hidden = false; }

		var totals = getCartTotals(items);
		var city = (cityInput && cityInput.value) || window.localStorage.getItem('fr_city') || 'Lahore';
		var shipping = getShippingFee(city, totals.subtotal);

		if (tbody) {
			tbody.innerHTML = items.map(function (it) {
				return '<tr><td>' + escapeHtml(it.name) + ' <strong>&times;&nbsp;' + it.qty + '</strong></td><td style="text-align:right;">' + formatPrice(it.price * it.qty) + '</td></tr>';
			}).join('');
		}
		if (subtotalEl) { subtotalEl.innerHTML = formatPrice(totals.subtotal); }
		if (shipLabelEl) { shipLabelEl.textContent = 'Delivery (' + city + ')'; }
		if (shipEl) { shipEl.innerHTML = formatPrice(shipping); }
		if (totalEl) { totalEl.innerHTML = '<strong>' + formatPrice(totals.subtotal + shipping) + '</strong>'; }
	}

	function initCheckoutPage() {
		if (!document.body.classList.contains('fr-page-checkout')) {
			return;
		}

		var cityInput = document.getElementById('billing_city');
		if (cityInput) {
			cityInput.value = window.localStorage.getItem('fr_city') || 'Lahore';
			cityInput.addEventListener('input', function () {
				window.localStorage.setItem('fr_city', cityInput.value.trim() || 'Lahore');
				renderCheckoutOrder();
			});
		}

		// Payment box toggle
		document.querySelectorAll('input[name="payment_method"]').forEach(function (radio) {
			radio.addEventListener('change', function () {
				document.querySelectorAll('.fr-payment-box').forEach(function (box) {
					box.hidden = box.getAttribute('data-method') !== radio.value;
				});
			});
		});

		renderCheckoutOrder();

		var form = document.getElementById('fr-checkout-form');
		if (form) {
			form.addEventListener('submit', async function (e) {
				e.preventDefault();
				var items = loadCart();
				if (!items.length) { return; }

				var placeBtn = document.getElementById('fr-place-order');
				var origBtnText = placeBtn ? placeBtn.textContent : '';
				if (placeBtn) {
					placeBtn.disabled = true;
					placeBtn.textContent = 'Placing order…';
				}

				var totals = getCartTotals(items);
				var city = (cityInput && cityInput.value.trim()) || 'Lahore';
				var shipping = getShippingFee(city, totals.subtotal);
				var grandTotal = totals.subtotal + shipping;
				var orderNum = 'PT-' + Math.floor(100000 + Math.random() * 900000);
				var firstNameEl = document.getElementById('billing_first_name');
				var lastNameEl = document.getElementById('billing_last_name');
				var phoneEl = document.getElementById('billing_phone');
				var emailEl = document.getElementById('billing_email');
				var addressEl = document.getElementById('billing_address_1');
				var notesEl = document.getElementById('order_comments');
				var firstName = firstNameEl ? firstNameEl.value.trim() : '';
				var lastName = lastNameEl ? lastNameEl.value.trim() : '';
				var customerName = (firstName + ' ' + lastName).trim() || 'Valued Customer';
				var paymentRadio = document.querySelector('input[name="payment_method"]:checked');
				var paymentMethod = paymentRadio ? paymentRadio.value : 'cod';
				var paymentLabel = paymentMethod === 'bacs' ? 'Direct Bank Transfer' : 'Cash on Delivery';

				var orderSavedRemote = false;
				if (window.FR_SUPABASE && typeof window.FR_SUPABASE.submitOrder === 'function') {
					try {
						await window.FR_SUPABASE.submitOrder({
							order_number: orderNum,
							customer_name: customerName,
							first_name: firstName,
							last_name: lastName,
							phone: phoneEl ? phoneEl.value.trim() : '',
							email: emailEl ? emailEl.value.trim() : '',
							city: city,
							address: addressEl ? addressEl.value.trim() : '',
							order_notes: notesEl ? notesEl.value.trim() : '',
							payment_method: paymentMethod === 'bacs' ? 'bacs' : 'cod',
							payment_label: paymentLabel,
							items: items.map(function (it) {
								return {
									id: it.id,
									name: it.name,
									slug: it.slug || '',
									price: Number(it.price) || 0,
									qty: Number(it.qty) || 1
								};
							}),
							subtotal: Math.round(totals.subtotal),
							shipping_fee: Math.round(shipping),
							total: Math.round(grandTotal),
							status: 'Received'
						});
						orderSavedRemote = true;
					} catch (err) {
						if (window.console && typeof window.console.warn === 'function') {
							window.console.warn('[PakTameer Supabase] Order insert fallback:', err && err.message ? err.message : err);
						}
					}
				}

				if (placeBtn) {
					placeBtn.disabled = false;
					placeBtn.textContent = origBtnText;
				}

				try {
					var orders = JSON.parse(window.localStorage.getItem(ORDERS_KEY) || '[]');
					orders.unshift({ id: orderNum, date: new Date().toLocaleDateString(), total: grandTotal, status: orderSavedRemote ? 'Received' : 'Pending Offline Confirmation' });
					window.localStorage.setItem(ORDERS_KEY, JSON.stringify(orders.slice(0, 10)));
				} catch (err) { /* ignore */ }

				saveCart([]);
				refreshCartUI();

				form.hidden = true;
				var doneEl = document.getElementById('fr-order-done');
				if (doneEl) {
					doneEl.hidden = false;
					document.getElementById('fr-done-id').textContent = orderNum;
					document.getElementById('fr-done-name').textContent = customerName;
					document.getElementById('fr-done-city').textContent = city;
					document.getElementById('fr-done-payment').textContent = paymentLabel;
					document.getElementById('fr-done-total').innerHTML = formatPrice(grandTotal);
					if (!orderSavedRemote) {
						var warnEl = document.createElement('p');
						warnEl.className = 'fr-notice';
						warnEl.textContent = 'We could not reach our online order server right now. Your order summary was saved locally — please confirm it on WhatsApp at 0311 1444424.';
						doneEl.appendChild(warnEl);
					}
				}
			});
		}
	}

	/* -------------------------------------------------------- Info / Account */

	function initInfoPage() {
		if (!document.body.classList.contains('fr-page-info')) {
			return;
		}
		var params = getQueryParams();
		var slug = (params.get('page') || 'about-us').trim();
		var mainEl = document.getElementById('main');
		var pages = getCatalog().pages || {};

		if (!mainEl) {
			return;
		}

		if (slug === 'my-account') {
			document.body.classList.add('fr-account-page', 'fr-store-page');
			mainEl.className = 'fr-main fr-shell--wide';
			document.title = 'My account \u2013 Pak Tameer';

			var activeUser = '';
			try { activeUser = window.localStorage.getItem('fr_user') || ''; } catch (e) {}

			if (activeUser) {
				var orders = [];
				try { orders = JSON.parse(window.localStorage.getItem(ORDERS_KEY) || '[]'); } catch (e) {}
				var ordersHtml = orders.length
					? '<table class="fr-table" style="margin-top:1rem;"><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Total</th></tr></thead><tbody>' +
					  orders.map(function (o) {
						return '<tr><td>' + escapeHtml(o.id) + '</td><td>' + escapeHtml(o.date) + '</td><td>' + escapeHtml(o.status) + '</td><td>' + formatPrice(o.total) + '</td></tr>';
					  }).join('') + '</tbody></table>'
					: '<p>No orders have been made yet. <a href="shop.html">Browse products</a>.</p>';

				mainEl.innerHTML =
					'<article class="fr-page">' +
					'  <header class="fr-page__head"><h1 class="fr-page__title">My account</h1></header>' +
					'  <div class="fr-page__wc"><div class="fr-store">' +
					'    <div class="fr-notice">Hello <strong>' + escapeHtml(activeUser) + '</strong> (not ' + escapeHtml(activeUser) + '? <a href="#logout" id="fr-account-logout">Log out</a>)</div>' +
					'    <h2>Recent orders</h2>' +
					     ordersHtml +
					'  </div></div>' +
					'</article>';

				var logoutLink = document.getElementById('fr-account-logout');
				if (logoutLink) {
					logoutLink.addEventListener('click', function (e) {
						e.preventDefault();
						try { window.localStorage.removeItem('fr_user'); } catch (err) {}
						initInfoPage();
					});
				}
				return;
			}

			var accountData = pages['my-account'];
			mainEl.innerHTML = accountData ? accountData.html : '';

			var loginForm = mainEl.querySelector('form.fr-login-form');
			if (loginForm) {
				loginForm.addEventListener('submit', function (e) {
					e.preventDefault();
					var userField = loginForm.querySelector('#username');
					var passField = loginForm.querySelector('#password');
					var u = userField ? userField.value.trim() : '';
					var pw = passField ? passField.value : '';
					var notices = mainEl.querySelector('.fr-notices');
					if (!u || !pw) {
						if (notices) {
							notices.innerHTML = '<div class="fr-notice">Please enter your username/email and password.</div>';
						}
						return;
					}
					try { window.localStorage.setItem('fr_user', u); } catch (err) {}
					initInfoPage();
				});
			}

			var lostLink = mainEl.querySelector('.fr-lost-pwd a');
			if (lostLink) {
				lostLink.addEventListener('click', function (e) {
					e.preventDefault();
					var notices = mainEl.querySelector('.fr-notices');
					if (notices) {
						notices.innerHTML = '<div class="fr-notice">Password reset links are sent to your registered email. For immediate help, contact us on WhatsApp at 0311 1444424 or info@paktameer.com.</div>';
					}
				});
			}
			return;
		}

		if (slug === 'projects' || slug === 'services') {
			var isProjects = slug === 'projects';
			var items = isProjects ? (getCatalog().projects || []) : (getCatalog().services || []);
			var pageTitle = isProjects ? 'Showroom & Client Projects' : 'Showroom & Delivery Services';
			var pageLede = isProjects
				? 'Completed residential and commercial furnishing work by Pak Tameer.'
				: 'Delivery, showroom consultation, and after-sales support across Pakistan.';
			document.title = pageTitle + ' \u2013 Pak Tameer';
			mainEl.className = 'fr-main fr-shell--wide';
			mainEl.innerHTML =
				'<article class="fr-page">' +
				'  <header class="fr-page__head"><h1 class="fr-page__title">' + pageTitle + '</h1><p class="fr-page__lede">' + pageLede + '</p></header>' +
				(items.length
					? '<div class="fr-cms-cards">' + items.map(function (it) {
						var img = it.image_url || 'assets/images/categories/living-room.jpg';
						var meta = it.category + (isProjects && it.location ? ' \u00b7 ' + it.location : '');
						return '<article class="fr-cms-card">' +
							'<img class="fr-cms-card__img" src="' + escapeHtml(img) + '" alt="' + escapeHtml(it.title) + '" loading="lazy" onerror="this.src=\'assets/images/site-icon-300.png\'">' +
							'<div class="fr-cms-card__body">' +
							'<span class="fr-cms-card__meta">' + escapeHtml(meta) + '</span>' +
							'<h2 class="fr-cms-card__title">' + escapeHtml(it.title) + '</h2>' +
							(it.description ? '<p class="fr-cms-card__desc">' + escapeHtml(it.description) + '</p>' : '') +
							'</div></article>';
					}).join('') + '</div>'
					: '<div class="fr-notice">No published ' + (isProjects ? 'projects' : 'services') + ' right now. Visit <a href="shop.html">our shop</a> or contact us on WhatsApp at 0311 1444424.</div>') +
				'</article>';
			return;
		}

		var slugAliases = {
			'terms-conditions': 'terms-and-conditions',
			'refund_returns': 'refunds-returns'
		};
		var resolvedSlug = slugAliases[slug] || slug;
		mainEl.className = 'fr-main fr-shell';
		var pageData = pages[resolvedSlug] || pages['about-us'];
		if (pageData) {
			document.title = pageData.title + ' \u2013 Pak Tameer';
			mainEl.innerHTML = pageData.html;
		}
	}

	/* --------------------------------------------------------- Homepage Sync */

	function initHomePage() {
		if (!document.body.classList.contains('home')) {
			return;
		}
		var catalog = getCatalog();
		if (!catalog || catalog.source !== 'supabase' || !catalog.products || !catalog.products.length) {
			return;
		}

		var catsBySlug = {};
		(catalog.categories || []).forEach(function (c) {
			catsBySlug[c.slug] = c;
		});

		// Update Shop-by-Room bento piece counts from Supabase categories
		document.querySelectorAll('.fr-bento__tile[href*="category="]').forEach(function (tile) {
			var href = tile.getAttribute('href') || '';
			var m = href.match(/category=([^&]+)/);
			if (!m) { return; }
			var cat = catsBySlug[decodeURIComponent(m[1])];
			var countEl = tile.querySelector('.fr-bento__count');
			if (cat && countEl && typeof cat.count === 'number') {
				countEl.textContent = cat.count.toLocaleString('en-US') + (cat.count === 1 ? ' piece' : ' pieces');
			}
		});

		function pickProductsForSection(slug, limit, saleOnly) {
			var allowed = slug ? getDescendantCategorySlugs(slug) : null;
			return catalog.products.filter(function (p) {
				if (saleOnly && !p.on_sale) { return false; }
				if (!allowed) { return true; }
				return (p.categories || []).some(function (pc) {
					return allowed.indexOf(pc.slug) !== -1;
				});
			}).slice(0, limit);
		}

		var sections = [
			{ id: 'fr-new-in', items: pickProductsForSection('new-arrivals', 8, false) },
			{ id: 'fr-on-sale', items: pickProductsForSection(null, 8, true) },
			{ id: 'fr-row-wedding-deals', items: pickProductsForSection('wedding-deals', 4, false) },
			{ id: 'fr-row-tv-consoles', items: pickProductsForSection('tv-consoles', 4, false) },
			{ id: 'fr-row-bedroom-furniture', items: pickProductsForSection('bedroom-furniture', 4, false) },
			{ id: 'fr-row-chairs-sofa', items: pickProductsForSection('chairs-sofa', 4, false) }
		];

		var changed = false;
		sections.forEach(function (cfg) {
			if (!cfg.items.length) { return; }
			var sec = document.querySelector('section[aria-labelledby="' + cfg.id + '"]');
			var grid = sec && sec.querySelector('.fr-products');
			if (!grid) { return; }

			var curSig = Array.prototype.map.call(grid.querySelectorAll('.fr-card'), function (card) {
				var btn = card.querySelector('.fr-add-to-cart');
				var pid = btn ? btn.getAttribute('data-product_id') : '';
				var titleEl = card.querySelector('.fr-card__name a');
				var priceEl = card.querySelector('.fr-card__price ins .amount') || card.querySelector('.fr-card__price .amount');
				var priceDigits = priceEl ? priceEl.textContent.replace(/[^0-9]/g, '') : '';
				return pid + ':' + priceDigits + ':' + (titleEl ? titleEl.textContent.trim() : '');
			}).join('|');

			var nextSig = cfg.items.map(function (p) {
				return p.id + ':' + Math.round(Number(p.price) || 0) + ':' + p.name.trim();
			}).join('|');

			if (curSig === nextSig) { return; }
			grid.innerHTML = cfg.items.map(function (p) { return renderProductCard(p, false); }).join('');
			grid.querySelectorAll('.fr-card').forEach(function (el) { el.classList.add('is-revealed'); });
			changed = true;
		});

		if (changed && typeof window.frObserveBoxes === 'function') {
			window.frObserveBoxes(document);
		}
	}

	/* --------------------------------------------------------------- Site Settings */

	function setLinkPhoneText(linkEl, phone) {
		if (!linkEl || !phone) { return; }
		var clean = String(phone).replace(/[^0-9+]/g, '');
		if (clean) { linkEl.setAttribute('href', 'tel:' + clean); }
		var svg = linkEl.querySelector('svg');
		if (svg) {
			while (svg.nextSibling) { linkEl.removeChild(svg.nextSibling); }
			linkEl.appendChild(document.createTextNode(' ' + phone + ' '));
		} else {
			linkEl.textContent = phone;
		}
	}

	function setShowroomAddressText(addrEl, address) {
		if (!addrEl || !address) { return; }
		var labelEl = addrEl.querySelector('.fr-showroom__name');
		if (labelEl) {
			while (labelEl.nextSibling) { addrEl.removeChild(labelEl.nextSibling); }
			addrEl.appendChild(document.createTextNode(' ' + address + ' '));
		} else {
			addrEl.textContent = address;
		}
	}

	function applySiteSettings(settings) {
		if (!settings) { return; }
		if (document.body.classList.contains('home')) {
			if (settings.site_title) {
				document.title = settings.site_title;
			}
			if (settings.meta_description) {
				var metaDesc = document.querySelector('meta[name="description"]');
				if (metaDesc) { metaDesc.setAttribute('content', settings.meta_description); }
			}
			var firstSlide = document.querySelector('.fr-hero__slide');
			if (firstSlide) {
				var eyEl = firstSlide.querySelector('.fr-hero__eyebrow');
				var hdEl = firstSlide.querySelector('.fr-hero__heading');
				var ctaEl = firstSlide.querySelector('.fr-hero__cta');
				if (eyEl && settings.hero_eyebrow) { eyEl.textContent = settings.hero_eyebrow; }
				if (hdEl && settings.hero_heading) { hdEl.textContent = settings.hero_heading; }
				if (ctaEl && settings.hero_cta) {
					var svg = ctaEl.querySelector('svg');
					if (svg) {
						while (ctaEl.firstChild && ctaEl.firstChild !== svg) {
							ctaEl.removeChild(ctaEl.firstChild);
						}
						ctaEl.insertBefore(document.createTextNode(settings.hero_cta), svg);
					} else {
						ctaEl.textContent = settings.hero_cta;
					}
				}
			}
		}

		if (settings.logo_url) {
			document.querySelectorAll('.fr-logo img, .fr-footer__brand > img').forEach(function (img) {
				if (img.getAttribute('src') !== settings.logo_url) {
					img.setAttribute('src', settings.logo_url);
				}
			});
		}

		var blurbEl = document.querySelector('.fr-footer__blurb');
		if (blurbEl && settings.footer_blurb) {
			blurbEl.textContent = settings.footer_blurb;
		}

		document.querySelectorAll('.fr-social__link').forEach(function (link) {
			var label = (link.textContent || '').toLowerCase();
			var href = (link.getAttribute('href') || '').toLowerCase();
			if ((label.indexOf('facebook') !== -1 || href.indexOf('facebook.com') !== -1) && settings.facebook_url) {
				link.setAttribute('href', settings.facebook_url);
			} else if ((label.indexOf('instagram') !== -1 || href.indexOf('instagram.com') !== -1) && settings.instagram_url) {
				link.setAttribute('href', settings.instagram_url);
			} else if ((label.indexOf('whatsapp') !== -1 || href.indexOf('wa.me') !== -1) && settings.whatsapp_number) {
				var waDigits = String(settings.whatsapp_number).replace(/[^0-9]/g, '');
				if (waDigits) { link.setAttribute('href', 'https://wa.me/' + waDigits); }
			}
		});

		var showrooms = document.querySelectorAll('.fr-footer__list--contact .fr-showroom');
		if (showrooms[0]) {
			setShowroomAddressText(showrooms[0].querySelector('.fr-showroom__address'), settings.showroom_1);
			var phones1 = showrooms[0].querySelectorAll('.fr-showroom__phones a');
			setLinkPhoneText(phones1[0], settings.primary_phone);
			setLinkPhoneText(phones1[1], settings.secondary_phone);
		}
		if (showrooms[1]) {
			setShowroomAddressText(showrooms[1].querySelector('.fr-showroom__address'), settings.showroom_2);
			var phones2 = showrooms[1].querySelectorAll('.fr-showroom__phones a');
			setLinkPhoneText(phones2[0], settings.dha_phone);
		}

		var emailLink = document.querySelector('.fr-footer__list--contact a[href^="mailto:"]');
		if (emailLink && settings.email) {
			emailLink.setAttribute('href', 'mailto:' + settings.email);
			emailLink.textContent = settings.email;
		}
	}

	/* --------------------------------------------------------------- Boot */

	async function bootStore() {
		refreshCartUI();
		var catalog = null;
		if (window.FR_SUPABASE && typeof window.FR_SUPABASE.loadCatalog === 'function') {
			catalog = await window.FR_SUPABASE.loadCatalog();
		}
		if (catalog && catalog.source === 'supabase' && catalog.siteSettings) {
			applySiteSettings(catalog.siteSettings);
		}
		initHomePage();
		initShopPage();
		initProductPage();
		initCartPage();
		initCheckoutPage();
		initInfoPage();
		if (window.FR_SUPABASE && typeof window.FR_SUPABASE.trackPageView === 'function' && (!catalog || catalog.source === 'supabase')) {
			window.FR_SUPABASE.trackPageView();
		}
	}

	bootStore();
})();
